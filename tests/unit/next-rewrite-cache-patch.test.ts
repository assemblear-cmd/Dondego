import { describe, expect, it } from 'vitest';
import { patchTemplate } from '../../scripts/patch-next.mjs';

// What scripts/patch-next.mjs does to Next's page template before a build. The
// script's own header says why; these pin down that it changes exactly one line
// and stops the build when it cannot tell what it is looking at.

const UNPATCHED = [
  'const { parsedUrl, resolvedPathname } = prepareResult;',
  "const pathname = parsedUrl.pathname || '/';",
  'const prerenderInfo = routeModule.match(pathname, prerenderManifest);',
  'const isPrerendered = !!prerenderManifest.routes[resolvedPathname];',
].join('\n');

const PATCHED = UNPATCHED.replace(
  'routeModule.match(pathname, prerenderManifest)',
  'routeModule.match(resolvedPathname, prerenderManifest)',
);

describe('the Next page-template patch', () => {
  it('matches the on-demand route on the rewritten path', () => {
    const result = patchTemplate(UNPATCHED);

    expect(result.changed).toBe(true);
    expect(result.source).toBe(PATCHED);
  });

  it('leaves a template that already has the fix as it is', () => {
    const result = patchTemplate(PATCHED);

    expect(result.changed).toBe(false);
    expect(result.source).toBe(PATCHED);
  });

  it('stops when the line is gone', () => {
    expect(() => patchTemplate('const prerenderInfo = somethingElse(pathname);')).toThrow(
      /0 time\(s\) unpatched and 0 time\(s\) patched/,
    );
  });

  it('stops when the line appears more than once', () => {
    expect(() => patchTemplate(`${UNPATCHED}\n${UNPATCHED}`)).toThrow(/2 time\(s\) unpatched/);
  });

  it('stops when a template holds both forms', () => {
    expect(() => patchTemplate(`${UNPATCHED}\n${PATCHED}`)).toThrow(
      /1 time\(s\) unpatched and 1 time\(s\) patched/,
    );
  });

  it('stops when the rewritten path is not declared before the match', () => {
    const withoutIt = UNPATCHED.split('\n').slice(1, 3).join('\n');

    expect(() => patchTemplate(withoutIt)).toThrow(/resolvedPathname.+not declared/);
  });
});
