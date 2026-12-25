// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '../../next.config.mjs';
import { SCRIPT_HOSTS, scriptPolicy } from '@/lib/csp.mjs';
import { MAX_CSP_REPORT_BYTES, parseCspReport } from '@/lib/csp-report';
import { clearRateLimitStore, RATE_LIMIT_RULES } from '@/lib/rate-limit';
import { POST } from '@/app/api/csp-report/route';

// The script policy is only reported on for now (Content-Security-Policy-
// Report-Only), and the reports land on /api/csp-report. These tests pin the
// header every page carries, that the policy admits what the site really
// loads, and what the report route keeps of a report.

async function pageHeaders(): Promise<Map<string, string>> {
  const rules = await nextConfig.headers();
  const all = rules.find((rule) => rule.source === '/:path*');
  return new Map((all?.headers ?? []).map((h) => [h.key, h.value]));
}

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter((words) => words[0])
      .map(([name, ...sources]) => [name, sources]),
  );
}

/** Whether a host source such as https://*.example.com admits this URL. */
function hostAllows(source: string, href: string): boolean {
  const url = new URL(href);
  const match = /^(https?):\/\/(\*\.)?([^/]+)$/.exec(source);
  if (!match || `${match[1]}:` !== url.protocol) return false;
  return match[2] ? url.hostname.endsWith(`.${match[3]}`) : url.hostname === match[3];
}

describe('script policy header', () => {
  it('reports on scripts from every page without enforcing it', async () => {
    const headers = await pageHeaders();
    const policy = headers.get('Content-Security-Policy-Report-Only');
    expect(policy).toBeDefined();

    const d = directives(policy!);
    expect(d.get('script-src')).toEqual(expect.arrayContaining(["'self'", "'unsafe-inline'"]));
    expect(d.get('script-src')).not.toContain("'unsafe-eval'");
    expect(d.get('script-src-attr')).toContain("'none'");
    expect(d.get('report-uri')).toEqual(['/api/csp-report']);
    // With a report-to group named, Chrome stops posting to report-uri.
    expect(d.has('report-to')).toBe(false);

    // The enforced policy is untouched.
    expect(headers.get('Content-Security-Policy')).toBe(
      "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
    );
  });

  it('admits the Tag Manager script the root layout loads', () => {
    const layout = readFileSync(
      path.join(process.cwd(), 'src/app/[locale]/layout.tsx'),
      'utf8',
    );
    const gtm = /https:\/\/[^'"`]+\/gtm\.js/.exec(layout)?.[0];
    expect(gtm).toBeDefined();
    expect(SCRIPT_HOSTS.some((source) => hostAllows(source, gtm!))).toBe(true);
    // GA4's gtag.js, loaded by the container's Google tag.
    expect(
      SCRIPT_HOSTS.some((source) => hostAllows(source, 'https://www.googletagmanager.com/gtag/js')),
    ).toBe(true);
    expect(SCRIPT_HOSTS.some((source) => hostAllows(source, 'https://evil.example/gtm.js'))).toBe(
      false,
    );
  });

  it('lets next dev use eval, which a production build never does', () => {
    expect(directives(scriptPolicy({ dev: true })).get('script-src')).toContain("'unsafe-eval'");
    expect(directives(scriptPolicy()).get('script-src')).not.toContain("'unsafe-eval'");
  });
});

describe('parseCspReport', () => {
  it('reads a report-uri report and drops query strings', () => {
    const v = parseCspReport({
      'csp-report': {
        'document-uri': 'https://dondego.cl/es/checkout/success?session_id=cs_live_secret#top',
        'violated-directive': "script-src-elem 'self'",
        'blocked-uri': 'https://evil.example/x.js?token=abc',
        'source-file': 'https://dondego.cl/_next/static/chunks/app.js?v=1',
        'line-number': 12,
        'column-number': '7',
        'script-sample': 'alert(1)\n\u0000',
        disposition: 'report',
      },
    });
    expect(v).toEqual({
      directive: 'script-src-elem',
      blocked: 'https://evil.example/x.js',
      page: '/es/checkout/success',
      source: 'https://dondego.cl/_next/static/chunks/app.js',
      line: 12,
      column: 7,
      sample: 'alert(1)',
      disposition: 'report',
    });
  });

  it('keeps the keyword for a refused inline handler', () => {
    expect(
      parseCspReport({
        'csp-report': {
          'document-uri': 'https://dondego.cl/es/calendario/2026-12-22',
          'effective-directive': 'script-src-attr',
          'blocked-uri': 'inline',
          'script-sample': 'doSomething()',
        },
      }),
    ).toMatchObject({
      directive: 'script-src-attr',
      blocked: 'inline',
      page: '/es/calendario/2026-12-22',
      sample: 'doSomething()',
    });
  });

  it('ignores browser extensions and anything that is not a report', () => {
    expect(
      parseCspReport({
        'csp-report': {
          'document-uri': 'https://dondego.cl/',
          'effective-directive': 'script-src-elem',
          'blocked-uri': 'chrome-extension://abcdef/inject.js',
        },
      }),
    ).toBeNull();
    const reportingApiBatch = [{ type: 'csp-violation', body: { documentURL: 'https://dondego.cl/' } }];
    for (const junk of [null, 'x', 42, {}, [], reportingApiBatch, { 'csp-report': 'x' }]) {
      expect(parseCspReport(junk)).toBeNull();
    }
    // A directive name that is not one is dropped with its report.
    expect(
      parseCspReport({
        'csp-report': { 'document-uri': 'https://dondego.cl/', 'effective-directive': '<script>' },
      }),
    ).toBeNull();
  });
});

describe('POST /api/csp-report', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    clearRateLimitStore();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  function report(body: string, ip = '203.0.113.9'): NextRequest {
    return new NextRequest('https://dondego.cl/api/csp-report', {
      method: 'POST',
      headers: { 'content-type': 'application/csp-report', 'x-forwarded-for': ip },
      body,
    });
  }

  const legacy = JSON.stringify({
    'csp-report': {
      'document-uri': 'https://dondego.cl/es?ref=mail',
      'effective-directive': 'script-src-elem',
      'blocked-uri': 'https://evil.example/x.js',
    },
  });

  it('logs one line per report, without the query or the sender', async () => {
    const res = await POST(report(legacy));
    expect(res.status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0][0]);
    expect(line.startsWith('[csp-violation] ')).toBe(true);
    expect(JSON.parse(line.slice('[csp-violation] '.length))).toMatchObject({
      directive: 'script-src-elem',
      blocked: 'https://evil.example/x.js',
      page: '/es',
    });
    expect(line).not.toContain('ref=mail');
    expect(line).not.toContain('203.0.113.9');
  });

  it('refuses a body over the cap and malformed JSON without logging', async () => {
    const big = JSON.stringify({ 'csp-report': { pad: 'x'.repeat(MAX_CSP_REPORT_BYTES) } });
    expect((await POST(report(big))).status).toBe(413);
    expect((await POST(report('{not json'))).status).toBe(400);
    expect(warn).not.toHaveBeenCalled();
  });

  it('stops taking reports from one address past its budget', async () => {
    const { limit } = RATE_LIMIT_RULES.csp_report_ip;
    for (let i = 0; i < limit; i++) {
      expect((await POST(report(legacy))).status).toBe(204);
    }
    const refused = await POST(report(legacy));
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBeTruthy();
    // Another address still gets through.
    expect((await POST(report(legacy, '198.51.100.4'))).status).toBe(204);
  });
});
