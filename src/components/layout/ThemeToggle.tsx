'use client';

import { useEffect, useState } from 'react';

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
    </svg>
  );
}

// Light/dark toggle shown next to the language menu. The `dark` class is set
// pre-paint by the inline script in layout.tsx (no FOUC); this button just flips
// it on <html> and persists the choice to localStorage. Until mounted it renders
// a stable icon so SSR and the first client render agree (suppressHydrationWarning
// covers the icon swap after mount).
export function ThemeToggle({
  labels,
}: {
  // Passed down from the Header, which knows the active language — this button
  // is a client component and cannot read the locale cookie itself.
  labels: { toLight: string; toDark: string; light: string; dark: string };
}) {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setIsDark(document.documentElement.classList.contains('dark'));
  }, []);

  function toggle() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {
      /* localStorage unavailable (private mode) — theme just won't persist */
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? labels.toLight : labels.toDark}
      aria-pressed={isDark}
      title={isDark ? labels.light : labels.dark}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#39364F] transition hover:text-coral"
    >
      <span suppressHydrationWarning>{mounted && isDark ? <SunIcon /> : <MoonIcon />}</span>
    </button>
  );
}
