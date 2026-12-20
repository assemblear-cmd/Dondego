import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LISTING_REVALIDATE_SECONDS } from '@/lib/data/cache';

// One rule, held here for every route that is kept between requests: it is kept
// for as long as the listings under it are, and it says so in a number.
//
// A route declares its window with `export const revalidate`, and Next reads
// that line without running the file. Up to Next 14 these routes exported
// LISTING_REVALIDATE_SECONDS itself; from 15 the build refuses it ("Unknown
// identifier at revalidate"), so each one carries the number instead.
//
// That leaves one decision written down in a dozen places. A page kept longer
// than its data serves a stale catalogue; one kept shorter is rendered again
// for nothing, and those renders are what ran the database out of compute once
// already. So this reads the declarations back and holds them to the constant.

const APP = join('src', 'app');
const ROUTE_FILE = /^(page\.tsx|layout\.tsx|route\.ts)$/;
const DECLARATION = /^export const revalidate = (.+);$/m;

/** Kept for a window of its own, because no listing is behind it. */
const OWN_WINDOW = new Set([join(APP, 'sitemap.xml', 'route.ts')]);

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(path);
    return ROUTE_FILE.test(entry.name) ? [path] : [];
  });
}

const declared = routeFiles(APP).flatMap((path) => {
  const match = DECLARATION.exec(readFileSync(path, 'utf-8'));
  return match ? [{ path, value: match[1] }] : [];
});

describe('the window a cached route is kept for', () => {
  it('is declared by the listing pages at all', () => {
    // Guards the test itself: a pattern that stopped matching would pass the
    // two checks below by finding nothing to check.
    expect(declared.map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        join(APP, '[locale]', 'page.tsx'),
        join(APP, '[locale]', 'calendario', '[date]', 'page.tsx'),
        join(APP, '[locale]', 'shows', '[id]', 'page.tsx'),
      ])
    );
  });

  it('is written out as a number, which is all Next will read', () => {
    const offenders = declared
      .filter(({ value }) => !/^\d+$/.test(value))
      .map(({ path, value }) => `${path}: ${value}`);

    expect(offenders).toEqual([]);
  });

  it('is the window the listings themselves are cached for', () => {
    const offenders = declared
      .filter(({ path }) => !OWN_WINDOW.has(path))
      .filter(({ value }) => Number(value) !== LISTING_REVALIDATE_SECONDS)
      .map(({ path, value }) => `${path}: ${value}`);

    expect(offenders).toEqual([]);
  });
});
