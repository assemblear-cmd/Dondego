import { NextRequest } from 'next/server';
import { MAX_CSP_REPORT_BYTES, parseCspReport } from '@/lib/csp-report';
import { clientIp, consumeRateLimit } from '@/lib/rate-limit';

// Browsers post here what the Report-Only script policy (src/lib/csp.mjs)
// would have refused. Each violation becomes one log line starting with
// "[csp-violation]", so the runtime logs can be searched for it. Nothing is
// stored, and the sender's address is not logged.
export const dynamic = 'force-dynamic';

function empty(status: number, headers?: HeadersInit): Response {
  return new Response(null, { status, headers });
}

/** The body as text, or null once it passes `max` bytes. */
async function readCapped(req: Request, max: number): Promise<string | null> {
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function POST(req: NextRequest) {
  const limit = await consumeRateLimit('csp_report_ip', clientIp(req.headers));
  if (!limit.ok) return empty(429, { 'Retry-After': String(limit.retryAfterSec) });

  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > MAX_CSP_REPORT_BYTES) return empty(413);
  const body = await readCapped(req, MAX_CSP_REPORT_BYTES);
  if (body === null) return empty(413);

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return empty(400);
  }

  const violation = parseCspReport(payload);
  if (violation) console.warn(`[csp-violation] ${JSON.stringify(violation)}`);
  return empty(204);
}
