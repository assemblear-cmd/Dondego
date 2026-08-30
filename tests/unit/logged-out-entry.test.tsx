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
});
import { MobileMenu } from '@/components/layout/MobileMenu';
import { getDictionary } from '@/i18n/config';

// The locale mock above pins the render to English, so the assertions read the
// English wording rather than the site default (Spanish).
const authCopy = getDictionary('en').auth;

// The locale is a route param now, so it is handed in rather than mocked.
const header = () => renderToStaticMarkup(Header({ locale: 'en' }));

describe('header for a logged-out visitor', () => {
  beforeEach(() => {
    useSession.mockReset();
    useSession.mockReturnValue(null);
  });

  it('offers Create event and Log in, and nothing else to sign up with', () => {
    const html = header();

    expect(html).toContain('Create event');
    expect(html).toContain('Log in');
    expect(html).not.toContain('Sign up');
    expect(html).not.toContain('href="/register"');
  });

  it('sends both doors to the pages that own them', () => {
    const html = header();

    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/organizer/events/new"');
  });

  it('gives the mobile search the space between the logo and burger', () => {
    const { container } = render(Header({ locale: 'en' }));
    const mobileBar = container.querySelector('div[class*="sm:hidden"]');

    expect(mobileBar).not.toBeNull();
    expect(Array.from(mobileBar?.children ?? []).map((node) => node.tagName)).toEqual([
      'A',
      'FORM',
      'DETAILS',
    ]);
    expect(mobileBar?.querySelector('form')).toHaveClass('flex-1');
  });

  it('moves language and calendar controls into the minimalist mobile menu', () => {
    const html = header();
    const mobileMenu = html.match(/<nav aria-label="Mobile menu"[^>]*>(.*?)<\/nav>/)?.[1];

    expect(mobileMenu).toBeDefined();
    expect(mobileMenu?.match(/<a /g)).toHaveLength(4);
    expect(mobileMenu).toContain('href="/login"');
    expect(mobileMenu).toContain('href="/organizer/events"');
    expect(mobileMenu).toContain('href="/organizer/events/new"');
    expect(mobileMenu).toContain('href="mailto:admin@dondego.cl"');
    expect(mobileMenu).toContain('Idioma / Language');
    expect(mobileMenu).toContain('Calendar');
  });
});

describe('mobile menu for a logged-in visitor', () => {
  it('identifies the account and offers Log out instead of Log in', () => {
    useSession.mockReturnValue({
      id: 'user-1',
      name: 'Jane Smith',
      email: 'jane@example.com',
      role: 'visitor',
    });

    const html = header();
    const mobileMenu = html.match(/<nav aria-label="Mobile menu"[^>]*>(.*?)<\/nav>/)?.[1];

    expect(mobileMenu).toContain('Jane Smith');
    expect(mobileMenu).toContain('jane@example.com');
    expect(mobileMenu).toContain('action="/api/auth/logout"');
    expect(mobileMenu).toContain('Log out');
    expect(mobileMenu).not.toContain('href="/login"');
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

  it('keeps the account links legible in dark mode and removes both calendar controls', () => {
    const html = header();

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
  it('closes the drawer when a menu link is selected', () => {
    render(
      <MobileMenu
        label="Menu"
        items={[{ label: 'Calendar', href: '/calendario' }]}
        logoutLabel="Log out"
        locale="en"
        calendarLabel="Calendar"
        languageLabel="Language"
        loginLabel="Log in"
      />
    );

    const details = screen.getByLabelText('Menu').closest('details');
    details?.setAttribute('open', '');
    const link = screen.getByRole('link', { name: 'Calendar' });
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
