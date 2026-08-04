import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { Tile } from '@/components/shows/Tile';
import { CATEGORY_GLYPHS } from '@/components/shows/ShowTileGrid';
import { TILE_GRID_CLASS, planTiles } from '@/components/shows/tileLayout';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';
import { getCurrentUser } from '@/lib/auth';
import { isEventCategory } from '@/lib/data/shows';
import { formatDate, formatTime } from '@/lib/format';
import { getSavedItems, type SavedLikeItem } from '@/lib/likes';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(getLocale()).saved.metaTitle };
}

function whenLabel(item: SavedLikeItem, locale: string, tbaLabel: string): string {
  if (!item.startsAt) return tbaLabel;
  const iso = item.startsAt.toISOString();
  return `${formatDate(iso, locale)} · ${formatTime(iso, locale)}`;
}

/**
 * Saved is the same poster mosaic the rest of the site is built from, filtered
 * down to what this reader hearted — so the page they land on looks like the
 * page they saved from, and every heart on it is already filled: one click
 * un-saves. Newest save leads, which is also the mosaic's hero slot.
 */
export default async function SavedPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?redirect=/account/saved');

  const locale = getLocale();
  const t = getDictionary(locale).saved;
  const items = await getSavedItems(user.id);
  const placements = planTiles(items.length);

  return (
    <main className="min-h-screen bg-surface dark:bg-canvas">
      <div className="bg-white py-7 text-[#1E0A3C] dark:bg-card dark:text-white">
        <Container size="wide">
          <p className="text-sm font-bold uppercase tracking-wide text-coral">{t.eyebrow}</p>
          <h1 className="mt-2 font-serif text-3xl font-bold leading-tight sm:text-4xl">{t.title}</h1>
          <p className="mt-2 text-sm text-[#6F7287] dark:text-white/70">
            {items.length} {items.length === 1 ? t.itemSingular : t.itemsCount}
          </p>
        </Container>
      </div>

      <Container size="wide" className="py-6">
        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#1E0A3C]/15 bg-white/70 px-4 py-12 text-center dark:border-white/15 dark:bg-card">
            <p className="text-lg font-semibold text-[#1E0A3C] dark:text-white">{t.emptyTitle}</p>
            <p className="mt-2 text-sm text-[#6F7287] dark:text-white/70">{t.emptyText}</p>
            <Link
              href="/calendario"
              className="mt-4 inline-block text-sm font-semibold text-coral no-underline hover:underline"
            >
              {t.emptyCta} →
            </Link>
          </div>
        ) : (
          <div className={TILE_GRID_CLASS}>
            {items.map((item, index) => (
              <Tile
                key={item.key}
                href={item.href}
                external={item.kind === 'scraped'}
                className={placements[index].className}
                prominent={placements[index].prominent}
                title={item.title}
                meta={item.startsAt ? formatTime(item.startsAt.toISOString(), locale) : t.tba}
                tooltip={[whenLabel(item, locale, t.tba), item.venueName].filter(Boolean).join(' · ')}
                imageUrl={item.imageUrl}
                blackPoster={item.kind === 'native'}
                seed={item.key}
                glyph={CATEGORY_GLYPHS[item.categories.find(isEventCategory) ?? 'otros']}
                like={{ targetKey: item.key, liked: true, signedIn: true, locale }}
              />
            ))}
          </div>
        )}
      </Container>
    </main>
  );
}
