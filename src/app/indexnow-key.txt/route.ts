import { indexNowKey } from '@/lib/indexnow';

// Served at /indexnow-key.txt: the proof IndexNow asks for that whoever
// submits this site's addresses also runs the site. The body is the key and
// nothing else. With no key configured there is no file — a 404, exactly as if
// the feature did not exist.
//
// Read per request so the key can be set or rotated in the host's environment
// without a rebuild.
export const dynamic = 'force-dynamic';

export function GET() {
  const key = indexNowKey();
  if (!key) return new Response('Not found', { status: 404 });
  return new Response(key, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
