import { defaultLocale, isLocale } from '@/i18n/config';
import { findPostedHref } from '@/lib/data/instagramPosts';
import { CAPTION_CAMPAIGN, INSTAGRAM_PATH, readPostCode } from '@/lib/instagram/link';
import { localePath } from '@/lib/seo';

// dondego.cl/ig/7kdo0w — the address an Instagram caption prints for its event.
//
// It is typed by hand, so a wrong one is likely and is not an error: it leads to
// the list of everything posted, where the poster can be found by eye.

export const dynamic = 'force-dynamic';

type CodeRouteContext = { params: Promise<{ locale: string; code: string }> };

export async function GET(_request: Request, { params }: CodeRouteContext) {
  const { locale, code: segment } = await params;
  const code = readPostCode(segment);
  const href = (code && (await findPostedHref(code))) || INSTAGRAM_PATH;
  const path = localePath(href, isLocale(locale) ? locale : defaultLocale);
  // Relative, so it stays on whichever host was asked. Not permanent: the page
  // behind an address moves when the source corrects the event's title.
  return new Response(null, {
    status: 307,
    headers: { Location: `${path}?${CAPTION_CAMPAIGN}` },
  });
}
