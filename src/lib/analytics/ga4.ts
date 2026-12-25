import { SignJWT, importPKCS8 } from 'jose';
import { z } from '@/lib/zod';
import type { RunReportRequest, RunReportResponse } from './report';

// Reading Google Analytics from the server.
//
// The site already sends every page view to Analytics through its tag manager;
// this is the way back — the admin page asks Analytics' reporting API for what
// it has collected. It signs in as a service account: a robot identity the
// owner creates in Google Cloud and adds to the Analytics property as a
// Viewer. Its key file is the one secret here. It is read from the environment,
// never written into a message, a log line or a cache key.

/** Google's token endpoint, which is also the audience a key signs for. */
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DATA_API = 'https://analyticsdata.googleapis.com/v1beta';
/** Read-only: this identity can look at reports and change nothing. */
const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
/** The API's own ceiling on reports per batch call. */
const BATCH_SIZE = 5;
const TIMEOUT_MS = 15_000;

export const GA4_PROPERTY_ID_VAR = 'GA4_PROPERTY_ID';
export const GA4_KEY_VAR = 'GA4_SERVICE_ACCOUNT_KEY';

export type Ga4Config = { propertyId: string; clientEmail: string; privateKey: string };

export type Ga4Setup =
  | { state: 'ready'; config: Ga4Config }
  /** Nobody has connected Analytics yet. */
  | { state: 'unset'; missing: string[] }
  /** Something was set, and it is not usable. */
  | { state: 'invalid'; problem: string };

/** A failure the admin can act on; its message is safe to put on the page. */
export class Ga4Error extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = 'Ga4Error';
  }
}

const keyFileSchema = z.object({
  client_email: z.string().email(),
  private_key: z.string().includes('PRIVATE KEY'),
});

/** The key file as JSON, whether it was pasted whole or as base64. */
function parseKeyFile(raw: string): unknown {
  const text = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
  return JSON.parse(text);
}

export function readGa4Setup(
  env: Record<string, string | undefined> = process.env
): Ga4Setup {
  const propertyId = (env[GA4_PROPERTY_ID_VAR] ?? '').trim().replace(/^properties\//, '');
  const rawKey = (env[GA4_KEY_VAR] ?? '').trim();

  const missing = [
    ...(propertyId ? [] : [GA4_PROPERTY_ID_VAR]),
    ...(rawKey ? [] : [GA4_KEY_VAR]),
  ];
  if (missing.length > 0) return { state: 'unset', missing };

  // The number ends up in a request URL, so it has to be a number and nothing
  // else. The usual mistake is the "G-…" measurement ID, which is a different
  // thing with a similar name.
  if (!/^\d{1,20}$/.test(propertyId)) {
    return {
      state: 'invalid',
      problem: `${GA4_PROPERTY_ID_VAR} must be the numeric property ID (digits only), not the "G-…" measurement ID.`,
    };
  }

  let keyFile: z.infer<typeof keyFileSchema>;
  try {
    keyFile = keyFileSchema.parse(parseKeyFile(rawKey));
  } catch {
    // The parser's own message quotes the text it choked on, and that text is
    // the secret — so it is dropped here and never shown or logged.
    return {
      state: 'invalid',
      problem: `${GA4_KEY_VAR} is not a service-account key file. Paste the whole JSON file Google Cloud downloaded, or its base64.`,
    };
  }

  return {
    state: 'ready',
    config: {
      propertyId,
      clientEmail: keyFile.client_email,
      // Some dashboards escape the line breaks of a pasted value a second time.
      privateKey: keyFile.private_key.replace(/\\n/g, '\n'),
    },
  };
}

const failureSchema = z.object({
  error: z.union([z.string(), z.object({ message: z.string().optional(), status: z.string().optional() })]),
  error_description: z.string().optional(),
});

/** What Google said went wrong, in its own words, cut to a readable length. */
function failureMessage(payload: unknown, status: number): string {
  const parsed = failureSchema.safeParse(payload);
  if (!parsed.success) return `Google answered with HTTP ${status}.`;

  const { error, error_description: description } = parsed.data;
  const said =
    typeof error === 'string'
      ? [error, description].filter(Boolean).join(': ')
      : (error.message ?? error.status ?? '');
  return said ? `Google answered with HTTP ${status}: ${said.slice(0, 600)}` : `Google answered with HTTP ${status}.`;
}

async function post(url: string, headers: Record<string, string>, body: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    throw new Ga4Error(timedOut ? 'Google did not answer in time.' : 'Google could not be reached.');
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Ga4Error(failureMessage(payload, response.status), response.status);
  return payload;
}

const tokenSchema = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });

// One token serves an hour of requests. Kept per service account, in memory
// only: a new server instance simply asks for its own.
const tokens = new Map<string, { value: string; expiresAt: number }>();
const TOKEN_MARGIN_MS = 60_000;

async function accessToken(config: Ga4Config): Promise<string> {
  const held = tokens.get(config.clientEmail);
  if (held && held.expiresAt - TOKEN_MARGIN_MS > Date.now()) return held.value;

  let assertion: string;
  try {
    const key = await importPKCS8(config.privateKey, 'RS256');
    assertion = await new SignJWT({ scope: SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(config.clientEmail)
      .setAudience(TOKEN_URL)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);
  } catch {
    throw new Ga4Error(`The private key inside ${GA4_KEY_VAR} could not be read.`);
  }

  const payload = await post(
    TOKEN_URL,
    { 'content-type': 'application/x-www-form-urlencoded' },
    new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString()
  );

  const token = tokenSchema.safeParse(payload);
  if (!token.success) throw new Ga4Error('Google did not hand back an access token.');

  tokens.set(config.clientEmail, {
    value: token.data.access_token,
    expiresAt: Date.now() + token.data.expires_in * 1000,
  });
  return token.data.access_token;
}

const reportSchema = z.object({
  rows: z
    .array(
      z.object({
        dimensionValues: z.array(z.object({ value: z.string().optional() })).optional(),
        metricValues: z.array(z.object({ value: z.string().optional() })).optional(),
      })
    )
    .optional(),
  rowCount: z.number().optional(),
});
const batchSchema = z.object({ reports: z.array(reportSchema).optional() });

/**
 * Runs the reports and hands their answers back in the order they were asked.
 * Throws a {@link Ga4Error} for anything Google refuses or fails to answer.
 */
export async function runReports(
  config: Ga4Config,
  requests: RunReportRequest[]
): Promise<RunReportResponse[]> {
  const token = await accessToken(config);

  const batches: RunReportRequest[][] = [];
  for (let start = 0; start < requests.length; start += BATCH_SIZE) {
    batches.push(requests.slice(start, start + BATCH_SIZE));
  }

  const answers = await Promise.all(
    batches.map(async (batch) => {
      let payload: unknown;
      try {
        payload = await post(
          `${DATA_API}/properties/${config.propertyId}:batchRunReports`,
          { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          JSON.stringify({ requests: batch })
        );
      } catch (error) {
        // A token Google no longer accepts must not be offered again.
        if (error instanceof Ga4Error && error.status === 401) tokens.delete(config.clientEmail);
        throw error;
      }

      const parsed = batchSchema.safeParse(payload);
      const reports = parsed.success ? (parsed.data.reports ?? []) : [];
      if (reports.length !== batch.length) {
        throw new Ga4Error('Google Analytics answered in a shape this page does not understand.');
      }
      return reports;
    })
  );

  return answers.flat();
}
