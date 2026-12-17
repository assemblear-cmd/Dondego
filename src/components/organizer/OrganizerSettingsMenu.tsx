'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  locales,
  localeNames,
  LOCALE_COOKIE,
  stripLocalePrefix,
  type Dictionary,
  type Locale,
} from '@/i18n/config';

function GearIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.09A1.7 1.7 0 0 0 9 19.36a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.63 15 1.7 1.7 0 0 0 3.08 14H3v-4h.09A1.7 1.7 0 0 0 4.64 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.63h.01A1.7 1.7 0 0 0 10 3.08V3h4v.09A1.7 1.7 0 0 0 15 4.64a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.37 9v.01A1.7 1.7 0 0 0 20.92 10H21v4h-.09A1.7 1.7 0 0 0 19.4 15Z" />
    </svg>
  );
}

export function OrganizerSettingsMenu({
  current,
  labels,
  themeCopy,
}: {
  current: Locale;
  labels: { settings: string; language: string; theme: string };
  themeCopy: Dictionary['theme'];
}) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'));
    function close(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  function chooseLanguage(locale: Locale) {
    document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
    setOpen(false);
    // Same rule as the header's menu: a language in the address outranks the
    // cookie, so from /en/… the switch has to leave for the bare address.
    const { pathname, search } = window.location;
    const bare = stripLocalePrefix(pathname);
    if (bare !== pathname) router.replace(`${bare}${search}`);
    else router.refresh();
  }

  function chooseTheme(dark: boolean) {
    setIsDark(dark);
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light');
    } catch {
      // Theme still applies for this session when storage is unavailable.
    }
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={labels.settings}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex size-10 items-center justify-center rounded border border-black/15 text-ink hover:border-coral hover:text-coral dark:border-white/20"
      >
        <GearIcon />
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-64 rounded-xl border border-ink/10 bg-card p-3 text-ink shadow-card">
          <p className="px-2 pb-2 text-xs font-bold uppercase tracking-wide text-muted">
            {labels.language}
          </p>
          <div className="grid grid-cols-2 gap-1">
            {locales.map((locale) => (
              <button
                key={locale}
                type="button"
                onClick={() => chooseLanguage(locale)}
                aria-pressed={locale === current}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                  locale === current ? 'bg-coral text-white' : 'bg-surface text-body'
                }`}
              >
                {localeNames[locale]}
              </button>
            ))}
          </div>
          <p className="px-2 pb-2 pt-4 text-xs font-bold uppercase tracking-wide text-muted">
            {labels.theme}
          </p>
          <div className="grid grid-cols-2 gap-1">
            {[false, true].map((dark) => (
              <button
                key={String(dark)}
                type="button"
                onClick={() => chooseTheme(dark)}
                aria-pressed={dark === isDark}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                  dark === isDark ? 'bg-coral text-white' : 'bg-surface text-body'
                }`}
              >
                {dark ? themeCopy.dark : themeCopy.light}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
