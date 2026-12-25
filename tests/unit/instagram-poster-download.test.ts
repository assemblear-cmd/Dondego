// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { downloadPoster } from '@/lib/instagram/media';
import { PublicFetchError, type Hop, type Resolver, type Transport } from '@/lib/net/public-image';

// The Instagram poster downloads poster images on our own runner, like the
// Telegram one. A poster address must never reach localhost, the internal
// network or the cloud metadata service, directly, through DNS or through a
// redirect.

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);

function hop(partial: Partial<Hop>): Hop {
  return {
    status: 200,
    location: null,
    contentType: 'image/jpeg',
    contentLength: null,
    body: (async function* () {
      yield JPEG;
    })(),
    discard() {},
    ...partial,
  };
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

const publicDns: Resolver = (_host, _options, callback) =>
  callback(null, [{ address: '93.184.216.34', family: 4 }]);

describe('Instagram poster download', () => {
  it.each([
    'http://cdn.example.test/poster.jpg',
    'https://127.0.0.1/poster.jpg',
    'https://169.254.169.254/latest/meta-data/',
    'https://[::1]/poster.jpg',
    'file:///etc/passwd',
  ])('refuses %s without sending a request', async (url) => {
    const transport = scripted();
    await expect(downloadPoster(url, { transport, resolve: publicDns })).rejects.toBeInstanceOf(
      PublicFetchError,
    );
    expect(transport.urls).toEqual([]);
  });

  it('refuses a redirect to an internal address', async () => {
    const transport = scripted(hop({ status: 302, location: 'https://10.0.0.7/poster.jpg' }));
    await expect(
      downloadPoster('https://cdn.example.test/poster.jpg', { transport, resolve: publicDns }),
    ).rejects.toBeInstanceOf(PublicFetchError);
    expect(transport.urls).toEqual(['https://cdn.example.test/poster.jpg']);
  });

  it('refuses something that is not an image', async () => {
    const transport = scripted(hop({ contentType: 'text/html' }));
    await expect(
      downloadPoster('https://cdn.example.test/poster.jpg', { transport, resolve: publicDns }),
    ).rejects.toThrow('not an image');
  });

  it('hands a public image on as a data URI', async () => {
    const transport = scripted(hop({}));
    const poster = await downloadPoster('https://cdn.example.test/poster.jpg', {
      transport,
      resolve: publicDns,
    });
    expect(poster.contentType).toBe('image/jpeg');
    expect(poster.dataUri).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`);
  });
});
