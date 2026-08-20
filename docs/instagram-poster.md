# Instagram poster

Mirrors the Telegram channel onto Instagram: whatever `@dondego_santiago` last
published goes out as one square feed post and one story.

- Code: `src/lib/instagram/`
- Runners: `prisma/instagram-post.ts`, `prisma/instagram-login.ts`
- Schedule: `.github/workflows/instagram-poster.yml`, 22:40 UTC daily
- Log table: `InstagramPost`

---

## Read this before turning it on

Instagram publishes no posting API for a personal or creator account, so this
job posts the only way such an account can be posted to: it opens a real
browser, signs in with a session a person captured by hand, and clicks through
the same create flow a person clicks through.

Two consequences the account owner should decide about, not the code:

1. **Automated posting is against Instagram's terms of use.** The risk is not
   theoretical — the account can be rate-limited, challenged or disabled. The
   job is built to look ordinary rather than to hide (see *Pacing*), and once a
   day is deliberately conservative, but nothing here makes that risk zero.
2. **The saved session is the account.** `INSTAGRAM_SESSION_STATE` holds the
   login cookies. Anyone holding them is signed in as the account, with no
   password and no 2FA prompt. It lives in a repository secret and in
   git-ignored local files, is never logged, and never appears in an error
   message.

The supported alternative is the Instagram Graph API, which needs the account
converted to a Business account linked to a Facebook Page. If that conversion is
acceptable, it is the better road: no browser, no session to expire, no DOM to
chase. This job exists because that conversion was not wanted.

---

## Setup

### 1. Capture a login

On a normal machine, on the network the account normally uses:

```bash
npm run instagram:login
```

A browser window opens. Sign in by hand — password, 2FA, "this was me",
whatever Instagram asks. The script waits for the login to land on the feed and
then writes two files:

| File | For |
|---|---|
| `.instagram-session.json` | local runs — point `INSTAGRAM_SESSION_FILE` at it |
| `.instagram-session.b64` | the CI secret — paste its contents into `INSTAGRAM_SESSION_STATE` |

Both are git-ignored. Do not commit them, do not paste them anywhere else.

### 2. Set the secrets

Repository secrets for the workflow:

| Secret | Value |
|---|---|
| `DATABASE_URL` | the production Neon connection string (same one the Telegram poster uses) |
| `INSTAGRAM_USERNAME` | the handle, without the `@` |
| `INSTAGRAM_SESSION_STATE` | the contents of `.instagram-session.b64` |

The run refuses to post if the session turns out to belong to a different
account than `INSTAGRAM_USERNAME`.

### 3. Push the schema

The mirror's memory is a new table, `InstagramPost`
(`prisma/migrations/20260820011500_instagram_post/`). It has to exist in the
target database before the first run, or every run fails on the read.

### 4. Try it without posting

```bash
npm run instagram:post -- --dry-run      # picks the event, prints the caption, opens nothing
npm run instagram:post -- --render-only  # also renders the two images (no login needed)
npm run instagram:post -- --check        # confirms the saved session still signs in
```

---

## What a run does

1. Reads the `TelegramPost` rows from the last 30 hours and the `InstagramPost`
   rows from the last 30 days.
2. Picks the newest channel post that has not been mirrored, has not already
   started, and is inside the window. Nothing to carry over is the normal
   outcome and exits cleanly.
3. Loads the event back out of `Show`/`Event` and builds the caption and the
   story wording from the same facts the channel post used.
4. Downloads the poster and renders two JPEGs — 1080×1080 for the feed,
   1080×1920 for the story — as HTML screenshotted by the same browser.
5. Opens Instagram with the saved session, confirms it is signed in as the right
   account, and publishes: feed post first, then a pause, then the story.
6. Writes one `InstagramPost` row naming the surfaces that actually landed.

**Selection lives in the Telegram poster, not here.** That pipeline already
encodes what "the next poster" means — this weekend first, then by how soon,
nothing repeated inside a week. A second independent selection would put two
different events on the two channels on the same day.

**The cards are composed, not cropped.** A scraped poster is whatever shape the
venue uploaded. Rendering a finished frame at the exact size Instagram accepts
means the run never has to drive Instagram's cropper, which is the most fragile
control in the flow. The poster is shown whole (`object-fit: contain`) over a
blurred copy of itself, because a poster is mostly type and cropping it cuts the
name off the event.

**Only what landed is recorded.** A story that fails after the feed post went
out records the feed post, warns, and exits non-zero. The next run will not
repeat the feed post.

## Pacing

`src/lib/instagram/human.ts` is the part that makes the automation move like a
person, because the alternative — filling a caption in one paste, clicking
dead-centre on every button, finishing in under a second — is the easiest thing
in the world to spot.

- Keystrokes are typed one at a time, with per-character delays drawn from a
  bell curve, extra beats at spaces and punctuation, and occasional pauses to
  think.
- The cursor travels along a Bézier arc with per-step noise, settles, and clicks
  off-centre, with a realistic button-press duration.
- Screens are read before they are acted on, proportionally to how much text
  they carry.
- The feed post and the story are separated by 25–70 seconds.
- The scheduled run starts at a random point inside the half hour after it
  fires, so the job does not land on the same second every day.
- The browser runs **headed under Xvfb**, not headless: headless is the single
  easiest signal to read. `navigator.webdriver`, the plugin list, the language
  list and the automation launch flag are all corrected too.

All of the timing is a pure function over a seeded RNG, so `--seed=N` replays a
run's exact rhythm and the distributions are unit-tested without a browser.

## When it breaks

Instagram's DOM changes without notice. Every control is looked up through a
*list* of candidate selectors in `src/lib/instagram/publish.ts` — Spanish labels
first, since the account is Chilean — and a step that matches none of them fails
with the name of the control and every selector it tried.

The workflow uploads an `instagram-poster-run` artifact on every run: the
rendered cards, plus a screenshot and a text dump of the page at the moment a
step gave up. Start there.

| Symptom | Cause | Fix |
|---|---|---|
| `redirected to the login page` | the session expired, or the password changed | `npm run instagram:login`, update the secret |
| `raised a login challenge` | Instagram wants the account holder | clear it in a normal browser, then re-capture |
| `not as @handle` | the secret holds another account's session | re-capture from the right account |
| `Could not find the "…" control` | the UI changed | add the new selector to the list in `publish.ts` |
| `never showed a confirmation` | the post probably went out; the toast was missed | check the account before re-running |
