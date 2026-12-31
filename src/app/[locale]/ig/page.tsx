import Link from 'next/link';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { dayLine } from '@/components/shows/ShowTileGrid';
import { Tile } from '@/components/shows/Tile';
import { getDictionary, type Locale } from '@/i18n/config';
import { getInstagramPosts, type PostedEvent } from '@/lib/data/instagramPosts';

// /ig — where the link in the Instagram profile leads.
//
// Instagram allows no link under a post, so a reader who wants the event goes
// to the profile and taps the one link there is. This page has to answer them
// at a glance: the posters they have just seen, in the order the account has
// them, each opening that event at its seller. What is over drops below the rest.

// Never kept: see src/lib/data/instagramPosts.ts.
export const dynamic = 'force-dynamic';

type InstagramPageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata(props: InstagramPageProps): Promise<Metadata> {
  const { locale } = await props.params;
  return {
    title: getDictionary(locale).instagram.title,
    // A way in for people coming from the account; the events are what is
    // worth finding in a search, and each has its own page.
    robots: { index: false, follow: true },
  };
}

function PosterGrid({ posts, locale, now }: { posts: PostedEvent[]; locale: Locale; now: Date }) {
  return (
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4">
      {posts.map((post) => (
        <Tile
          key={post.id}
          href={post.href}
          external={!post.href.startsWith('/')}
          title={post.title}
          imageUrl={post.imageUrl}
          seed={post.id}
          day={dayLine(post, locale, now)}
          className={post.over ? 'aspect-[4/5] grayscale' : 'aspect-[4/5]'}
        />
      ))}
    </div>
  );
}

export default async function InstagramPage(props: InstagramPageProps) {
  const { locale } = await props.params;
  const t = getDictionary(locale).instagram;
  const now = new Date();
  const posts = await getInstagramPosts(now);
  const ahead = posts.filter((post) => !post.over);
  const over = posts.filter((post) => post.over);

  return (
    <main className="min-h-screen bg-surface">
      <div className="bg-card py-7">
        <Container size="wide">
          <h1 className="font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
            {t.title}
          </h1>
          <p className="mt-2 text-sm text-muted">{ahead.length > 0 ? t.subtitle : t.empty}</p>
        </Container>
      </div>

      <Container size="wide" className="flex flex-col gap-8 py-6">
        {ahead.length > 0 && <PosterGrid posts={ahead} locale={locale} now={now} />}
        <Link href="/calendario" className="font-semibold text-coral no-underline hover:underline">
          {t.allEvents} →
        </Link>
        {over.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-bold text-ink">{t.over}</h2>
            <PosterGrid posts={over} locale={locale} now={now} />
          </section>
        )}
      </Container>
    </main>
  );
}
