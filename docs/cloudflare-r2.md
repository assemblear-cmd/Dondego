# Cloudflare R2 storage

Module: `src/lib/storage/r2.ts` · Tests: `tests/unit/r2.test.ts` ·
Consumer: `src/app/api/uploads/event-cover/route.ts`

This document covers why uploaded files need object storage, how the R2
integration is wired, and the one-time Cloudflare setup.

## Why

Uploaded poster images have nowhere durable to live. Vercel serves the app from
a read-only filesystem and `public/` comes from the build output, so a file
written there at runtime fails outright — and on a runtime that did allow the
write, it would 404 and vanish with the instance.

R2 solves this and is a good fit here: S3-compatible (so it works with standard
tooling), and with no egress fees, which matters for a site that serves poster
images on every listing page.

## How it is wired

`POST /api/uploads/event-cover` picks a store at request time, in this order:

1. **Cloudflare R2** — used whenever the `R2_*` variables are all set.
2. **Vercel Blob** — used when `BLOB_READ_WRITE_TOKEN` is set. Kept so an
   environment already running on Blob keeps working until its R2 variables are
   in place; nothing new is needed to stay on it.
3. **Local disk** (`public/uploads/events/`) — the development fallback, where
   the dev server does serve `public/` from disk.

Either way the route returns `{ url }`, and that URL is what gets stored on the
event record. R2 and Blob return an absolute `https://` URL; the disk fallback
returns a `/uploads/events/...` path. `coverImageSchema` in
`src/lib/cover-image.ts` already accepts both, so no validation changes were
needed.

Objects are stored under the `events/` prefix with a
`<timestamp>-<uuid>.<ext>` name. Because the name carries a UUID an object is
never overwritten, so uploads are sent with
`Cache-Control: public, max-age=31536000, immutable`.

### Configuration is all-or-nothing

`readR2Config()` returns `null` unless *every* required variable is present, and
the route falls back rather than failing. A half-configured bucket therefore
behaves like no bucket at all — the alternative, treating partial configuration
as "use R2", would break every upload with a credentials error.

Values are trimmed and trailing slashes are stripped from the public base URL,
since both are easy to pick up when pasting from the dashboard.

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `R2_ACCOUNT_ID` | yes | Cloudflare account ID. |
| `R2_ACCESS_KEY_ID` | yes | From an R2 API token. |
| `R2_SECRET_ACCESS_KEY` | yes | From the same token; shown once. |
| `R2_BUCKET` | yes | Bucket name, e.g. `dondego-uploads`. |
| `R2_PUBLIC_BASE_URL` | yes | Public read URL, no trailing slash. |
| `R2_ENDPOINT` | no | Only for jurisdiction-restricted buckets. Defaults to `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`. |

Note the split: writes go to the S3 endpoint with signed requests, reads go to
`R2_PUBLIC_BASE_URL`. The S3 endpoint is not publicly readable, so pointing
`R2_PUBLIC_BASE_URL` at it produces poster URLs that 401 in the browser.

## Cloudflare setup

R2 must be enabled on the account before API tokens can be created (it has a
free tier, but it does require adding a payment method).

**1. Create the bucket.** Cloudflare dashboard → **R2 object storage** →
**Create bucket**. Name it (e.g. `dondego-uploads`) and pick a location. Unless
you have a data-residency requirement, use the default jurisdiction — a
jurisdiction-restricted bucket also needs `R2_ENDPOINT` set.

**2. Create an API token.** On the R2 overview page, under **Account details**,
select **Manage** next to **API tokens** → **Create API token**. Choose
permission **Object Read & Write** and scope it to the bucket from step 1 —
`Admin Read & Write` is not needed and would let a leaked key delete buckets.
The token page shows **Access Key ID** and **Secret Access Key** exactly once;
copy both now.

**3. Make reads public.** Two options, under the bucket's **Settings**:

- *Custom domain* (**recommended for production**): under **Custom domains** →
  **Add**, enter e.g. `cdn.dondego.cl`. The domain must already be a zone on the
  same Cloudflare account. This also puts the objects behind Cloudflare's cache
  and WAF. `R2_PUBLIC_BASE_URL=https://cdn.dondego.cl`.
- *Public development URL*: under **Public Development URL** → **Enable**, then
  type `allow` to confirm. Gives a `https://pub-<hash>.r2.dev` address. Fine for
  a preview environment — Cloudflare rate limits it and states it is not for
  production traffic. `R2_PUBLIC_BASE_URL=https://pub-<hash>.r2.dev`.

**4. Set the variables.** Locally, copy them into `.env` (see `.env.example`).
On Vercel, add all five under **Settings → Environment Variables** for the
environments that should use the bucket, then redeploy — environment variables
are read at runtime, but the deployment must be rebuilt to pick up new ones.

**5. Verify.** Create an event with a poster upload and confirm the resulting
image URL is on your public base URL and loads in the browser.

## Notes and limits

- **Account ID.** Found on the R2 overview page; it is also the first path
  segment of the dashboard URL.
- **Deletion is not wired up.** Removing an event does not remove its poster
  object, so the bucket accumulates orphans. If that becomes a concern, an R2
  lifecycle rule or an explicit delete on event cleanup would address it.
- **No CORS configuration is needed.** Uploads go through the Next.js route
  handler server-side, so the browser never talks to R2 directly. That would
  change if uploads move to presigned URLs.
- **The 5 MB per-file cap and the per-user upload rate limit** are enforced in
  the route, before anything reaches R2.
- **`@aws-sdk/client-s3` is imported dynamically**, so the SDK is only loaded on
  requests that actually store a file.
