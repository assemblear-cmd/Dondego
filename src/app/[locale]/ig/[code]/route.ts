import { defaultLocale, isLocale } from '@/i18n/config';
import { findPostedHref } from '@/lib/data/instagramPosts';
import { CAPTION_CAMPAIGN, INSTAGRAM_PATH, readPostCode } from '@/lib/instagram/link';
import { localePath } from '@/lib/seo';

// dondego.cl/ig/7kdo0w — the address an Instagram caption prints for its event.
// It opens the event at its seller, not its page here.
//
// It is typed by hand, so a wrong one is likely and is not an error: it leads to
// the list of everything posted, where the poster can be found by eye.

export const dynamic = 'force-dynamic';

type CodeRouteContext = { params: Promise<{ locale: string; code: string }> };

export async function GET(_request: Request, { params }: CodeRouteContext) {
  const { locale, code: segment } = await params;
  const code = readPostCode(segment);
  const href = (code && (await findPostedHref(code))) || INSTAGRAM_PATH;
  // A page here is given relative, so it stays on whichever host was asked.
  const location = href.startsWith('/')
    ? `${localePath(href, isLocale(locale) ? locale : defaultLocale)}?${CAPTION_CAMPAIGN}`
    : href;
  // Not permanent: a seller moves an event's page now and then.
  return new Response(null, { status: 307, headers: { Location: location } });
}
