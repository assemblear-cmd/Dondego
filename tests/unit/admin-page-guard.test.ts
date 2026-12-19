import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Who may open an admin page. The admin layout asks the same question, but a
// layout is rendered once and kept, so it is not run again for every request
// that reaches a page beneath it — each page has to ask for itself, and the
// second half of this file makes sure none of them forgets.
const { getCurrentUser, redirect, notFound } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  // The real ones stop the render by throwing; these do the same, so a test
  // can tell which exit was taken.
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('not-found');
  }),
}));

vi.mock('@/lib/auth', () => ({ getCurrentUser }));
vi.mock('next/navigation', () => ({ redirect, notFound }));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { requireAdminPage } from '@/lib/admin/guard';

describe('requireAdminPage', () => {
  beforeEach(() => {
    getCurrentUser.mockReset();
    redirect.mockClear();
    notFound.mockClear();
  });

  it('lets an admin through and says who they are', async () => {
    const admin = { id: 'usr_1', email: 'admin@dondego.test', name: 'Admin', role: 'admin' };
    getCurrentUser.mockResolvedValue(admin);

    await expect(requireAdminPage()).resolves.toEqual(admin);
    expect(redirect).not.toHaveBeenCalled();
    expect(notFound).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to log in', async () => {
    getCurrentUser.mockResolvedValue(null);

    await expect(requireAdminPage()).rejects.toThrow('redirect:/login?redirect=/admin');
    expect(notFound).not.toHaveBeenCalled();
  });

  it.each(['visitor', 'organizer'])('answers a signed-in %s with the 404', async (role) => {
    getCurrentUser.mockResolvedValue({ id: 'usr_2', email: 'a@dondego.test', name: 'A', role });

    await expect(requireAdminPage()).rejects.toThrow('not-found');
    expect(redirect).not.toHaveBeenCalled();
  });
});

const ADMIN_DIR = path.join(process.cwd(), 'src/app/[locale]/admin');

function pagesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return pagesUnder(full);
    return entry.name === 'page.tsx' ? [full] : [];
  });
}

/** The first statement in the body of the page's default export. */
function firstStatement(source: string): string {
  const match = /export default async function \w+\([^]*?\)\s*\{\s*\n\s*([^\n]*)/.exec(source);
  return match?.[1]?.trim() ?? '';
}

describe('admin pages', () => {
  const pages = pagesUnder(ADMIN_DIR).map((file) => [path.relative(ADMIN_DIR, file), file]);

  it('are all found by this test', () => {
    // A rename of the directory would otherwise turn the checks below into
    // nothing at all, and nothing at all passes.
    expect(pages.length).toBeGreaterThanOrEqual(13);
  });

  it.each(pages)('%s asks for an admin before it does anything else', (_name, file) => {
    expect(firstStatement(readFileSync(file, 'utf8'))).toMatch(
      /^(?:const \w+ = )?await requireAdminPage\(\);$/
    );
  });
});
