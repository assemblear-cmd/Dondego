import { renderToStaticMarkup } from 'react-dom/server';
import { fireEvent, render, screen } from '@testing-library/react';

// Logging in is the single door for a logged-out visitor: the header offers
// only "Create event" and "Log in", and signing up lives under the login form.
// Who is signed in no longer reaches the header from the server: it lives in
// the root layout, and a cookie read there would make every page dynamic. The
// header asks the browser through `useSession`, so that is what these tests
// stand in for.
const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }));

vi.mock('@/components/layout/useSession', () => ({ useSession, clearSessionCache: vi.fn() }));
// The drawer's second block is built from the live catalogue; the header test
// is about the doors, not the listings, so it gets a fixed pair of them.
vi.mock('@/lib/data/navSections', () => ({
  getBrowseNav: async () => ({
    vibes: [{ href: '/calendario?vibe=gratis', label: 'Free', count: 7 }],
    categories: [{ href: '/calendario?category=concierto', label: 'Concert', count: 12 }],
  }),
}));
// The header and the auth form both mount client components that reach for the
// router and the query string, neither of which exists outside a real render.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

import { Header } from '@/components/layout/Header';
import { AuthForm, safeRedirect } from '@/components/auth/AuthForm';

// `?redirect=` is attacker-controlled and is assigned to window.location.href
// on a successful login, so anything but a same-origin path is a way to send a
// just-authenticated visitor somewhere else — or to run script as them.
describe('safeRedirect', () => {
  it('keeps a same-origin path', () => {
    expect(safeRedirect('/organizer/events/new')).toBe('/organizer/events/new');
  });

  it('keeps a path with a query string', () => {
    expect(safeRedirect('/events?city=Santiago')).toBe('/events?city=Santiago');
  });

  it('falls back home when the param is absent', () => {
    expect(safeRedirect(null)).toBe('/');
  });

  it('rejects an absolute URL to another origin', () => {
    expect(safeRedirect('https://evil.example/phish')).toBe('/');
  });

  it('rejects a protocol-relative URL', () => {
    expect(safeRedirect('//evil.example/phish')).toBe('/');
  });

  it('rejects a javascript: URI', () => {
    expect(safeRedirect('javascript:alert(1)')).toBe('/');
  });

  // A browser parses each of these as `//evil.example`: it counts a backslash
  // as a slash, and it drops tabs and newlines before parsing begins.
  it('rejects a backslash standing in for the second slash', () => {
    expect(safeRedirect('/\\evil.example/phish')).toBe('/');
  });

  it('rejects a second slash hidden behind a tab or a newline', () => {
    expect(safeRedirect('/\t/evil.example/phish')).toBe('/');
    expect(safeRedirect('/\n/evil.example/phish')).toBe('/');
  });

  it('keeps the fragment of a same-origin path', () => {
    expect(safeRedirect('/organizer/events#drafts')).toBe('/organizer/events#drafts');
  });
});
import { MobileMenu } from '@/components/layout/MobileMenu';
import { getDictionary } from '@/i18n/config';

// The locale mock above pins the render to English, so the assertions read the
// English wording rather than the site default (Spanish).
const authCopy = getDictionary('en').auth;

// The locale is a route param now, so it is handed in rather than mocked.
const header = async () => renderToStaticMarkup(await Header({ locale: 'en' }));

describe('header for a logged-out visitor', () => {
  beforeEach(() => {
    useSession.mockReset();
    useSession.mockReturnValue(null);
  });

  it('offers Create event and Log in, and nothing else to sign up with', async () => {
    const html = await header();

    expect(html).toContain('Create event');
    expect(html).toContain('Log in');
    expect(html).not.toContain('Sign up');
    expect(html).not.toContain('href="/register"');
  });

  it('sends both doors to the pages that own them', async () => {
    const html = await header();

    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/organizer/events/new"');
  });

  it('gives the mobile search the space between the logo and burger', async () => {
    const { container } = render(await Header({ locale: 'en' }));
    const mobileBar = container.querySelector('div[class*="sm:hidden"]');

    expect(mobileBar).not.toBeNull();
    expect(Array.from(mobileBar?.children ?? []).map((node) => node.tagName)).toEqual([
      'A',
      'FORM',
      'DETAILS',
    ]);
    expect(mobileBar?.querySelector('form')).toHaveClass('flex-1');
  });

  it('moves language and calendar controls into the minimalist mobile menu', async () => {
    const html = await header();
    const mobileMenu = html.match(/<nav aria-label="Mobile menu"[^>]*>(.*?)<\/nav>/)?.[1];

    expect(mobileMenu).toBeDefined();
    expect(mobileMenu).toContain('href="/login"');
    // Creating an event and writing to us are errands, not ways into the
    // catalogue, so the drawer no longer carries either.
    expect(mobileMenu).not.toContain('href="/organizer/events/new"');
    expect(mobileMenu).not.toContain('mailto:admin@dondego.cl');
    expect(mobileMenu).toContain('Idioma / Language');
    expect(mobileMenu).toContain('Calendar');
    // Language, calendar and theme are icons only, so none of them spends a
    // row on a caption.
    expect(mobileMenu).toContain('data-header-theme-toggle="true"');
    expect(mobileMenu).not.toContain('>Language<');
  });

  // Two account doors and no more: the coral one logs the visitor in, and the
  // outlined one beside it leads to the events they organize.
  it('offers a logged-out visitor Log in and My events, side by side', async () => {
    const html = renderToStaticMarkup(await Header({ locale: 'en' }));
    const mobileMenu = html.match(/<nav aria-label="Mobile menu"[^>]*>(.*?)<\/nav>/)?.[1] ?? '';

    expect(mobileMenu).toContain('href="/organizer/events"');
    expect(mobileMenu).toContain('href="/login"');
    expect(mobileMenu.indexOf('href="/organizer/events"')).toBeLessThan(
      mobileMenu.indexOf('href="/login"')
    );
    // The second door is an outline, not a second coral slab.
    expect(mobileMenu).toContain('border border-ink/40');
  });

  // The drawer used to be one column in which "Log in" and "Theater" read as
  // the same kind of thing.
  it('splits the drawer into the reader\'s own controls and the catalogue', async () => {
    const html = renderToStaticMarkup(await Header({ locale: 'en' }));
    const mobileMenu = html.match(/<nav aria-label="Mobile menu"[^>]*>(.*?)<\/nav>/)?.[1] ?? '';

    expect(mobileMenu).toContain('Ideas for going out');
    expect(mobileMenu).toContain('Categories');
    expect(mobileMenu).toContain('href="/calendario?vibe=gratis"');
    expect(mobileMenu).toContain('href="/calendario?category=concierto"');
    // The settings strip is a single compact row above the catalogue, so the
    // ideas — what the drawer is mostly for — start straight after it.
    expect(mobileMenu.indexOf('href="/login"')).toBeLessThan(
      mobileMenu.indexOf('Ideas for going out')
    );
    expect(mobileMenu.indexOf('Ideas for going out')).toBeLessThan(
      mobileMenu.indexOf('Categories')
    );
  });
});

describe('mobile menu for a logged-in visitor', () => {
  it('identifies the account and offers Log out instead of Log in', async () => {
    useSession.mockReturnValue({
      id: 'user-1',
      name: 'Jane Smith',
      email: 'jane@example.com',
      role: 'visitor',
    });

    const html = await header();
    const mobileMenu = html.match(/<nav aria-label="Mobile menu"[^>]*>(.*?)<\/nav>/)?.[1];

    expect(mobileMenu).toContain('Jane Smith');
    expect(mobileMenu).toContain('jane@example.com');
    expect(mobileMenu).toContain('action="/api/auth/logout"');
    expect(mobileMenu).toContain('Log out');
    expect(mobileMenu).not.toContain('href="/login"');
    // The single account button now leads to the console instead.
    expect(mobileMenu).toContain('href="/organizer/events"');
    expect(mobileMenu).toContain('My events');
  });
});

describe('header for an administrator', () => {
  beforeEach(() => {
    useSession.mockReturnValue({
      id: 'admin-1',
      name: 'Ada Admin',
      email: 'admin@example.com',
      role: 'admin',
    });
  });

  it('keeps the account links legible in dark mode and removes both calendar controls', async () => {
    const html = await header();

    expect(html).toContain('dark:text-[#F4F2F8]');
    expect(html.match(/data-header-contrast="true"/g)).toHaveLength(3);
    expect(html).toContain('data-header-theme-toggle="true"');
    // The ticket list lives inside the consoles now, so no header carries it.
    expect(html).not.toContain('My tickets');
    expect(html).toContain('Dashboard');
    expect(html).not.toContain('title="Calendar"');
    expect(html).not.toContain('>Calendar<');
  });
});

describe('mobile menu navigation', () => {
  // The admin case above leaves its session on the shared mock, and an admin's
  // drawer carries no catalogue block — which is the half this test clicks.
  beforeEach(() => {
    useSession.mockReturnValue(null);
  });

  it('closes the drawer when a menu link is selected', () => {
    render(
      <MobileMenu
        label="Menu"
        accountCopy={{ login: 'Log in', myEvents: 'My events', dashboard: 'Dashboard' }}
        browseSections={[{ title: 'Ideas', items: [{ label: 'Tonight', href: '/calendario' }] }]}
        logoutLabel="Log out"
        logoutEverywhereLabel="Sign out on all devices"
        locale="en"
        calendarLabel="Calendar"
        themeCopy={getDictionary('en').theme}
      />
    );

    const details = screen.getByLabelText('Menu').closest('details');
    details?.setAttribute('open', '');
    const link = screen.getByRole('link', { name: 'Tonight' });
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);

    expect(details).not.toHaveAttribute('open');
  });
});

describe('login form', () => {
  it('carries the Sign up button below the credential fields', () => {
    const html = renderToStaticMarkup(<AuthForm mode="login" copy={authCopy} />);

    expect(html).toContain('Sign up');
    expect(html).toContain('href="/register"');
    // The button sits after the password field, not above it.
    expect(html.indexOf('id="password"')).toBeLessThan(html.indexOf('Sign up'));
  });

  it('names the credential fields so a password manager can fill and save them', () => {
    const html = renderToStaticMarkup(<AuthForm mode="login" copy={authCopy} />);

    expect(html).toContain('name="email"');
    expect(html).toContain('autoComplete="email"');
    expect(html).toContain('name="password"');
    expect(html).toContain('autoComplete="current-password"');
  });
});
