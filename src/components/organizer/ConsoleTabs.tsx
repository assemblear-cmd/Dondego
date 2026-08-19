import Link from 'next/link';
import { scrollStrip, scrollStripItem } from '@/components/ui';

export interface ConsoleTab {
  href: string;
  label: string;
  active: boolean;
}

/**
 * The app's tab row: labels on one swipeable line with a coral underline under
 * the open one (`PrimaryScrollableTabRow`). The web keeps a route per tab, so
 * these are links rather than buttons, but the chrome is the same and the row
 * never wraps on a phone.
 */
export function ConsoleTabs({ tabs }: { tabs: ConsoleTab[] }) {
  return (
    <nav className="border-b border-ink/10">
      <div className={`${scrollStrip} sm:flex-nowrap`}>
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.active ? 'page' : undefined}
            className={`${scrollStripItem} border-b-2 px-3 pb-3 pt-1 text-sm font-semibold no-underline transition ${
              tab.active ? 'border-coral text-ink' : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
