import './globals.css';
import type { Metadata } from 'next';
import Script from 'next/script';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { siteUrl } from '@/lib/seo';
import { getLocale } from '@/i18n/getLocale';

export const metadata: Metadata = {
  // Resolves canonical and Open Graph URLs against the deployed origin, which
  // is also what the sitemap uses (NEXT_PUBLIC_SITE_URL / APP_URL).
  metadataBase: new URL(siteUrl()),
  title: {
    default: 'DondeGO — Todos los eventos en Santiago',
    template: '%s · DondeGO',
  },
  description: 'Conciertos, exposiciones, eventos, charlas y conferencias. Crea tus eventos.',
  alternates: { canonical: '/' },
};

// Runs before paint so there is no light-mode flash. A saved choice wins;
// otherwise mobile starts dark while desktop continues to respect the OS.
const themeInit = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':matchMedia('(max-width: 767px)').matches||matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

const googleTagManagerInit = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-TWN2JRT5');`;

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
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-screen flex flex-col">
        {/* Google Tag Manager (noscript) */}
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-TWN2JRT5"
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
