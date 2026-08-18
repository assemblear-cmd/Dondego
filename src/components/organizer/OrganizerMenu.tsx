import Link from 'next/link';

export interface OrganizerMenuItem {
  href: string;
  label: string;
  active: boolean;
}

/**
 * Every console section behind one button.
 *
 * The row of section chips cost a phone its whole first line and still cut the
 * last chip in half, so the sections now live in a single "Organizer menu"
 * dropdown next to the section name. Plain `<details>` on purpose: the links
 * stay in the markup with no JavaScript, and keying the element by the current
 * path remounts it closed after a navigation.
 */
export function OrganizerMenu({
  label,
  items,
  pathname,
}: {
  label: string;
  items: OrganizerMenuItem[];
  pathname: string;
}) {
  return (
    <details key={pathname} className="group relative shrink-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md border border-ink/20 bg-card px-3 py-2 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {label}
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className="transition group-open:rotate-180"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-ink/10 bg-card p-1 shadow-card">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={item.active ? 'page' : undefined}
            className={`block rounded-lg px-3 py-2.5 text-sm font-semibold no-underline transition hover:bg-black/5 dark:hover:bg-white/10 ${
              item.active ? 'bg-black/5 text-ink dark:bg-white/10' : 'text-body'
            }`}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </details>
  );
}
