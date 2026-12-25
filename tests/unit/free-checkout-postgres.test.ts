// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/auth';

// The free-ticket rules through the real checkout route and a real Postgres,
// parallel orders included. It needs a throwaway local database with the
// migrations applied:
//
//   LOCAL_TEST_DATABASE_URL=postgresql://…@localhost:5433/<empty db> \
//     npx vitest run tests/unit/free-checkout-postgres.test.ts
//
// Without that variable the suite is skipped, and it refuses any host but this
// machine, so it never writes to a shared database.

const url = vi.hoisted(() => {
  const candidate = process.env.LOCAL_TEST_DATABASE_URL;
  if (!candidate) return null;
  const host = new URL(candidate).hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return null;
  // Before anything loads the Prisma client.
  process.env.DATABASE_URL = candidate;
  process.env.RATE_LIMIT_DISABLED = '1';
  return candidate;
});

const session = vi.hoisted(() => ({ user: null as SessionUser | null }));

vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  getCurrentUser: vi.fn(async () => session.user),
}));
vi.mock('@/lib/email/ticket-delivery', () => ({
  sendTicketEmailsForOrder: vi.fn(async () => 0),
}));
vi.mock('@/lib/payments/stripe', () => ({
  getAppUrl: () => 'https://dondego.test',
  createStripeCheckoutSession: vi.fn(async () => ({ id: `cs_${randomUUID()}`, url: 'https://stripe.test/pay' })),
}));

import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { POST as checkout } from '@/app/api/checkout/route';

type Fixture = {
  eventId: string;
  kidsFree: string;
  adultPaid: string;
  lastSeats: string;
};

let fixture: Fixture;

async function makeUser(verified: boolean): Promise<SessionUser> {
  const tag = randomUUID().slice(0, 8);
  const user = await prisma.user.create({
    data: {
      email: `buyer-${tag}@example.test`,
      name: `Buyer ${tag}`,
      passwordHash: 'not-a-real-hash',
      emailVerifiedAt: verified ? new Date() : null,
    },
  });
  return { id: user.id, email: user.email, name: user.name, role: 'visitor' };
}

function order(
  buyer: { name: string; email: string },
  items: { ticketTypeId: string; quantity: number; attendeeNames?: string[] }[]
) {
  return new NextRequest('http://localhost/api/checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ eventId: fixture.eventId, buyerName: buyer.name, buyerEmail: buyer.email, items }),
  });
}

async function liveTickets(where: { ownerUserId?: string; attendeeEmail?: string; ticketTypeId?: string }) {
  return prisma.ticket.count({ where: { ...where, status: { in: ['ISSUED', 'CHECKED_IN'] } } });
}

describe.skipIf(!url)('free tickets through the checkout', () => {
  beforeAll(async () => {
    const tag = randomUUID().slice(0, 8);
    const organizer = await prisma.user.create({
      data: { email: `org-${tag}@example.test`, name: 'Organizer', passwordHash: 'x', role: 'organizer' },
    });
    const startsAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const event = await prisma.event.create({
      data: {
        title: `Family day ${tag}`,
        description: 'Test event',
        category: 'family',
        venue: 'Parque',
        city: 'Santiago',
        address: 'Av. Test 123',
        startsAt,
        endsAt: new Date(startsAt.getTime() + 3 * 3600 * 1000),
        coverImage: '',
        organizerId: organizer.id,
        status: 'PUBLISHED',
        isPublished: true,
        ticketTypes: {
          create: [
            { name: 'Kids', priceCents: 0, quantity: 500 },
            { name: 'Adult', priceCents: 5000, quantity: 500 },
            { name: 'Last seats', priceCents: 0, quantity: 3 },
          ],
        },
      },
      include: { ticketTypes: true },
    });
    const byName = (name: string) => event.ticketTypes.find((tt) => tt.name === name)!.id;
    fixture = {
      eventId: event.id,
      kidsFree: byName('Kids'),
      adultPaid: byName('Adult'),
      lastSeats: byName('Last seats'),
    };
  });

  beforeEach(() => {
    session.user = null;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('turns a guest away from a free-only order, even for one seat', async () => {
    const email = `guest-${randomUUID()}@example.test`;
    const res = await checkout(order({ name: 'Ana Díaz', email }, [{ ticketTypeId: fixture.kidsFree, quantity: 1 }]));

    expect(res.status).toBe(401);
    expect(await liveTickets({ attendeeEmail: email })).toBe(0);
  });

  it('asks an account with an unconfirmed email to confirm it', async () => {
    session.user = await makeUser(false);
    const res = await checkout(order(session.user, [{ ticketTypeId: fixture.kidsFree, quantity: 1 }]));

    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/confirm your email/i);
    expect(await liveTickets({ ownerUserId: session.user.id })).toBe(0);
  });

  it('issues named seats to an account with a confirmed email', async () => {
    session.user = await makeUser(true);
    const res = await checkout(
      order(session.user, [{ ticketTypeId: fixture.kidsFree, quantity: 2, attendeeNames: ['Ana Díaz', 'Bruno Soto'] }])
    );

    expect(res.status).toBe(201);
    expect((await res.json()).free).toBe(true);
  });

  it('one account sending four orders at once still gets at most three seats', async () => {
    const buyer = await makeUser(true);
    session.user = buyer;
    const responses = await Promise.all(
      [0, 1, 2, 3].map((i) =>
        checkout(
          order(buyer, [
            { ticketTypeId: fixture.kidsFree, quantity: 2, attendeeNames: [`Kid A${i}`, `Kid B${i}`] },
          ])
        )
      )
    );
    const statuses = responses.map((r) => r.status).sort();

    // The first order takes two seats; each of the others would go past three.
    expect(statuses).toEqual([201, 409, 409, 409]);
    expect(await liveTickets({ ticketTypeId: fixture.kidsFree, attendeeEmail: buyer.email })).toBe(2);
  });

  it('many accounts racing for the last seats never get more than exist', async () => {
    const buyers = await Promise.all(Array.from({ length: 6 }, () => makeUser(true)));
    // Each request runs under its own account, in the order they are sent.
    for (const buyer of buyers) vi.mocked(getCurrentUser).mockResolvedValueOnce(buyer);
    const responses = await Promise.all(
      buyers.map((buyer) => checkout(order(buyer, [{ ticketTypeId: fixture.lastSeats, quantity: 1 }])))
    );

    expect(responses.filter((r) => r.status === 201)).toHaveLength(3);
    expect(await liveTickets({ ticketTypeId: fixture.lastSeats })).toBe(3);
    const lastSeats = await prisma.ticketType.findUniqueOrThrow({ where: { id: fixture.lastSeats } });
    expect(lastSeats.sold).toBe(3);
  });

  it('a guest can still buy an adult ticket and bring kids for free', async () => {
    const res = await checkout(
      order({ name: 'Carla Rojas', email: `family-${randomUUID()}@example.test` }, [
        { ticketTypeId: fixture.adultPaid, quantity: 1 },
        { ticketTypeId: fixture.kidsFree, quantity: 3 },
      ])
    );

    expect(res.status).toBe(201);
    expect((await res.json()).url).toBe('https://stripe.test/pay');
  });

  it('one paid ticket cannot carry more free seats than the per-order cap', async () => {
    const res = await checkout(
      order({ name: 'Carla Rojas', email: `bulk-${randomUUID()}@example.test` }, [
        { ticketTypeId: fixture.adultPaid, quantity: 1 },
        { ticketTypeId: fixture.kidsFree, quantity: 5 },
      ])
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/"Kids" is limited to 4 per order/);
  });
});
