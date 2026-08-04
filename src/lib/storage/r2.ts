// Cloudflare R2 object storage, reached over its S3-compatible API.
//
// R2 is the durable home for user uploads: Vercel serves the app from a
// read-only filesystem, so anything written to `public/` at runtime either
// fails outright or vanishes with the instance. Configure the five R2_* vars
// below and uploads go to the bucket instead; leave them unset and the caller
// falls back to whatever it used before (see the event-cover upload route).

export type R2Config = {
  accessKeyId: string;
  accountId: string;
  bucket: string;
  endpoint: string;
  publicBaseUrl: string;
  secretAccessKey: string;
};

type EnvLike = Record<string, string | undefined>;

function trimmed(env: EnvLike, name: string): string {
  return (env[name] ?? '').trim();
}

/**
 * Reads the R2 settings out of the environment. Returns `null` unless every
 * required value is present — a half-configured bucket is treated as "no
 * bucket" so the caller keeps its fallback rather than failing every upload.
 */
export function readR2Config(env: EnvLike = process.env): R2Config | null {
  const accountId = trimmed(env, 'R2_ACCOUNT_ID');
  const accessKeyId = trimmed(env, 'R2_ACCESS_KEY_ID');
  const secretAccessKey = trimmed(env, 'R2_SECRET_ACCESS_KEY');
  const bucket = trimmed(env, 'R2_BUCKET');
  const publicBaseUrl = trimmed(env, 'R2_PUBLIC_BASE_URL').replace(/\/+$/, '');

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicBaseUrl) {
    return null;
  }

  // Jurisdiction-restricted buckets (EU, FedRAMP) live on a different host, so
  // allow an explicit endpoint to override the account-derived default.
  const endpoint = trimmed(env, 'R2_ENDPOINT') || `https://${accountId}.r2.cloudflarestorage.com`;

  return { accessKeyId, accountId, bucket, endpoint, publicBaseUrl, secretAccessKey };
}

export function isR2Configured(env: EnvLike = process.env): boolean {
  return readR2Config(env) !== null;
}

/**
 * The browser-facing URL for a stored object. Objects are read through the
 * bucket's public r2.dev address or a custom domain — never through the S3
 * endpoint, which requires signed requests.
 */
export function publicUrlForKey(key: string, config: R2Config): string {
  return `${config.publicBaseUrl}/${key.replace(/^\/+/, '')}`;
}

// One client per credential set. Route handlers run per-request, but the module
// is reused across invocations on a warm instance, so this keeps connection
// setup and credential parsing off the hot path.
let cached: { client: unknown; fingerprint: string } | null = null;

async function getClient(config: R2Config) {
  const { S3Client } = await import('@aws-sdk/client-s3');
  const fingerprint = `${config.endpoint}|${config.accessKeyId}`;

  if (!cached || cached.fingerprint !== fingerprint) {
    cached = {
      fingerprint,
      client: new S3Client({
        // R2 is single-region; the S3 protocol still requires a region for the
        // request signature, and "auto" is what Cloudflare specifies.
        region: 'auto',
        endpoint: config.endpoint,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      }),
    };
  }

  return cached.client as InstanceType<typeof S3Client>;
}

export type UploadToR2Options = {
  /** Raw bytes. Callers cap upload size before getting here. */
  body: Buffer;
  cacheControl?: string;
  config: R2Config;
  contentType: string;
  /** Object key inside the bucket, e.g. `events/1730-abc.jpg`. */
  key: string;
};

/**
 * Stores an object and returns its public URL. Throws if the bucket rejects the
 * write — callers must surface that rather than report a saved file.
 */
export async function uploadToR2({
  body,
  cacheControl = 'public, max-age=31536000, immutable',
  config,
  contentType,
  key,
}: UploadToR2Options): Promise<string> {
  const [{ PutObjectCommand }, client] = await Promise.all([
    import('@aws-sdk/client-s3'),
    getClient(config),
  ]);

  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      // Keys carry a UUID, so a stored object is never overwritten and can be
      // cached by the CDN indefinitely.
      CacheControl: cacheControl,
    })
  );

  return publicUrlForKey(key, config);
}
