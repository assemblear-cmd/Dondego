// @vitest-environment node
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/prisma';
import { sendEmail } from '@/lib/email/transport';
import { sendTicketEmailTo } from '@/lib/email/ticket-delivery';
import { clearRateLimitStore } from '@/lib/rate-limit';
import { sendVerificationEmail } from '@/lib/email/verification-email';
import { POST as webLogin } from '@/app/api/auth/login/route';
import { POST as appLogin } from '@/app/api/v1/auth/login/route';
import { POST as emailTicket } from '@/app/api/organizer/events/[id]/tickets/[ticketId]/email/route';
import { POST as checkout } from '@/app/api/checkout/route';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findFirst: vi.fn() },
    ticket: { findFirst: vi.fn() },
    event: { findUnique: vi.fn() },
  },
}));
vi.mock('@/lib/email/transport', () => ({
  emailConfigured: () => true,
  sendEmail: vi.fn(async () => true),
}));
vi.mock('@/lib/email/ticket-delivery', () => ({
  sendTicketEmailTo: vi.fn(async () => true),
  sendTicketEmailsForOrder: vi.fn(async () => 0),
}));
vi.mock('@/lib/payments/stripe', () => ({
  getAppUrl: () => 'https://dondego.test',
  createStripeCheckoutSession: vi.fn(),
}));
vi.mock('@/lib/authz', () => ({
  requireOrganizer: vi.fn(async () => ({ id: 'org_1', email: 'org@example.com', name: 'Org', role: 'organizer' })),
  requireEventOwnership: vi.fn(async () => ({})),
}));

beforeEach(() => {
  clearRateLimitStore();
  vi.clearAllMocks();
});

function post(url: string, body: unknown, ip = '203.0.113.7') {
  return new NextRequest(url, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
  });
}

// ---------------------------------------------------------------------------
// Sign-in timing
// ---------------------------------------------------------------------------
describe('sign-in with an email that has no account', () => {
  it.each([
    ['web', webLogin, 'http://localhost/api/auth/login'],
    ['app', appLogin, 'http://localhost/api/v1/auth/login'],
  ])('%s login still runs a full password comparison', async (_name, login, url) => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(null);
    const compare = vi.spyOn(bcrypt, 'compare');

    const res = await login(post(url, { email: 'nobody@example.com', password: 'guess-123' }));

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Invalid email or password.' });
    // The same bcrypt work as a wrong password for a real account.
    expect(compare).toHaveBeenCalledTimes(1);
    compare.mockRestore();
  });

  it('a wrong password for a real account is checked once against its hash', async () => {
    const passwordHash = await bcrypt.hash('the-real-one', 4);
    vi.mocked(prisma.user.findFirst).mockResolvedValue({ id: 'u1', passwordHash } as never);
    const compare = vi.spyOn(bcrypt, 'compare');

    const res = await webLogin(post('http://localhost/api/auth/login', { email: 'a@example.com', password: 'nope' }));

    expect(res.status).toBe(401);
    expect(compare).toHaveBeenCalledTimes(1);
    expect(compare).toHaveBeenCalledWith('nope', passwordHash);
    compare.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// Per-recipient budgets
// ---------------------------------------------------------------------------
describe('mail to one inbox is capped whoever asks for it', () => {
  it('address confirmations: at most 5 an hour to one address', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const results = [];
    for (let i = 0; i < 6; i++) {
      // Different accounts and casings, one inbox.
      results.push(await sendVerificationEmail({ id: `usr_${i}`, email: i % 2 ? 'Victim@Example.com' : 'victim@example.com' }));
    }
    expect(results).toEqual([true, true, true, true, true, false]);
    expect(sendEmail).toHaveBeenCalledTimes(5);
    warn.mockRestore();
  });

  it('tickets an organizer emails: at most 20 an hour to one address', async () => {
    vi.mocked(prisma.ticket.findFirst).mockResolvedValue({ id: 'tkt_1' } as never);
    const params = Promise.resolve({ id: 'evt_1', ticketId: 'tkt_1' });
    const statuses = [];
    for (let i = 0; i < 21; i++) {
      const res = await emailTicket(
        post('http://localhost/api/organizer/events/evt_1/tickets/tkt_1/email', { email: 'victim@example.com' }),
        { params }
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
    expect(sendTicketEmailTo).toHaveBeenCalledTimes(20);
  });

  it('orders naming one buyer address: at most 20 an hour, from any number of IPs', async () => {
    vi.mocked(prisma.event.findUnique).mockResolvedValue(null);
    const body = {
      eventId: 'evt_1',
      buyerName: 'Someone',
      buyerEmail: 'victim@example.com',
      items: [{ ticketTypeId: 'tt_1', quantity: 1 }],
    };
    const statuses = [];
    for (let i = 0; i < 21; i++) {
      const res = await checkout(post('http://localhost/api/checkout', body, `198.51.100.${i + 1}`));
      statuses.push(res.status);
    }
    // The event does not exist, so allowed requests end in 404 after the check.
    expect(statuses.slice(0, 20).every((s) => s === 404)).toBe(true);
    expect(statuses[20]).toBe(429);
    expect(prisma.event.findUnique).toHaveBeenCalledTimes(20);
  });
});
