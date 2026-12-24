/**
 * Creates or reconfigures this site's Supabase Storage buckets to match
 * src/lib/storage/buckets.ts. Safe to run more than once.
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npx tsx scripts/storage-buckets.ts
 *
 * Reads both values from the environment only; it never prints the key.
 */
import { bucketSpecs, type BucketSpec } from '../src/lib/storage/buckets';

async function main(): Promise<void> {
  const url = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.');
  }
  const headers = {
    apikey: key,
    authorization: `Bearer ${key}`,
    'content-type': 'application/json',
  };

  for (const spec of bucketSpecs()) {
    const body = (bucket: BucketSpec) =>
      JSON.stringify({
        public: bucket.public,
        file_size_limit: bucket.fileSizeLimit,
        allowed_mime_types: bucket.allowedMimeTypes,
      });

    const existing = await fetch(`${url}/storage/v1/bucket/${spec.id}`, { headers });
    const response = existing.ok
      ? await fetch(`${url}/storage/v1/bucket/${spec.id}`, {
          method: 'PUT',
          headers,
          body: body(spec),
        })
      : await fetch(`${url}/storage/v1/bucket`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ id: spec.id, name: spec.id, ...JSON.parse(body(spec)) }),
        });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Bucket ${spec.id}: ${response.status} ${detail.slice(0, 300)}`);
    }
    console.log(
      `${existing.ok ? 'updated' : 'created'} ${spec.id}: ` +
        `${spec.public ? 'public' : 'private'}, ≤ ${spec.fileSizeLimit} bytes, ` +
        spec.allowedMimeTypes.join(', ')
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
