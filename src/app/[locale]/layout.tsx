import '../globals.css';
import type { Metadata } from 'next';
import { Inter, PT_Serif } from 'next/font/google';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { assetGuardInit } from '@/lib/asset-guard';
import { siteUrl } from '@/lib/seo';
import { defaultLocale, getDictionary, isLocale, locales, type Locale } from '@/i18n/config';

// The tab title and the description are interface too, so they follow the
// visitor's language. A crawler sends no cookie and keeps getting the Spanish
// default, which is what the canonical pages are indexed as.
type LocaleParams = { params: Promise<{ locale: Locale }> };

// Which language variants to build ahead of time — and whether to build any.
//
// Prerendering both is the point of the segment: with the locale in the path
// instead of in a cookie, nothing in the render reads per-visitor state, so the
// HTML is generated once and served from the edge. Middleware puts the prefix
// there, and readers keep seeing dondego.cl/events.
//
// But rendering these pages reads the catalogue, and this repository is built
// by a Vercel project that has no DATABASE_URL — the same reason the sitemap is
// generated per request rather than at build time. Enumerating the locales
// unconditionally made that build fail on every page under this layout, the
// redirect stubs included, because the header below reads the catalogue too.
//
// So the list is empty exactly when there is no database to read. Next then
// prerenders nothing and the build touches no rows; `dynamicParams` still
// serves both locales on demand, and `revalidate` still caches what it renders.
export function generateStaticParams() {
  if (!process.env.DATABASE_URL) return [];
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const params = await props.params;
  const t = getDictionary(params.locale).meta;
  return {
    // Resolves canonical and Open Graph URLs against the deployed origin, which
    // is also what the sitemap uses (NEXT_PUBLIC_SITE_URL / APP_URL).
    metadataBase: new URL(siteUrl()),
    title: {
      default: t.title,
      template: '%s · DondeGO',
    },
    description: t.description,
    // No canonical here. Metadata is inherited, so one set in the layout is
    // the canonical of every page under it — and `/` on an event page tells a
    // search engine that the page is a copy of the homepage and should not be
    // indexed. Each indexable page names its own address instead.
  };
}

// Both faces are self-hosted by `next/font`: the files are fetched at build
// time, served from this origin next to the app's own assets, and preloaded
// with `font-display: swap` applied for us. The stylesheet used to reach
// Google Fonts with an `@import` inside globals.css, which is the slowest
// arrangement there is — the browser had to parse the route stylesheet before
// it even learned the font CSS existed, then fetch that before the font files.
// Exposed as CSS variables so the Tailwind `font-sans` / `font-serif` tokens
// keep working unchanged (see tailwind.config.ts).
//
// Inter is a variable font, so one axis covers every weight the UI asks for.
// PT Serif is not, so its four static cuts are listed explicitly.
const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

const ptSerif = PT_Serif({
  subsets: ['latin'],
  weight: ['400', '700'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-pt-serif',
});

// Runs before paint so there is no light-mode flash. A saved choice wins;
// otherwise mobile starts dark while desktop continues to respect the OS.
const themeInit = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':matchMedia('(max-width: 767px)').matches||matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

// The container that belongs to dondego.cl. Its published version carries the
// GA4 tag for the property and fires it on every page, so Analytics is measured
// through here and nowhere else — a gtag.js snippet next to it would count each
// page view twice. New tags belong in the container, not in this file.
//
// The snippet ships as a plain inline script, the way Google hands it out.
// next/script's beforeInteractive does not put it in the document: it queues the
// code in __next_s for the framework runtime to replay after hydration, so the
// served HTML holds no tag at all. Crawlers and Google's own tag detection read
// that HTML and conclude the site is untagged, and a visitor who leaves before
// the app chunks finish is never counted.
const googleTagManagerId = 'GTM-TWN2JRT5';
const googleTagManagerInit = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${googleTagManagerId}');`;

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  // A plain string, not LocaleParams: that is how Next types a dynamic segment,
  // and from 15.5 the build checks a layout's props against it.
  params: Promise<{ locale: string }>;
}) {
  // Content is served in the visitor's locale (Spanish by default), so the
  // document language has to follow it — otherwise Google offers to translate
  // the Spanish result for Spanish readers. Anything that is not a language
  // reads as the default, which is how getDictionary already treats it.
  const { locale: segment } = await params;
  const locale = isLocale(segment) ? segment : defaultLocale;

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${ptSerif.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Google Tag Manager */}
        <script dangerouslySetInnerHTML={{ __html: googleTagManagerInit }} />
        {/* End Google Tag Manager */}
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <script dangerouslySetInnerHTML={{ __html: assetGuardInit }} />
      </head>
      <body className="min-h-screen flex flex-col">
        {/* Google Tag Manager (noscript) */}
        <noscript>
          <iframe
            src={`https://www.googletagmanager.com/ns.html?id=${googleTagManagerId}`}
            height="0"
            width="0"
            style={{ display: 'none', visibility: 'hidden' }}
          />
        </noscript>
        {/* End Google Tag Manager (noscript) */}
        <Header locale={locale} />
        <main className="flex-1">{children}</main>
        <Footer locale={locale} />
      </body>
    </html>
  );
}
