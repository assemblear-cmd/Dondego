/**
 * Object storage for the files this site is handed: event posters, and the
 * supporting documents a verification request carries.
 *
 * None of these can live on the host's own disk. Vercel's functions ran on a
 * read-only filesystem; Render's free instances have a writable one that is
 * wiped on every redeploy, restart and spin-down, which is worse — the upload
 * appears to work and the poster disappears a day later. So uploads go to
 * Supabase Storage, which sits in the same project as the database and is the
 * one piece of free infrastructure this site already depends on.
 *
 * Two buckets, because the files have two audiences:
 *
 *   * posters go to a public bucket and are served straight from its URL;
 *   * verification documents go to a private bucket. Nothing in it has a URL
 *     anyone can open: the server reads it with the service key, or hands an
 *     authorized reader a signed link that expires within minutes.
 *
 * Server-only: the key below is a service-role credential that must never be
 * bundled into a page.
 */

const DEFAULT_BUCKET = 'uploads';
const DEFAULT_PRIVATE_BUCKET = 'verification-documents';

type StoreConfig = {
  origin: string;
  serviceKey: string;
  bucket: string;
  privateBucket: string;
};

function config(): StoreConfig | null {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return {
    // A trailing slash would double up in every path below.
    origin: url.replace(/\/+$/, ''),
    serviceKey,
    bucket: process.env.SUPABASE_STORAGE_BUCKET || DEFAULT_BUCKET,
    privateBucket: process.env.SUPABASE_PRIVATE_BUCKET || DEFAULT_PRIVATE_BUCKET,
  };
}

/** Whether uploads have somewhere durable to go. */
export function isObjectStoreConfigured(): boolean {
  return config() !== null;
}

/**
 * Percent-encodes each path segment while keeping the separators, so a key like
 * `events/1763-poster.jpg` survives as a path rather than becoming one segment.
 */
function encodeKey(key: string): string {
  return key
    .split('/')
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
    .join('/');
}

function authHeaders(serviceKey: string): Record<string, string> {
  // Supabase's gateway reads the key from `apikey`; Storage itself authorizes
  // the bearer token. Sending both works for the legacy JWT keys and the newer
  // secret keys alike.
  return { apikey: serviceKey, authorization: `Bearer ${serviceKey}` };
}

async function uploadObject(
  settings: StoreConfig,
  bucket: string,
  key: string,
  body: Blob,
  contentType: string,
  cacheControl: string
): Promise<void> {
  const response = await fetch(
    `${settings.origin}/storage/v1/object/${bucket}/${encodeKey(key)}`,
    {
      method: 'POST',
      headers: {
        ...authHeaders(settings.serviceKey),
        'content-type': contentType,
        // Every key here is freshly random, so these objects are never
        // rewritten; a collision is a bug worth failing on, not something to
        // overwrite.
        'x-upsert': 'false',
        'cache-control': cacheControl,
      },
      body,
    }
  );

  if (!response.ok) {
    // The body carries Supabase's own reason (a missing bucket, most often),
    // which is what makes a failed deploy diagnosable from the logs.
    const detail = await response.text().catch(() => '');
    throw new Error(`Upload rejected with ${response.status}: ${detail.slice(0, 300)}`);
  }
}

/**
 * Stores `body` under `key` in the public bucket and returns the URL it is
 * served from.
 *
 * Throws when the store is unconfigured or refuses the upload: callers decide
 * what a failed upload means for them, and none of them may report a file as
 * saved when it was not.
 */
export async function putPublicObject(
  key: string,
  body: Blob,
  contentType: string
): Promise<string> {
  const settings = config();
  if (!settings) throw new Error('Object store is not configured.');

  await uploadObject(
    settings,
    settings.bucket,
    key,
    body,
    contentType,
    'public, max-age=31536000, immutable'
  );
  return `${settings.origin}/storage/v1/object/public/${settings.bucket}/${encodeKey(key)}`;
}

/**
 * Stores `body` under `key` in the private bucket. Returns nothing a browser
 * could open: the key is the only handle, and it is only useful together with
 * the service key or a signed link from signPrivateObjectUrl.
 */
export async function putPrivateObject(
  key: string,
  body: Blob,
  contentType: string
): Promise<void> {
  const settings = config();
  if (!settings) throw new Error('Object store is not configured.');
  await uploadObject(settings, settings.privateBucket, key, body, contentType, 'private, no-store');
}

/** Longest a signed link to a private object may live. */
export const MAX_SIGNED_URL_SECONDS = 5 * 60;

/**
 * A short-lived link to one object in the private bucket, or null when the
 * store is unconfigured or does not have the object. With `downloadName` the
 * store answers with `Content-Disposition: attachment`, so the file is saved
 * rather than rendered.
 */
export async function signPrivateObjectUrl(
  key: string,
  options: { expiresInSec: number; downloadName?: string }
): Promise<string | null> {
  const settings = config();
  if (!settings) return null;

  const expiresIn = Math.min(
    Math.max(1, Math.floor(options.expiresInSec)),
    MAX_SIGNED_URL_SECONDS
  );
  const response = await fetch(
    `${settings.origin}/storage/v1/object/sign/${settings.privateBucket}/${encodeKey(key)}`,
    {
      method: 'POST',
      headers: { ...authHeaders(settings.serviceKey), 'content-type': 'application/json' },
      body: JSON.stringify({ expiresIn }),
      cache: 'no-store',
    }
  );
  if (!response.ok) return null;

  const payload = (await response.json().catch(() => null)) as { signedURL?: unknown } | null;
  const signedPath = typeof payload?.signedURL === 'string' ? payload.signedURL : null;
  // The store answers with a path under /storage/v1. Anything else is not a
  // link this function should hand to a browser.
  if (!signedPath || !signedPath.startsWith('/object/sign/')) return null;

  const url = new URL(`${settings.origin}/storage/v1${signedPath}`);
  if (options.downloadName) url.searchParams.set('download', options.downloadName);
  return url.toString();
}
