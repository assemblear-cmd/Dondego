import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ASSET_GUARD_KEY, assetGuardInit } from '@/lib/asset-guard';

const FILES = 'https://dondego.cl/_next/static/';
const CSS = `${FILES}css/578dbd61a0ff6980.css`;
const JS = `${FILES}chunks/main-app-c2b842781f9af285.js`;

type Page = {
  /** Stylesheets on the page: address and number of rules, null if it never loaded. */
  sheets?: Array<{ href: string; rules: number | null }>;
  /** What the browser's timings say about the files it requested. */
  timings?: Array<{ name: string; decodedBodySize?: number; responseStatus?: number }>;
};

/**
 * Runs the inline script on a page whose browser cache and server hold the
 * given bodies, fires the page's load events and lets the fetches settle.
 */
async function visit(page: Page, bodies: { cached: string; served: string }) {
  const reload = vi.fn();
  const fetch = vi.fn(async (_url: string, init: { cache: string }) => ({
    ok: true,
    text: async () => (init.cache === 'reload' ? bodies.served : bodies.cached),
  }));
  const listeners: Array<() => void> = [];
  const addEventListener = (_type: string, fn: () => void) => listeners.push(fn);
  const links = (page.sheets ?? []).map(({ href, rules }) => ({
    href,
    sheet: rules === null ? null : { cssRules: { length: rules } },
  }));

  new Function('document', 'window', 'performance', 'location', 'fetch', assetGuardInit)(
    { addEventListener, querySelectorAll: () => links },
    { addEventListener },
    { getEntriesByType: () => page.timings ?? [] },
    { origin: 'https://dondego.cl', reload },
    fetch,
  );
  listeners.forEach((fire) => fire());
  await new Promise((resolve) => setTimeout(resolve, 0));

  return { reload, modes: fetch.mock.calls.map(([, init]) => init.cache) };
}

const bare: Page = { sheets: [{ href: CSS, rules: 0 }] };
const emptyScript: Page = { timings: [{ name: JS, decodedBodySize: 0, responseStatus: 200 }] };

describe('asset guard', () => {
  beforeEach(() => sessionStorage.clear());

  it('fetches an empty stylesheet past the cache and reloads once', async () => {
    const { reload, modes } = await visit(bare, { cached: '', served: '.a{}' });
    expect(modes).toEqual(['reload']);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads even when the browser never kept the empty stylesheet', async () => {
    const { reload } = await visit(bare, { cached: '.a{}', served: '.a{}' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('replaces an empty script, also where the browser reports no status', async () => {
    const { reload, modes } = await visit(emptyScript, { cached: '', served: 'x()' });
    expect(modes).toEqual(['force-cache', 'reload']);
    expect(reload).toHaveBeenCalledTimes(1);

    sessionStorage.clear();
    const silent = { timings: [{ name: JS, decodedBodySize: 0 }] };
    expect((await visit(silent, { cached: '', served: 'x()' })).reload).toHaveBeenCalledTimes(1);
  });

  it('does not take a zero in the timings for an empty script', async () => {
    const { reload, modes } = await visit(emptyScript, { cached: 'x()', served: 'x()' });
    expect(modes).not.toContain('reload');
    expect(reload).not.toHaveBeenCalled();
  });

  it('asks for nothing when every file arrived', async () => {
    const { reload, modes } = await visit(
      {
        sheets: [{ href: CSS, rules: 900 }],
        timings: [{ name: JS, decodedBodySize: 560, responseStatus: 200 }],
      },
      { cached: '.a{}', served: '.a{}' },
    );
    expect(modes).toEqual([]);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not reload while the server still answers with nothing', async () => {
    expect((await visit(bare, { cached: '', served: '' })).reload).not.toHaveBeenCalled();
    expect((await visit(emptyScript, { cached: '', served: '' })).reload).not.toHaveBeenCalled();
  });

  it('does not reload twice within a minute, and may after it', async () => {
    sessionStorage.setItem(ASSET_GUARD_KEY, String(Date.now() - 5_000));
    expect((await visit(bare, { cached: '', served: '.a{}' })).reload).not.toHaveBeenCalled();

    sessionStorage.setItem(ASSET_GUARD_KEY, String(Date.now() - 61_000));
    expect((await visit(bare, { cached: '', served: '.a{}' })).reload).toHaveBeenCalledTimes(1);
  });

  it('ignores files that failed to load and files of other sites', async () => {
    const gtm = 'https://www.googletagmanager.com/gtm.js';
    const { modes } = await visit(
      {
        sheets: [
          { href: CSS, rules: null },
          { href: 'https://example.com/a.css', rules: 0 },
        ],
        timings: [
          { name: JS, decodedBodySize: 0, responseStatus: 0 },
          { name: gtm, decodedBodySize: 0, responseStatus: 200 },
        ],
      },
      { cached: '', served: '.a{}' },
    );
    expect(modes).toEqual([]);
  });
});
