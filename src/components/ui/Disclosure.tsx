import clsx from 'clsx';
import type { ReactNode } from 'react';

export interface DisclosureProps {
  title: string;
  /** Right-hand hint: what happens if the block is left alone. */
  summary?: string;
  /** Opens the block on first render (used when it already holds content). */
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * A collapsed section of an otherwise long form. Built on <details> so it works
 * without JavaScript and stays keyboard- and screen-reader-navigable for free.
 */
export function Disclosure({ title, summary, defaultOpen = false, children, className }: DisclosureProps) {
  return (
    <details
      open={defaultOpen}
      className={clsx(
        'group rounded border border-black/10 bg-card transition dark:border-white/15',
        'open:border-coral/40',
        className
      )}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span
          aria-hidden
          className="text-sm font-bold text-muted transition-transform group-open:rotate-90"
        >
          ▸
        </span>
        <span className="font-semibold text-ink">{title}</span>
        {summary && <span className="ml-auto truncate text-sm text-muted">{summary}</span>}
      </summary>
      <div className="space-y-4 border-t border-black/5 px-4 py-4 dark:border-white/10">{children}</div>
    </details>
  );
}
