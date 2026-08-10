import { describe, expect, it } from 'vitest';
import {
  groupTicketsByEvent,
  isTicketLive,
  ownsTicket,
  ticketStatusLabel,
  ticketStatusTone,
} from '@/lib/tickets/my-tickets';

const NOW = new Date('2026-08-10T12:00:00Z');

function ticket(id: string, eventId: string, startsAt: string, status = 'ISSUED') {
  return { id, status, event: { id: eventId, startsAt: new Date(startsAt) } };
}

describe('groupTicketsByEvent', () => {
  it('collapses several tickets for one event into a single group', () => {
    const { upcoming } = groupTicketsByEvent(
      [
        ticket('t1', 'e1', '2026-09-01T20:00:00Z'),
        ticket('t2', 'e1', '2026-09-01T20:00:00Z'),
        ticket('t3', 'e1', '2026-09-01T20:00:00Z'),
      ],
      NOW
    );

    expect(upcoming).toHaveLength(1);
    expect(upcoming[0].tickets.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    expect(upcoming[0].liveCount).toBe(3);
  });

  it('splits upcoming from past and orders each section by proximity', () => {
    const { upcoming, past } = groupTicketsByEvent(
      [
        ticket('t1', 'later', '2026-12-01T20:00:00Z'),
        ticket('t2', 'soon', '2026-08-20T20:00:00Z'),
        ticket('t3', 'old', '2026-01-05T20:00:00Z'),
        ticket('t4', 'recent', '2026-08-01T20:00:00Z'),
      ],
      NOW
    );

    expect(upcoming.map((g) => g.event.id)).toEqual(['soon', 'later']);
    expect(past.map((g) => g.event.id)).toEqual(['recent', 'old']);
  });

  it('counts only tickets that still get someone in', () => {
    const { upcoming } = groupTicketsByEvent(
      [
        ticket('t1', 'e1', '2026-09-01T20:00:00Z', 'ISSUED'),
        ticket('t2', 'e1', '2026-09-01T20:00:00Z', 'CHECKED_IN'),
        ticket('t3', 'e1', '2026-09-01T20:00:00Z', 'REFUNDED'),
        ticket('t4', 'e1', '2026-09-01T20:00:00Z', 'CANCELLED'),
      ],
      NOW
    );

    expect(upcoming[0].tickets).toHaveLength(4);
    expect(upcoming[0].liveCount).toBe(2);
  });

  it('treats an event starting exactly now as upcoming', () => {
    const { upcoming, past } = groupTicketsByEvent(
      [ticket('t1', 'e1', NOW.toISOString())],
      NOW
    );

    expect(upcoming).toHaveLength(1);
    expect(past).toHaveLength(0);
  });

  it('returns empty sections for no tickets', () => {
    expect(groupTicketsByEvent([], NOW)).toEqual({ upcoming: [], past: [] });
  });
});

describe('ticket status presentation', () => {
  it('speaks the buyer´s language, not the enum', () => {
    expect(ticketStatusLabel('ISSUED', 'en')).toBe('Valid');
    expect(ticketStatusLabel('ISSUED', 'es')).toBe('Válida');
    expect(ticketStatusLabel('CHECKED_IN', 'es')).toBe('Usada');
  });

  it('falls back to a readable form for unknown statuses', () => {
    expect(ticketStatusLabel('SOME_NEW_STATE', 'en')).toBe('SOME NEW STATE');
  });

  it('tones a usable ticket apart from a dead one', () => {
    expect(ticketStatusTone('ISSUED')).toBe('success');
    expect(ticketStatusTone('CHECKED_IN')).toBe('neutral');
    expect(ticketStatusTone('REFUNDED')).toBe('danger');
    expect(isTicketLive('ISSUED')).toBe(true);
    expect(isTicketLive('EXPIRED')).toBe(false);
  });
});

describe('ownsTicket', () => {
  const user = { id: 'u1', email: 'Buyer@Example.com' };

  it('accepts the ticket owner', () => {
    expect(
      ownsTicket({ ownerUserId: 'u1', order: { userId: null, buyerEmail: 'other@x.cl' } }, user)
    ).toBe(true);
  });

  it('accepts the order owner', () => {
    expect(
      ownsTicket({ ownerUserId: null, order: { userId: 'u1', buyerEmail: 'other@x.cl' } }, user)
    ).toBe(true);
  });

  it('accepts a guest purchase made with the same email, whatever the case', () => {
    expect(
      ownsTicket({ ownerUserId: null, order: { userId: null, buyerEmail: 'buyer@example.com' } }, user)
    ).toBe(true);
  });

  it('rejects someone else´s ticket', () => {
    expect(
      ownsTicket({ ownerUserId: 'u2', order: { userId: 'u2', buyerEmail: 'other@x.cl' } }, user)
    ).toBe(false);
  });
});
