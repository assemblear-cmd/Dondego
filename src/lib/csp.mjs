// The script policy the site reports against. It is sent as
// Content-Security-Policy-Report-Only: browsers apply nothing and only report
// what they would have blocked to CSP_REPORT_PATH. Once the reports stay empty
// it can move into the enforced Content-Security-Policy header.
//
// Why it allows inline scripts and uses no nonce:
// - The listings are cached HTML shared by every visitor. A nonce has to be new
//   on each response, so it would turn every page into a per-request render
//   and lose that cache.
// - Hashes cannot replace it either: Next.js streams each page's data in inline
//   scripts whose text differs from page to page, so no fixed list covers them,
//   and a policy that names any hash makes browsers ignore 'unsafe-inline'.
//
// What it does restrict:
// - Script files come only from this site and from Google Tag Manager. The GTM
//   snippet in the root layout loads gtm.js from there, and the container's
//   Google tag (GA4) loads gtag.js from the same host.
// - script-src-attr 'none' refuses inline event handlers (onerror=, onclick=).
//   React never writes them, so markup that slipped into a page cannot run code
//   through them.

/**
 * Where browsers send violation reports. Only report-uri names it: a policy
 * that also names a report-to group makes Chrome ignore report-uri and queue
 * its reports for the Reporting API instead, and in testing none of those
 * queued reports arrived, while report-uri posts each one at once in every
 * browser.
 */
export const CSP_REPORT_PATH = '/api/csp-report';

/** Origins allowed to serve script files besides this site. */
export const SCRIPT_HOSTS = ['https://*.googletagmanager.com'];

/**
 * The Report-Only policy. `dev` adds 'unsafe-eval', which `next dev` needs for
 * its source maps and fast refresh; a production build does not use eval.
 *
 * @param {{ dev?: boolean }} [options]
 * @returns {string}
 */
export function scriptPolicy({ dev = false } = {}) {
  const scriptSrc = ["'self'", "'unsafe-inline'", ...SCRIPT_HOSTS];
  if (dev) scriptSrc.push("'unsafe-eval'");
  return [
    // 'report-sample' puts the first characters of a refused inline script or
    // handler in the report, which is how one is told apart from another.
    `script-src ${scriptSrc.join(' ')} 'report-sample'`,
    "script-src-attr 'none' 'report-sample'",
    "object-src 'none'",
    "base-uri 'self'",
    `report-uri ${CSP_REPORT_PATH}`,
  ].join('; ');
}
