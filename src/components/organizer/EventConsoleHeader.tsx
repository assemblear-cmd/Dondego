import { getDictionary, type Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';
import { ConsoleTopBar } from './ConsoleTopBar';
import { ConsoleTabs } from './ConsoleTabs';
import { OrganizerSettingsMenu } from './OrganizerSettingsMenu';

export type EventTab = 'overview' | 'tickets' | 'access' | 'finance';

/**
 * The chrome the app puts on one event: back arrow, the event title, the
 * settings gear, and the tab row underneath.
 *
 * Every event page renders it rather than a shared route layout, because a
 * layout above the changed segment is reused as-is on a client navigation —
 * the underline would keep pointing at the tab you came from.
 *
 * A free event has no revenue, no commission and no payouts, so its console
 * never shows the Finance tab: the whole money side only exists for paid
 * events.
 */
export function EventConsoleHeader({
  eventId,
  title,
  isFree,
  active,
  locale,
}: {
  eventId: string;
  title: string;
  isFree: boolean;
  active: EventTab;
  locale: Locale;
}) {
  const t = getOrganizerCopy(locale);
  const base = `/organizer/events/${eventId}`;
  const tabs = [
    { key: 'overview' as const, href: base, label: t.event.tabOverview },
    { key: 'tickets' as const, href: `${base}/tickets`, label: t.event.tabTickets },
    { key: 'access' as const, href: `${base}/access`, label: t.event.tabAccess },
    ...(isFree
      ? []
      : [{ key: 'finance' as const, href: `${base}/finance`, label: t.event.tabFinance }]),
  ];

  return (
    <div className="space-y-3">
      <ConsoleTopBar
        title={title}
        backHref="/organizer/events"
        backLabel={t.event.back}
        actions={
          <OrganizerSettingsMenu
            current={locale}
            labels={{
              settings: t.dashboard.settings,
              language: t.dashboard.settingsLanguage,
              theme: t.dashboard.settingsTheme,
            }}
            themeCopy={getDictionary(locale).theme}
          />
        }
      />
      <ConsoleTabs
        tabs={tabs.map(({ key, href, label }) => ({ href, label, active: key === active }))}
      />
    </div>
  );
}
