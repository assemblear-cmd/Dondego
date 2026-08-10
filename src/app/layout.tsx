import './globals.css';
import type { Metadata } from 'next';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';
import { siteUrl } from '@/lib/seo';

export function generateMetadata(): Metadata {
  const t = getDictionary(getLocale()).site;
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

// Runs before paint to set the `dark` class from a saved choice or the OS
// preference, so there is no light-mode flash. Static string, no user input.
const themeInit = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // The page is served in the language the visitor picked, so say so: screen
  // readers and translation prompts both go by this attribute.
  const locale = getLocale();

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
