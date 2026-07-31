import Link from 'next/link';
import { Container } from '@/components/ui';

export type EventCategoryStripItem = {
  /** Stable key — the category slug, or `all` for the "no filter" entry. */
  key: string;
  label: string;
  href: string;
  /** Upcoming events in the category; omitted for the "all" entry. */
  count?: number;
};

export interface EventCategoryStripProps {
  items: EventCategoryStripItem[];
  /** Key of the entry to mark as current; nothing is highlighted when unset. */
  activeKey?: string;
  ariaLabel: string;
  /** Match the measure of the page block the strip sits under. */
  containerSize?: 'default' | 'wide';
}

/**
 * The site-wide strip of event categories, styled after dondego.es: a
 * full-bleed rule-to-rule bar of bold uppercase links, hairline separators
 * between them and a flat grey block marking the category you are looking at.
 * No chips, no accent fills — the bar reads as a menu, not as a set of tags.
 *
 * Shared by the homepage and every listing page so the categories always look
 * and behave the same wherever they appear.
 */
export function EventCategoryStrip({
  items,
  activeKey,
  ariaLabel,
  containerSize = 'default',
}: EventCategoryStripProps) {
  if (items.length === 0) return null;

  const activeIndex = items.findIndex((item) => item.key === activeKey);

  return (
    <div className="border-b border-[#E2E0DC] bg-card dark:border-white/10">
      <Container size={containerSize}>
        <nav
          aria-label={ariaLabel}
          // The negative gutter lets the first label sit flush with the page
          // measure while every item still carries its own hover/active box.
          className="-mx-4 flex items-stretch overflow-x-auto [scrollbar-width:none] sm:-mx-6 [&::-webkit-scrollbar]:hidden"
        >
          {items.map((item, index) => {
            const active = index === activeIndex;
            // A separator would collide with the grey active block, so the
            // active item and the one right after it start clean.
            const separated = index > 0 && !active && index !== activeIndex + 1;

            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={[
                  'relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-4 py-3.5',
                  'text-[0.8125rem] font-extrabold uppercase leading-none tracking-[0.07em] no-underline transition-colors',
                  active
                    ? 'bg-[#EDEBE7] text-[#1A1A1A] dark:bg-white/10 dark:text-white'
                    : 'text-[#1A1A1A] hover:bg-[#F3F2EF] hover:text-coral dark:text-white/85 dark:hover:bg-white/5 dark:hover:text-white',
                  separated
                    ? 'before:absolute before:left-0 before:top-1/2 before:h-3.5 before:w-px before:-translate-y-1/2 before:bg-[#D5D2CC] before:content-[""] dark:before:bg-white/20'
                    : '',
                ].join(' ')}
              >
                {item.label}
                {item.count !== undefined && (
                  <span className="text-[0.6875rem] font-bold tabular-nums text-[#9A9791] dark:text-white/45">
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </Container>
    </div>
  );
}
