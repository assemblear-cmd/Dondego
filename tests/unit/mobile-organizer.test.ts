import { describe, expect, it } from 'vitest';
import { mobileOrganizerEvent, mobilePayoutRequest } from '@/lib/mobile/organizer';

// The Android organizer console renders straight from these shapes, so the
// flags they carry are what decides which buttons a shipped build draws.

describe('mobileOrganizerEvent', () => {
  const base = {
    id: 'evt_1',
    title: 'Sunset Session',
    status: 'DRAFT',
    startsAt: new Date('2026-09-14T23:00:00.000Z'),
    endsAt: new Date('2026-09-15T02:00:00.000Z'),
    isFree: true,
    coverImage: 'https://cdn.example.test/poster.jpg',
  };

  it('serializes instants as ISO-8601 UTC', () => {
    const event = mobileOrganizerEvent(base);
    expect(event.startsAt).toBe('2026-09-14T23:00:00.000Z');
    expect(event.endsAt).toBe('2026-09-15T02:00:00.000Z');
  });

  it('reports a missing end date as null rather than dropping the key', () => {
    const { endsAt: _endsAt, ...withoutEnd } = base;
    expect(mobileOrganizerEvent(withoutEnd).endsAt).toBeNull();
  });

  it('treats a blank cover as no poster, so the app draws the title card', () => {
    expect(mobileOrganizerEvent({ ...base, coverImage: '   ' }).coverImage).toBeNull();
    expect(mobileOrganizerEvent({ ...base, coverImage: '' }).coverImage).toBeNull();
    expect(mobileOrganizerEvent(base).coverImage).toBe('https://cdn.example.test/poster.jpg');
  });

  it('marks only DRAFT and REJECTED events editable, matching the web', () => {
    expect(mobileOrganizerEvent({ ...base, status: 'DRAFT' }).editable).toBe(true);
    expect(mobileOrganizerEvent({ ...base, status: 'REJECTED' }).editable).toBe(true);
    expect(mobileOrganizerEvent({ ...base, status: 'IN_REVIEW' }).editable).toBe(false);
    expect(mobileOrganizerEvent({ ...base, status: 'PUBLISHED' }).editable).toBe(false);
    expect(mobileOrganizerEvent({ ...base, status: 'COMPLETED' }).editable).toBe(false);
  });
});

describe('mobilePayoutRequest', () => {
  const base = {
    id: 'pay_1',
    eventId: 'evt_1',
    amountClp: 45000,
    status: 'PENDING',
    createdAt: new Date('2026-09-01T12:00:00.000Z'),
    event: { title: 'Sunset Session' },
  };

  it('offers cancel only while the request is still un-approved', () => {
    expect(mobilePayoutRequest(base).cancellable).toBe(true);
    expect(mobilePayoutRequest({ ...base, status: 'IN_REVIEW' }).cancellable).toBe(true);
    expect(mobilePayoutRequest({ ...base, status: 'APPROVED' }).cancellable).toBe(false);
    expect(mobilePayoutRequest({ ...base, status: 'PAID' }).cancellable).toBe(false);
    expect(mobilePayoutRequest({ ...base, status: 'CANCELLED' }).cancellable).toBe(false);
  });

  it('keeps optional notes and paid date as null instead of undefined', () => {
    const payout = mobilePayoutRequest(base);
    expect(payout.notes).toBeNull();
    expect(payout.adminNotes).toBeNull();
    expect(payout.paidAt).toBeNull();
  });

  it('carries the event title and the paid timestamp when present', () => {
    const payout = mobilePayoutRequest({
      ...base,
      status: 'PAID',
      paidAt: new Date('2026-09-20T09:30:00.000Z'),
      adminNotes: 'Transferred manually.',
    });
    expect(payout.eventTitle).toBe('Sunset Session');
    expect(payout.paidAt).toBe('2026-09-20T09:30:00.000Z');
    expect(payout.adminNotes).toBe('Transferred manually.');
  });

  it('falls back to an empty title when the event was not joined in', () => {
    const { event: _event, ...withoutEvent } = base;
    expect(mobilePayoutRequest(withoutEvent).eventTitle).toBe('');
  });
});
