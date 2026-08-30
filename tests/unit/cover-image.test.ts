import { describe, expect, it } from 'vitest';
import { renderableCoverImage, scrapedCoverImage } from '@/lib/cover-image';

// The Meetup listings this guard was written for: every event whose group has
// no artwork carries the same house graphic, addressed relative to meetup.com.
const MEETUP_PAGE = 'https://www.meetup.com/fitfam-santiago/events/316077449/';
const MEETUP_STOCK_COVER = '/images/fallbacks/redesign/group-cover-5-square.webp';

describe('scrapedCoverImage', () => {
  it('resolves a relative path against the page it was read from', () => {
    expect(scrapedCoverImage('/media/poster.jpg', 'https://example.cl/obras/una-obra')).toBe(
      'https://example.cl/media/poster.jpg'
    );
  });

  it('keeps an absolute cover as it stands', () => {
    expect(scrapedCoverImage('https://cdn.example.cl/poster.jpg', MEETUP_PAGE)).toBe(
      'https://cdn.example.cl/poster.jpg'
    );
  });

  it('stores nothing for a source’s own "no artwork" graphic', () => {
    expect(scrapedCoverImage(MEETUP_STOCK_COVER, MEETUP_PAGE)).toBeNull();
  });

  it('stores nothing for an empty or missing image', () => {
    expect(scrapedCoverImage('   ', MEETUP_PAGE)).toBeNull();
    expect(scrapedCoverImage(null, MEETUP_PAGE)).toBeNull();
  });

  it('refuses anything that is not fetchable over http', () => {
    expect(scrapedCoverImage('data:image/png;base64,AAAA', MEETUP_PAGE)).toBeNull();
    expect(scrapedCoverImage('poster.jpg', '/not-a-page')).toBeNull();
  });
});

describe('renderableCoverImage', () => {
  it('drops the relative paths already stored, which would 404 on our origin', () => {
    // Exactly what the SUNSET YOGA tile drew a broken image from.
    expect(renderableCoverImage(MEETUP_STOCK_COVER)).toBeNull();
    expect(renderableCoverImage('')).toBeNull();
  });

  it('keeps an absolute cover and our own uploads', () => {
    expect(renderableCoverImage('https://cdn.example.cl/poster.jpg')).toBe(
      'https://cdn.example.cl/poster.jpg'
    );
    expect(renderableCoverImage('/uploads/events/poster-1.webp')).toBe(
      '/uploads/events/poster-1.webp'
    );
  });
});
