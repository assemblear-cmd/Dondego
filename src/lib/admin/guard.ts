import { notFound, redirect } from 'next/navigation';
import { getCurrentUser, type SessionUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';

/**
 * The access check every admin page runs for itself.
 *
 * The admin layout runs the same check, and for a reader clicking through the
 * console that would be enough. It is not enough as a lock: a layout is
 * rendered once and kept, so Next does not run it again for every request that
 * reaches a page beneath it, and a page that trusted it would hand ledger rows
 * and buyer emails to a request that never passed the door. Each page
 * therefore asks here before it reads anything.
 *
 * A signed-out visitor is sent to log in. A signed-in one who is not an admin
 * gets the same 404 as any address that does not exist.
 */
export async function requireAdminPage(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login?redirect=/admin');
  if (!isAdmin(user)) notFound();
  return user;
}
