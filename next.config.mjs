import { NEXT_PATCH_ID } from './scripts/patch-next.mjs';

// Baseline security headers applied to every response. These are safe defaults
// that do not restrict scripts (so Next.js hydration and the inline theme-init
// script keep working); a full script-src CSP with nonces is a follow-up. The
// CSP here still blocks framing, plugin/object embedding and <base> hijacking.
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    key: 'Permissions-Policy',
    // The web scanner uses the camera (same-origin); microphone/geolocation are
    // not used and are denied outright.
    value: 'camera=(self), microphone=(), geolocation=()',
  },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  },
];

const nextConfig = {
  // `X-Powered-By: Next.js` tells a scanner which advisories to try and tells a
  // visitor nothing.
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'picsum.photos' },
      { protocol: 'https', hostname: 'fastly.picsum.photos' },
    ],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // A path whose first segment carries a dot is a file as far as the middleware
  // is concerned, so it is never given a locale. The ones that exist — the
  // icons, robots.txt, the sitemap, anything in /public — are answered before
  // this runs. The ones that do not used to fall through to the `[locale]`
  // segment, which took "missing.png" for a language and answered with the
  // homepage and a 200. `afterFiles` is checked after every real file and
  // static route and before the dynamic ones, so only the missing reach it;
  // they are sent to an address no landing claims, which is the site's 404.
  async rewrites() {
    return {
      afterFiles: [{ source: '/:file([^/]*\\.[^/]*)/:rest*', destination: '/es/-' }],
    };
  },
  // scripts/patch-next.mjs edits a file inside node_modules, and webpack's
  // persistent cache takes everything there to be unchanged for as long as the
  // package's version is. A build made after the patch was added, changed or
  // removed would reuse pages compiled before it and silently ship the old
  // behaviour. Naming the patch in the cache's version makes that build start
  // clean.
  webpack(config) {
    if (config.cache && typeof config.cache === 'object') {
      config.cache.version = `${config.cache.version}|${NEXT_PATCH_ID}`;
    }
    return config;
  },
};

export default nextConfig;
