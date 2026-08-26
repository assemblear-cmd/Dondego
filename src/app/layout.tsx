import './globals.css';
import type { Metadata } from 'next';
import Script from 'next/script';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { siteUrl } from '@/lib/seo';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary } from '@/i18n/config';

// The tab title and the description are interface too, so they follow the
// visitor's language. A crawler sends no cookie and keeps getting the Spanish
// default, which is what the canonical pages are indexed as.
export function generateMetadata(): Metadata {
  const t = getDictionary(getLocale()).meta;
  return {
    // Resolves canonical and Open Graph URLs against the deployed origin, which
    // is also what the sitemap uses (NEXT_PUBLIC_SITE_URL / APP_URL).
    metadataBase: new URL(siteUrl()),
    title: {
      default: t.title,
      template: '%s · DondeGO',
    },
    description: t.description,
    alternates: { canonical: '/' },
  };
}

// Runs before paint so there is no light-mode flash. A saved choice wins;
// otherwise mobile starts dark while desktop continues to respect the OS.
const themeInit = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':matchMedia('(max-width: 767px)').matches||matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

const googleTagManagerInit = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-M4CBH7X5');`;

// The published GTM container carries no GA4 tag, so routing analytics through
// it delivers nothing to the property. gtag.js talks to Analytics directly, the
// way Google hands the snippet out — keep the measurement ID out of the
// container so a hit is never counted twice.
const googleAnalyticsId = 'G-1VYM3971Z0';
const googleAnalyticsInit = `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${googleAnalyticsId}');`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Content is served in the visitor's locale (Spanish by default), so the
  // document language has to follow it — otherwise Google offers to translate
  // the Spanish result for Spanish readers.
  const locale = getLocale();

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        {/* Google Tag Manager */}
        <Script id="google-tag-manager" strategy="beforeInteractive">
          {googleTagManagerInit}
        </Script>
        {/* End Google Tag Manager */}
        {/* Google tag (gtag.js) */}
        <Script
          id="google-analytics-src"
          src={`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`}
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {googleAnalyticsInit}
        </Script>
        {/* End Google tag (gtag.js) */}
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-screen flex flex-col">
        {/* Google Tag Manager (noscript) */}
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-M4CBH7X5"
            height="0"
            width="0"
            style={{ display: 'none', visibility: 'hidden' }}
          />
        </noscript>
        {/* End Google Tag Manager (noscript) */}
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
