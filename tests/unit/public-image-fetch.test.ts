// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchPublicImage,
  httpsTransport,
  isPublicAddress,
  PublicFetchError,
  type Hop,
  type Resolver,
  type Transport,
} from '@/lib/net/public-image';
import { publishPoster } from '@/lib/telegram/client';

// The Telegram poster downloads poster images on our own runner. A poster
// address must never reach localhost, the internal network or the cloud
// metadata service, directly, through DNS or through a redirect, and the
// download is capped in size, time and type.

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const OPTIONS = { maxBytes: 1024, timeoutMs: 2000 };

function hop(partial: Partial<Hop> & { chunks?: Buffer[] }): Hop & { discarded: boolean } {
  const result = {
    status: 200,
    location: null,
    contentType: 'image/jpeg',
    contentLength: null,
    discarded: false,
    body: (async function* () {
      for (const chunk of partial.chunks ?? [JPEG]) yield chunk;
    })(),
    discard() {
      result.discarded = true;
    },
    ...partial,
  };
  return result;
}

/** A transport that answers from a list and records every URL it was sent. */
function scripted(...answers: Hop[]): Transport & { urls: string[] } {
  const urls: string[] = [];
  const transport: Transport = async (url) => {
    urls.push(url.href);
    const next = answers.shift();
    if (!next) throw new Error('unexpected request');
    return next;
  };
  return Object.assign(transport, { urls });
}

function resolvesTo(...addresses: string[]): Resolver {
  return (_host, _options, callback) =>
    callback(
      null,
      addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })),
    );
}

describe('isPublicAddress', () => {
  it('refuses loopback, private, link-local and reserved addresses', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.5.4',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '255.255.255.255',
      '::1',
      '::',
      'fe80::1',
      'fd00::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      'not-an-ip',
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });

  it('accepts public addresses', () => {
    for (const address of ['93.184.216.34', '8.8.8.8', '2606:4700:4700::1111', '::ffff:8.8.8.8']) {
      expect(isPublicAddress(address), address).toBe(true);
    }
  });
});

describe('fetchPublicImage', () => {
  it.each([
    'https://127.0.0.1/poster.jpg',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/poster.jpg',
    'https://10.0.0.8/poster.jpg',
    'http://cdn.example.test/poster.jpg',
    'https://cdn.example.test:8443/poster.jpg',
    'https://user:pass@cdn.example.test/poster.jpg',
    'file:///etc/passwd',
  ])('refuses %s without sending a request', async (url) => {
    const transport = scripted();
    await expect(fetchPublicImage(url, { ...OPTIONS, transport })).rejects.toBeInstanceOf(
      PublicFetchError,
    );
    expect(transport.urls).toEqual([]);
  });

  it('refuses a host whose DNS answer is private, on the real https path', async () => {
    for (const answer of [['127.0.0.1'], ['169.254.169.254'], ['93.184.216.34', '10.0.0.7']]) {
      await expect(
        fetchPublicImage('https://poster.example.test/a.jpg', {
          ...OPTIONS,
          resolve: resolvesTo(...answer),
        }),
      ).rejects.toThrow('poster address resolves to a private network');
    }
  });

  it('refuses a redirect to a private address', async () => {
    const first = hop({ status: 302, location: 'https://169.254.169.254/latest/meta-data/' });
    const transport = scripted(first);
    await expect(
      fetchPublicImage('https://cdn.example.test/poster.jpg', { ...OPTIONS, transport }),
    ).rejects.toThrow('poster address is a private network address');
    expect(transport.urls).toEqual(['https://cdn.example.test/poster.jpg']);
    expect(first.discarded).toBe(true);
  });

  it('checks DNS again after a redirect to another host', async () => {
    // First hop answered by the script, second by the real https transport
    // with a resolver that points the new host at the internal network.
    let calls = 0;
    const transport: Transport = (url, init) =>
      calls++ === 0
        ? Promise.resolve(hop({ status: 301, location: 'https://internal.example.test/x.jpg' }))
        : httpsTransport(url, init);
    await expect(
      fetchPublicImage('https://cdn.example.test/poster.jpg', {
        ...OPTIONS,
        transport,
        resolve: resolvesTo('10.0.0.7'),
      }),
    ).rejects.toThrow('poster address resolves to a private network');
    expect(calls).toBe(2);
  });

  it('refuses redirects to http and endless redirect chains', async () => {
    await expect(
      fetchPublicImage('https://cdn.example.test/a.jpg', {
        ...OPTIONS,
        transport: scripted(hop({ status: 302, location: 'http://cdn.example.test/a.jpg' })),
      }),
    ).rejects.toThrow('poster address is not https');

    const loop = () => hop({ status: 302, location: '/again.jpg' });
    await expect(
      fetchPublicImage('https://cdn.example.test/a.jpg', {
        ...OPTIONS,
        transport: scripted(loop(), loop(), loop(), loop(), loop()),
      }),
    ).rejects.toThrow('poster redirects too many times');
  });

  it('refuses an oversized file, by its declared length or while reading', async () => {
    const declared = hop({ contentLength: 6 * 1024 * 1024 });
    await expect(
      fetchPublicImage('https://cdn.example.test/a.jpg', { ...OPTIONS, transport: scripted(declared) }),
    ).rejects.toThrow('poster is over 1KB');
    expect(declared.discarded).toBe(true);

    const streamed = hop({ chunks: [JPEG, Buffer.alloc(600), Buffer.alloc(600)] });
    await expect(
      fetchPublicImage('https://cdn.example.test/a.jpg', { ...OPTIONS, transport: scripted(streamed) }),
    ).rejects.toThrow('poster is over 1KB');
    expect(streamed.discarded).toBe(true);
  });

  it('accepts only JPEG, PNG and WebP', async () => {
    await expect(
      fetchPublicImage('https://cdn.example.test/a.jpg', {
        ...OPTIONS,
        transport: scripted(hop({ contentType: 'text/html; charset=utf-8' })),
      }),
    ).rejects.toThrow('poster is text/html, not an image');

    await expect(
      fetchPublicImage('https://cdn.example.test/a', {
        ...OPTIONS,
        transport: scripted(hop({ contentType: 'application/octet-stream', chunks: [Buffer.from('<html>')] })),
      }),
    ).rejects.toThrow('not a JPEG, PNG or WebP image');

    const untyped = await fetchPublicImage('https://cdn.example.test/a', {
      ...OPTIONS,
      transport: scripted(hop({ contentType: null, chunks: [PNG] })),
    });
    expect(untyped.contentType).toBe('image/png');

    const followed = scripted(
      hop({ status: 302, location: '/real.jpg' }),
      hop({ contentType: 'image/jpeg', chunks: [JPEG] }),
    );
    const image = await fetchPublicImage('https://cdn.example.test/a.jpg', { ...OPTIONS, transport: followed });
    expect(image).toEqual({ bytes: JPEG, contentType: 'image/jpeg' });
    expect(followed.urls).toEqual(['https://cdn.example.test/a.jpg', 'https://cdn.example.test/real.jpg']);
  });

  it('gives up at the deadline', async () => {
    const hang: Transport = (_url, { signal }) =>
      new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    await expect(
      fetchPublicImage('https://cdn.example.test/a.jpg', { ...OPTIONS, timeoutMs: 30, transport: hang }),
    ).rejects.toThrow('poster download timed out');
  });
});

describe('publishPoster', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never downloads a metadata address and falls back to text', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/sendPhoto')) {
        return new Response(JSON.stringify({ ok: false, error_code: 400, description: 'wrong file' }));
      }
      if (url.includes('/sendMessage')) {
        return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }));
      }
      return new Response(JPEG, { headers: { 'content-type': 'image/jpeg' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await publishPoster(
      { token: 'test-token', chatId: '@test' },
      {
        imageUrl: 'https://169.254.169.254/latest/meta-data/iam/poster.jpg',
        caption: 'c',
        fallbackText: 't',
      },
    );

    expect(result.mode).toBe('text');
    expect(result.warnings.join(' ')).toContain('private network address');
    const fetched = fetchMock.mock.calls.map(([input]) => String(input));
    expect(fetched.some((url) => url.includes('169.254.169.254'))).toBe(false);
  });
});
