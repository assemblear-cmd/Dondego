import type { NextRequest } from 'next/server';

// Inviting door staff by email. The grant may only be bound to an account that
// has proven it controls that email: registration asks for no proof, so
// binding to whichever account carries the address would give the scanner to
// anyone who registered a staff member's email before they did.
const { requireOrganizer, requireEventOwnership, userFindUnique, grantUpsert } = vi.hoisted(() => ({
  requireOrganizer: vi.fn(),
  requireEventOwnership: vi.fn(),
  userFindUnique: vi.fn(),
  grantUpsert: vi.fn(),
}));

vi.mock('@/lib/authz', () => ({ requireOrganizer, requireEventOwnership }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: userFindUnique },
    eventScannerAccess: { upsert: grantUpsert },
  },
}));

import { POST } from '@/app/api/organizer/events/[id]/access/route';

const invite = (email: string) =>
  POST({ json: async () => ({ email }) } as unknown as NextRequest, {
    params: Promise.resolve({ id: 'evt_1' }),
  });

describe('scanner access grant', () => {
  beforeEach(() => {
    requireOrganizer.mockReset().mockResolvedValue({ id: 'org_1', role: 'organizer' });
    requireEventOwnership.mockReset().mockResolvedValue({ id: 'evt_1', organizerId: 'org_1' });
    userFindUnique.mockReset();
    grantUpsert
      .mockReset()
      .mockImplementation(async ({ create }) => ({ id: 'grant_1', status: create.status }));
  });

  it('binds the grant to an account that has confirmed the address', async () => {
    userFindUnique.mockResolvedValue({ id: 'usr_staff', emailVerifiedAt: new Date() });

    const response = await invite('Staff@Example.com');

    expect(response.status).toBe(201);
    const { create, update } = grantUpsert.mock.calls[0][0];
    expect(create).toMatchObject({ email: 'staff@example.com', userId: 'usr_staff', status: 'ACTIVE' });
    expect(update).toMatchObject({ userId: 'usr_staff', status: 'ACTIVE' });
  });

  it('leaves the grant an invitation when the account never confirmed it', async () => {
    userFindUnique.mockResolvedValue({ id: 'usr_squatter', emailVerifiedAt: null });

    const response = await invite('staff@example.com');

    expect(response.status).toBe(201);
    const { create, update } = grantUpsert.mock.calls[0][0];
    expect(create).toMatchObject({ userId: null, status: 'INVITED' });
    expect(update).toMatchObject({ userId: null, status: 'INVITED' });
  });

  it('leaves the grant an invitation when nobody has registered the address', async () => {
    userFindUnique.mockResolvedValue(null);

    await invite('staff@example.com');

    expect(grantUpsert.mock.calls[0][0].create).toMatchObject({ userId: null, status: 'INVITED' });
  });
});
