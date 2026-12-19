import { ApiError } from '@/lib/api-error';

const { requireAdmin, permanentlyDeleteEvent } = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  permanentlyDeleteEvent: vi.fn(),
}));

vi.mock('@/lib/authz', () => ({ requireAdmin }));
vi.mock('@/lib/admin/event-deletion', () => ({ permanentlyDeleteEvent }));

import { DELETE } from '@/app/api/admin/events/[id]/route';
import type { NextRequest } from 'next/server';

describe('admin event DELETE route', () => {
  beforeEach(() => {
    requireAdmin.mockReset();
    permanentlyDeleteEvent.mockReset();
    requireAdmin.mockResolvedValue({ id: 'admin_1', role: 'admin' });
    permanentlyDeleteEvent.mockResolvedValue(undefined);
  });

  it('requires an admin and permanently deletes the requested event', async () => {
    const response = await DELETE({} as NextRequest, { params: Promise.resolve({ id: 'evt_1' }) });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(requireAdmin).toHaveBeenCalledOnce();
    expect(permanentlyDeleteEvent).toHaveBeenCalledWith('evt_1');
  });

  it('does not delete when the caller is not an admin', async () => {
    requireAdmin.mockRejectedValueOnce(new ApiError(403, 'Admin access required.'));

    const response = await DELETE({} as NextRequest, { params: Promise.resolve({ id: 'evt_1' }) });

    expect(response.status).toBe(403);
    expect(permanentlyDeleteEvent).not.toHaveBeenCalled();
  });
});
