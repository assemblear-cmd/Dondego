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
 * Server-only: the key below is a service-role credential that must never be
 * bundled into a page.
 */

const DEFAULT_BUCKET = 'uploads';

function config(): { origin: string; serviceKey: string; bucket: string } | null {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return {
    // A trailing slash would double up in every path below.
    origin: url.replace(/\/+$/, ''),
    serviceKey,
    bucket: process.env.SUPABASE_STORAGE_BUCKET || DEFAULT_BUCKET,
  };
}

/** Whether uploads have somewhere durable to go. */
export function isObjectStoreConfigured(): boolean {
  return config() !== null;
}

/**
 * Where this site's own stored objects are served from, ending in a slash, or
 * null when no store is configured. A URL that does not start with it was not
 * issued by putPublicObject.
 */
export function publicObjectPrefix(): string | null {
  const settings = config();
  return settings ? `${settings.origin}/storage/v1/object/public/${settings.bucket}/` : null;
}

/**
 * Percent-encodes each path segment while keeping the separators, so a key like
 * `events/1763-поster.jpg` survives as a path rather than becoming one segment.
 */
function encodeKey(key: string): string {
  return key
    .split('/')
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
    .join('/');
}

/**
 * Stores `body` under `key` and returns the URL it is served from.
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

  const { origin, serviceKey, bucket } = settings;
  const encoded = encodeKey(key);

  const response = await fetch(`${origin}/storage/v1/object/${bucket}/${encoded}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${serviceKey}`,
      'content-type': contentType,
      // Every key here is freshly random, so these objects are never rewritten;
      // a collision is a bug worth failing on, not something to overwrite.
      'x-upsert': 'false',
      'cache-control': 'public, max-age=31536000, immutable',
    },
    body,
  });

  if (!response.ok) {
    // The body carries Supabase's own reason (a missing bucket, most often),
    // which is what makes a failed deploy diagnosable from the logs.
    const detail = await response.text().catch(() => '');
    throw new Error(`Upload rejected with ${response.status}: ${detail.slice(0, 300)}`);
  }

  return `${origin}/storage/v1/object/public/${bucket}/${encoded}`;
}
