'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  locales,
  localeNames,
  LOCALE_COOKIE,
  stripLocalePrefix,
  type Locale,
} from '@/i18n/config';

const localeFlags: Record<Locale, string> = {
  es: '🇨🇱',
  en: '🇺🇸',
};

// Language picker shown in the header. Writes the chosen locale to a cookie and
// refreshes so the Server Components re-render with the new dictionary. Driven
// by the `locales` list, so adding a language needs no change here.
export function LanguageMenu({
  current,
  label,
  buttonClassName = 'flex items-center gap-1 text-sm font-medium text-[#39364F] no-underline transition hover:text-coral dark:text-[#F4F2F8]',
  align = 'end',
}: {
  current: Locale;
  label?: string;
  buttonClassName?: string;
  /** Which edge the list hangs from. In the drawer the button is the leftmost
      control, so a right-aligned list would fall off the screen. */
  align?: 'start' | 'end';
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  function choose(loc: Locale) {
    document.cookie = `${LOCALE_COOKIE}=${loc}; path=/; max-age=31536000; samesite=lax`;
    setOpen(false);
    // An address that names its language (/en/hoy) keeps that language whatever
    // the cookie says, so a refresh there would change nothing. Leave for the
    // same page without the prefix, where the cookie just written decides.
    const { pathname, search } = window.location;
    const bare = stripLocalePrefix(pathname);
    if (bare !== pathname) router.replace(`${bare}${search}`);
    else router.refresh();
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Idioma / Language"
        className={buttonClassName}
      >
        <span aria-hidden className="text-lg leading-none">{localeFlags[current]}</span>
        <span className={label ? undefined : 'sr-only'}>{label ?? localeNames[current]}</span>
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label="Idioma / Language"
          className={`absolute z-50 mt-2 min-w-[8rem] rounded-lg border border-ink/10 bg-card py-1 shadow-card ${
            align === 'start' ? 'left-0' : 'right-0'
          }`}
        >
          {locales.map((loc) => (
            <li key={loc}>
              <button
                type="button"
                role="option"
                aria-selected={loc === current}
                onClick={() => choose(loc)}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface ${
                  loc === current ? 'font-semibold text-coral' : 'text-body'
                }`}
              >
                <span aria-hidden className="text-lg leading-none">{localeFlags[loc]}</span>
                <span>{localeNames[loc]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
