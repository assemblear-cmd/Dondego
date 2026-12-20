// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto';
import { importSPKI, jwtVerify } from 'jose';

// The way the admin page signs in to Google and asks Analytics for reports.
// Google is played by a stand-in `fetch`; the key is a real RSA key made for
// this run, so the signature the client sends can actually be checked.

// `unstable_cache` only works inside a Next request. Here it is a pass-through,
// which also means every call reaches the stand-in.
vi.mock('next/cache', () => ({ unstable_cache: (loader: unknown) => loader }));

import { Ga4Error, readGa4Setup, runReports, type Ga4Config } from '@/lib/analytics/ga4';
import { loadAnalytics } from '@/lib/analytics/load';
import type { RunReportRequest } from '@/lib/analytics/report';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const TOKEN = 'stand-in-access-token';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

// A token is remembered per service account for the life of the module, so
// each test signs in as its own.
let accounts = 0;
function freshConfig(): Ga4Config {
  accounts += 1;
  return {
    propertyId: '123456789',
    clientEmail: `reader-${accounts}@project.iam.gserviceaccount.com`,
    privateKey,
  };
}

function keyFile(email = 'reader@project.iam.gserviceaccount.com'): string {
  return JSON.stringify({ type: 'service_account', client_email: email, private_key: privateKey });
}

type Call = { url: string; headers: Record<string, string>; body: string };

/** Installs a stand-in for Google and records what it was sent. */
function standIn(reply: (call: Call) => Response | Promise<Response>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { headers: Record<string, string>; body: string }) => {
      const call = { url, headers: init.headers, body: init.body };
      calls.push(call);
      return reply(call);
    })
  );
  return calls;
}

const tokenReply = () => Response.json({ access_token: TOKEN, expires_in: 3600, token_type: 'Bearer' });

/** Answers each report with one row naming the report's own metric. */
function reportsReply(call: Call): Response {
  const { requests } = JSON.parse(call.body) as { requests: RunReportRequest[] };
  return Response.json({
    reports: requests.map((request) => ({
      rows: [{ dimensionValues: [{ value: request.metrics[0].name }], metricValues: [{ value: '1' }] }],
      rowCount: 1,
    })),
  });
}

function request(metric: string): RunReportRequest {
  return { dateRanges: [{ startDate: '7daysAgo', endDate: 'yesterday' }], metrics: [{ name: metric }] };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('readGa4Setup', () => {
  it('says which variables are missing when Analytics is not connected', () => {
    expect(readGa4Setup({})).toEqual({
      state: 'unset',
      missing: ['GA4_PROPERTY_ID', 'GA4_SERVICE_ACCOUNT_KEY'],
    });
    expect(readGa4Setup({ GA4_PROPERTY_ID: '123456789', GA4_SERVICE_ACCOUNT_KEY: '  ' })).toEqual({
      state: 'unset',
      missing: ['GA4_SERVICE_ACCOUNT_KEY'],
    });
  });

  it('reads the key file pasted whole', () => {
    expect(readGa4Setup({ GA4_PROPERTY_ID: ' 123456789 ', GA4_SERVICE_ACCOUNT_KEY: keyFile() })).toEqual({
      state: 'ready',
      config: {
        propertyId: '123456789',
        clientEmail: 'reader@project.iam.gserviceaccount.com',
        privateKey,
      },
    });
  });

  it('reads the key file as base64, and a property written the way the API writes it', () => {
    const setup = readGa4Setup({
      GA4_PROPERTY_ID: 'properties/123456789',
      GA4_SERVICE_ACCOUNT_KEY: Buffer.from(keyFile()).toString('base64'),
    });
    expect(setup).toMatchObject({ state: 'ready', config: { propertyId: '123456789', privateKey } });
  });

  it('restores line breaks a dashboard escaped a second time', () => {
    const escaped = JSON.stringify({
      client_email: 'reader@project.iam.gserviceaccount.com',
      private_key: privateKey.replace(/\n/g, '\\n'),
    });
    const setup = readGa4Setup({ GA4_PROPERTY_ID: '123456789', GA4_SERVICE_ACCOUNT_KEY: escaped });
    expect(setup).toMatchObject({ state: 'ready', config: { privateKey } });
  });

  it('refuses the measurement ID, which is the usual thing to paste by mistake', () => {
    const setup = readGa4Setup({ GA4_PROPERTY_ID: 'G-ABC123XYZ', GA4_SERVICE_ACCOUNT_KEY: keyFile() });
    expect(setup.state).toBe('invalid');
    expect(setup).toMatchObject({ problem: expect.stringContaining('numeric property ID') });
  });

  it.each([
    ['text that is not JSON', 'sk-not-a-key-file-0123456789'],
    ['JSON that is not a key file', JSON.stringify({ client_email: 'reader@project.iam.gserviceaccount.com' })],
    ['a key file with no usable email', JSON.stringify({ client_email: 'nobody', private_key: privateKey })],
  ])('refuses %s without repeating it', (_what, value) => {
    const setup = readGa4Setup({ GA4_PROPERTY_ID: '123456789', GA4_SERVICE_ACCOUNT_KEY: value });
    expect(setup.state).toBe('invalid');
    // JSON.parse quotes what it could not read. That text is the secret.
    expect(JSON.stringify(setup)).not.toContain(value.slice(0, 12));
    expect(JSON.stringify(setup)).not.toContain('PRIVATE KEY-----');
  });
});

describe('runReports', () => {
  it('signs in with a read-only assertion made from the key', async () => {
    const config = freshConfig();
    const calls = standIn((call) => (call.url === TOKEN_URL ? tokenReply() : reportsReply(call)));

    await runReports(config, [request('sessions')]);

    const signIn = calls[0];
    expect(signIn.url).toBe(TOKEN_URL);
    expect(signIn.headers['content-type']).toBe('application/x-www-form-urlencoded');

    const form = new URLSearchParams(signIn.body);
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');

    // Checked against the public half: it is a real signature by this key.
    const { payload, protectedHeader } = await jwtVerify(
      form.get('assertion') ?? '',
      await importSPKI(publicKey, 'RS256'),
      { issuer: config.clientEmail, audience: TOKEN_URL }
    );
    expect(protectedHeader).toMatchObject({ alg: 'RS256', typ: 'JWT' });
    expect(payload.scope).toBe('https://www.googleapis.com/auth/analytics.readonly');
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(3600);
  });

  it('asks for at most five reports per call and returns the answers in the order asked', async () => {
    const config = freshConfig();
    const calls = standIn((call) => (call.url === TOKEN_URL ? tokenReply() : reportsReply(call)));
    const metrics = ['a', 'b', 'c', 'd', 'e', 'f'];

    const answers = await runReports(config, metrics.map(request));

    const batches = calls.filter((call) => call.url !== TOKEN_URL);
    expect(batches.map((call) => call.url)).toEqual([
      'https://analyticsdata.googleapis.com/v1beta/properties/123456789:batchRunReports',
      'https://analyticsdata.googleapis.com/v1beta/properties/123456789:batchRunReports',
    ]);
    expect(batches.map((call) => (JSON.parse(call.body) as { requests: unknown[] }).requests.length)).toEqual([5, 1]);
    for (const call of batches) expect(call.headers.authorization).toBe(`Bearer ${TOKEN}`);

    expect(answers.map((report) => report.rows?.[0].dimensionValues?.[0].value)).toEqual(metrics);
  });

  it('signs in once and reuses the token', async () => {
    const config = freshConfig();
    const calls = standIn((call) => (call.url === TOKEN_URL ? tokenReply() : reportsReply(call)));

    await runReports(config, [request('sessions')]);
    await runReports(config, [request('sessions')]);

    expect(calls.filter((call) => call.url === TOKEN_URL)).toHaveLength(1);
  });

  it('signs in again after Google stops accepting the token', async () => {
    const config = freshConfig();
    let refuse = true;
    const calls = standIn((call) => {
      if (call.url === TOKEN_URL) return tokenReply();
      if (!refuse) return reportsReply(call);
      refuse = false;
      return Response.json({ error: { code: 401, message: 'Invalid Credentials', status: 'UNAUTHENTICATED' } }, { status: 401 });
    });

    await expect(runReports(config, [request('sessions')])).rejects.toMatchObject({ status: 401 });
    await runReports(config, [request('sessions')]);

    expect(calls.filter((call) => call.url === TOKEN_URL)).toHaveLength(2);
  });

  it("passes on Google's own reason when it refuses the report", async () => {
    const reason = 'User does not have sufficient permissions for this property.';
    standIn((call) =>
      call.url === TOKEN_URL
        ? tokenReply()
        : Response.json({ error: { code: 403, message: reason, status: 'PERMISSION_DENIED' } }, { status: 403 })
    );

    const failure = await runReports(freshConfig(), [request('sessions')]).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Ga4Error);
    expect(failure).toMatchObject({ status: 403, message: `Google answered with HTTP 403: ${reason}` });
  });

  it("passes on Google's own reason when it refuses the sign-in", async () => {
    const calls = standIn(() =>
      Response.json({ error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }, { status: 400 })
    );

    await expect(runReports(freshConfig(), [request('sessions')])).rejects.toThrow(
      'Google answered with HTTP 400: invalid_grant: Invalid JWT Signature.'
    );
    // Refused at the door: no report was asked for.
    expect(calls).toHaveLength(1);
  });

  it('reports an answer that is not JSON by its status alone', async () => {
    standIn((call) =>
      call.url === TOKEN_URL ? tokenReply() : new Response('<html>Bad Gateway</html>', { status: 502 })
    );

    await expect(runReports(freshConfig(), [request('sessions')])).rejects.toThrow('Google answered with HTTP 502.');
  });

  it('says so when Google cannot be reached or is too slow', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(runReports(freshConfig(), [request('sessions')])).rejects.toThrow('Google could not be reached.');

    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeout));
    await expect(runReports(freshConfig(), [request('sessions')])).rejects.toThrow('Google did not answer in time.');
  });

  it('refuses an answer with a different number of reports than it asked for', async () => {
    standIn((call) => (call.url === TOKEN_URL ? tokenReply() : Response.json({ reports: [] })));

    await expect(runReports(freshConfig(), [request('sessions')])).rejects.toThrow(/shape this page does not understand/);
  });

  it('never reaches Google with a key it cannot read', async () => {
    const calls = standIn(() => tokenReply());
    const config = { ...freshConfig(), privateKey: '-----BEGIN PRIVATE KEY-----\nnot a key\n-----END PRIVATE KEY-----' };

    await expect(runReports(config, [request('sessions')])).rejects.toThrow(/private key .* could not be read/);
    expect(calls).toHaveLength(0);
  });
});

describe('loadAnalytics', () => {
  /** Answers each of the page's six reports by the first thing it asks for. */
  function analyticsReply(call: Call): Response {
    const rowsFor: Record<string, [string[], string[]]> = {
      '': [[], ['10', '8', '30', '6']],
      pagePath: [['/calendario'], ['20']],
      sessionDefaultChannelGroup: [['Direct', '(direct) / (none)'], ['10', '6']],
      landingPage: [['/calendario'], ['10']],
      linkDomain: [['ticketplus.cl'], ['4']],
      pageReferrer: [['https://dondego.cl/calendario', '/shows/a', 'dondego.cl'], ['5']],
    };
    const { requests } = JSON.parse(call.body) as { requests: RunReportRequest[] };
    return Response.json({
      reports: requests.map((item) => {
        const [dims, metrics] = rowsFor[item.dimensions?.[0]?.name ?? ''];
        return {
          rows: [
            {
              dimensionValues: dims.map((value) => ({ value })),
              metricValues: metrics.map((value) => ({ value })),
            },
          ],
          rowCount: 1,
        };
      }),
    });
  }

  function connect(email: string): void {
    vi.stubEnv('GA4_PROPERTY_ID', '123456789');
    vi.stubEnv('GA4_SERVICE_ACCOUNT_KEY', keyFile(email));
  }

  it('asks Google nothing while Analytics is not connected', async () => {
    vi.stubEnv('GA4_PROPERTY_ID', '');
    vi.stubEnv('GA4_SERVICE_ACCOUNT_KEY', '');
    const calls = standIn(() => tokenReply());

    await expect(loadAnalytics(28)).resolves.toEqual({
      state: 'unset',
      missing: ['GA4_PROPERTY_ID', 'GA4_SERVICE_ACCOUNT_KEY'],
    });
    expect(calls).toHaveLength(0);
  });

  it('turns the six answers into the report the page shows', async () => {
    connect('loader-ok@project.iam.gserviceaccount.com');
    const calls = standIn((call) => (call.url === TOKEN_URL ? tokenReply() : analyticsReply(call)));

    const result = await loadAnalytics(7);

    expect(result).toMatchObject({
      state: 'ready',
      propertyId: '123456789',
      report: {
        days: 7,
        totals: { sessions: 10, visitors: 8, views: 30, engagedSessions: 6 },
        pages: [{ path: '/calendario', views: 20 }],
        channels: [{ channel: 'Direct', sessions: 10 }],
        landings: [{ path: '/calendario', sessions: 10 }],
        outboundClicks: 4,
      },
    });
    if (result.state !== 'ready') throw new Error('unreachable');
    expect(result.report.transitions).toHaveLength(1);
    expect(result.report.transitions[0]).toMatchObject({ from: '/calendario', views: 5 });

    // Every report covers the period that was asked for.
    const asked = calls
      .filter((call) => call.url !== TOKEN_URL)
      .flatMap((call) => (JSON.parse(call.body) as { requests: RunReportRequest[] }).requests);
    expect(asked).toHaveLength(6);
    for (const item of asked) expect(item.dateRanges[0].startDate).toBe('7daysAgo');
  });

  it("hands the page Google's refusal, and logs it without the key or the token", async () => {
    connect('loader-refused@project.iam.gserviceaccount.com');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    standIn((call) =>
      call.url === TOKEN_URL
        ? tokenReply()
        : Response.json(
            { error: { code: 403, message: 'Google Analytics Data API has not been used in project 42.', status: 'PERMISSION_DENIED' } },
            { status: 403 }
          )
    );

    const result = await loadAnalytics(28);

    expect(result).toEqual({
      state: 'failed',
      problem: 'Google answered with HTTP 403: Google Analytics Data API has not been used in project 42.',
    });

    const written = JSON.stringify([result, logged.mock.calls]);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(written).not.toContain(TOKEN);
    expect(written).not.toContain('PRIVATE KEY');
  });
});
