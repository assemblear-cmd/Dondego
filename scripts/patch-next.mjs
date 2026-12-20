// Applies one fix to the installed Next.js before a production build.
//
// Next 15.5 decides whether a page may be cached by matching the request's path
// against the page's on-demand route. After a middleware rewrite it matches the
// address the browser asked for, not the one the request was rewritten to. Our
// middleware rewrites every public address into its locale, so that
// "/calendario/2026-12-20" is served by "/es/calendario/2026-12-20", and under
// `next start` none of the on-demand listing pages matched: each was rendered on
// every request and sent with `Cache-Control: private, no-cache, no-store`,
// where Next 14 cached it for LISTING_REVALIDATE_SECONDS.
//
// Next 16.0.0 fixed this by matching on `resolvedPathname`. The 15.5 line never
// received the fix, so this script makes the same one-line change in the page
// template the build compiles.
//
// It does not guess. If the line is not there exactly once, in one form or the
// other, it fails the build: Next has changed this code and someone has to look.
// When an upgrade brings a Next that no longer needs this, delete the script
// together with its call in deploy-build.sh and its use in next.config.mjs.
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Names the patch in webpack's cache key; next.config.mjs says why. Change it
 * whenever the patch itself changes.
 */
export const NEXT_PATCH_ID = 'prerender-match-on-rewritten-path';

const ORIGINAL = 'routeModule.match(pathname, prerenderManifest)';
const FIXED = 'routeModule.match(resolvedPathname, prerenderManifest)';

/** The build compiles the second; the first is kept in step with it. */
export const TEMPLATES = [
  'dist/build/templates/app-page.js',
  'dist/esm/build/templates/app-page.js',
];

const HOW_TO_CHECK = [
  'To see whether Next still needs the patch: build, run `next start`, request an',
  'unprefixed day page such as /calendario/<date> twice, and look at the second',
  'response. `x-nextjs-cache: HIT` means Next caches it unaided and',
  'scripts/patch-next.mjs can be deleted; a `no-store` Cache-Control means the',
  'match has moved and the patch has to follow it.',
].join('\n');

/** @param {string} source @param {string} needle */
const count = (source, needle) => source.split(needle).length - 1;

/**
 * @param {string} source one of Next's page templates
 * @returns {{ changed: boolean, source: string }}
 */
export function patchTemplate(source) {
  const original = count(source, ORIGINAL);
  const fixed = count(source, FIXED);

  if (original === 0 && fixed === 1) return { changed: false, source };

  if (original === 1 && fixed === 0) {
    // The fix reads a variable, so this version of the template has to declare
    // it before the line that will use it.
    const declaredBefore = source.slice(0, source.indexOf(ORIGINAL));
    if (!declaredBefore.includes('resolvedPathname')) {
      throw new Error('`resolvedPathname` is not declared before the prerender match');
    }
    return { changed: true, source: source.replace(ORIGINAL, FIXED) };
  }

  throw new Error(
    `expected the prerender match exactly once, found it ${original} time(s) unpatched and ${fixed} time(s) patched`,
  );
}

function main() {
  const require = createRequire(import.meta.url);
  const nextPackage = require.resolve('next/package.json');
  const { version } = JSON.parse(readFileSync(nextPackage, 'utf8'));

  for (const template of TEMPLATES) {
    const file = path.join(path.dirname(nextPackage), template);
    try {
      const result = patchTemplate(readFileSync(file, 'utf8'));
      if (result.changed) writeFileSync(file, result.source);
      console.log(
        `patch-next: next@${version} ${template}: ${result.changed ? 'patched' : 'already in place'}`,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`patch-next: cannot patch next@${version} ${template}: ${reason}\n\n${HOW_TO_CHECK}`);
      process.exit(1);
    }
  }
}

// Run only as a command. next.config.mjs and the unit test import this file.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main();
}
