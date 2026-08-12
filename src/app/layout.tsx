import './globals.css';
import type { Metadata } from 'next';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { siteUrl } from '@/lib/seo';

export const metadata: Metadata = {
  // Resolves canonical and Open Graph URLs against the deployed origin, which
  // is also what the sitemap uses (NEXT_PUBLIC_SITE_URL / APP_URL).
  metadataBase: new URL(siteUrl()),
  title: {
    default: 'DondeGO — Find your next experience',
    template: '%s · DondeGO',
  },
  description: 'Discover and book tickets to the best events near you.',
  alternates: { canonical: '/' },
};

// Runs before paint so there is no light-mode flash. A saved choice wins;
// otherwise mobile starts dark while desktop continues to respect the OS.
const themeInit = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':matchMedia('(max-width: 767px)').matches||matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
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
