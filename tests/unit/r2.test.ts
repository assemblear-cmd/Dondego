import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { isR2Configured, publicUrlForKey, readR2Config, uploadToR2, type R2Config } from '@/lib/storage/r2';

// `readR2Config` is what decides whether an upload goes to the bucket or falls
// back to the local disk, so the "is it configured?" rules are the thing worth
// pinning down: all-or-nothing, whitespace-tolerant, no trailing slashes.

const FULL_ENV = {
  R2_ACCESS_KEY_ID: 'access-key',
  R2_ACCOUNT_ID: 'acct123',
  R2_BUCKET: 'dondego-uploads',
  R2_PUBLIC_BASE_URL: 'https://cdn.dondego.cl',
  R2_SECRET_ACCESS_KEY: 'secret-key',
};

// ---------------------------------------------------------------------------
// readR2Config

test('reads a complete configuration', () => {
  expect(readR2Config(FULL_ENV)).toEqual({
    accessKeyId: 'access-key',
    accountId: 'acct123',
    bucket: 'dondego-uploads',
    endpoint: 'https://acct123.r2.cloudflarestorage.com',
    publicBaseUrl: 'https://cdn.dondego.cl',
    secretAccessKey: 'secret-key',
  });
});

test('returns null when nothing is configured', () => {
  expect(readR2Config({})).toBeNull();
});

// A half-filled configuration is the dangerous case: it must read as "no
// bucket" so the caller keeps its fallback instead of failing every upload.
test.each(Object.keys(FULL_ENV))('returns null when %s is missing', (missing) => {
  const env = { ...FULL_ENV, [missing]: undefined };
  expect(readR2Config(env)).toBeNull();
});

test('treats blank and whitespace-only values as missing', () => {
  expect(readR2Config({ ...FULL_ENV, R2_BUCKET: '' })).toBeNull();
  expect(readR2Config({ ...FULL_ENV, R2_BUCKET: '   ' })).toBeNull();
});

// Values pasted from the Cloudflare dashboard often carry stray whitespace.
test('trims surrounding whitespace from values', () => {
  const config = readR2Config({ ...FULL_ENV, R2_ACCOUNT_ID: '  acct123  ' });
  expect(config?.accountId).toBe('acct123');
  expect(config?.endpoint).toBe('https://acct123.r2.cloudflarestorage.com');
});

test('strips trailing slashes from the public base URL', () => {
  const config = readR2Config({ ...FULL_ENV, R2_PUBLIC_BASE_URL: 'https://cdn.dondego.cl///' });
  expect(config?.publicBaseUrl).toBe('https://cdn.dondego.cl');
});

test('derives the S3 endpoint from the account id', () => {
  expect(readR2Config(FULL_ENV)?.endpoint).toBe('https://acct123.r2.cloudflarestorage.com');
});

// Jurisdiction-restricted buckets live on a different host.
test('honours an explicit endpoint override', () => {
  const config = readR2Config({ ...FULL_ENV, R2_ENDPOINT: 'https://acct123.eu.r2.cloudflarestorage.com' });
  expect(config?.endpoint).toBe('https://acct123.eu.r2.cloudflarestorage.com');
});

// ---------------------------------------------------------------------------
// isR2Configured

test('isR2Configured mirrors whether a configuration could be read', () => {
  expect(isR2Configured(FULL_ENV)).toBe(true);
  expect(isR2Configured({ ...FULL_ENV, R2_SECRET_ACCESS_KEY: '' })).toBe(false);
  expect(isR2Configured({})).toBe(false);
});

// ---------------------------------------------------------------------------
// publicUrlForKey

test('joins the public base URL and the object key', () => {
  const config = readR2Config(FULL_ENV) as R2Config;
  expect(publicUrlForKey('events/poster.jpg', config)).toBe(
    'https://cdn.dondego.cl/events/poster.jpg'
  );
});

// The base URL is already slash-stripped, so the key must not add a second one.
test('does not double up slashes between base URL and key', () => {
  const config = readR2Config({ ...FULL_ENV, R2_PUBLIC_BASE_URL: 'https://cdn.dondego.cl/' }) as R2Config;
  expect(publicUrlForKey('/events/poster.jpg', config)).toBe(
    'https://cdn.dondego.cl/events/poster.jpg'
  );
});

test('builds URLs against an r2.dev public bucket address', () => {
  const config = readR2Config({
    ...FULL_ENV,
    R2_PUBLIC_BASE_URL: 'https://pub-abc123.r2.dev',
  }) as R2Config;
  expect(publicUrlForKey('events/poster.jpg', config)).toBe(
    'https://pub-abc123.r2.dev/events/poster.jpg'
  );
});

// ---------------------------------------------------------------------------
// uploadToR2
//
// R2 speaks the S3 protocol, so the upload is checked against a stand-in
// endpoint rather than mocking the SDK: it catches a miswired client (wrong
// bucket, dropped content type, mangled body, unsigned request) in a way that
// asserting on constructor arguments would not.

type CapturedRequest = {
  authorization?: string;
  body: Buffer;
  cacheControl?: string;
  contentType?: string;
  method?: string;
  url?: string;
};

async function withStubEndpoint(
  run: (endpoint: string) => Promise<void>
): Promise<CapturedRequest[]> {
  const received: CapturedRequest[] = [];

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      received.push({
        authorization: req.headers.authorization,
        body: Buffer.concat(chunks),
        cacheControl: req.headers['cache-control'],
        contentType: req.headers['content-type'],
        method: req.method,
        url: req.url,
      });
      res.writeHead(200, { ETag: '"stub-etag"' });
      res.end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  return received;
}

test('stores the object with a signed request and returns its public URL', async () => {
  const body = Buffer.from('fake-image-bytes');
  let url = '';

  const requests = await withStubEndpoint(async (endpoint) => {
    const config = readR2Config({ ...FULL_ENV, R2_ENDPOINT: endpoint }) as R2Config;
    url = await uploadToR2({
      body,
      config,
      contentType: 'image/jpeg',
      key: 'events/123-uuid.jpg',
    });
  });

  expect(url).toBe('https://cdn.dondego.cl/events/123-uuid.jpg');
  expect(requests).toHaveLength(1);

  const [request] = requests;
  expect(request.method).toBe('PUT');
  expect(request.url).toContain('dondego-uploads');
  expect(request.url).toContain('events/123-uuid.jpg');
  expect(request.contentType).toBe('image/jpeg');
  // Keys carry a UUID, so stored objects are immutable and cacheable forever.
  expect(request.cacheControl).toBe('public, max-age=31536000, immutable');
  expect(request.authorization).toMatch(/^AWS4-HMAC-SHA256 /);
  // The bytes must arrive untouched — no chunked-transfer framing around them.
  expect(request.body.equals(body)).toBe(true);
}, 30_000);

test('surfaces a rejected upload instead of reporting a stored file', async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(403, { 'Content-Type': 'application/xml' });
    res.end('<Error><Code>AccessDenied</Code></Error>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const { port } = server.address() as AddressInfo;
    const config = readR2Config({
      ...FULL_ENV,
      R2_ENDPOINT: `http://127.0.0.1:${port}`,
    }) as R2Config;

    await expect(
      uploadToR2({
        body: Buffer.from('bytes'),
        config,
        contentType: 'image/jpeg',
        key: 'events/denied.jpg',
      })
    ).rejects.toThrow();
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 30_000);
