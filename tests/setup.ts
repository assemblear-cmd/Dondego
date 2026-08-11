import '@testing-library/jest-dom';

// Server Components are rendered directly in these tests, outside a Next
// request scope, so `cookies()` throws. Pages read the locale cookie through
// it; with no cookie set, `getLocale()` falls back to the default language,
// which is what a first-time visitor gets too.
vi.mock('next/headers', () => ({
  cookies: () => ({ get: () => undefined, getAll: () => [], has: () => false }),
  headers: () => new Map(),
}));
