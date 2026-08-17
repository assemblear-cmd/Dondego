import { describe, expect, it } from 'vitest';
import {
  checkEmailVerificationToken,
  emailVerificationToken,
  parseEmailVerificationToken,
} from '@/lib/email-verification';

// Registration never reads anyone's inbox, so an account's address is evidence
// of nothing until one of these tokens comes back. Everything the email-match
// rules hand over rests on that.

const USER = 'usr_1';
const EMAIL = 'buyer@example.com';
const EXPIRES = new Date('2026-09-01T00:00:00Z');
const BEFORE = new Date('2026-08-15T00:00:00Z');
const AFTER = new Date('2026-09-02T00:00:00Z');

const token = emailVerificationToken(USER, EMAIL, EXPIRES);

describe('parseEmailVerificationToken', () => {
  it('recovers the account and the deadline', () => {
    expect(parseEmailVerificationToken(token)).toEqual({ userId: USER, expiresAt: EXPIRES });
  });

  it('rejects anything that is not three parts', () => {
    expect(parseEmailVerificationToken('')).toBeNull();
    expect(parseEmailVerificationToken(null)).toBeNull();
    expect(parseEmailVerificationToken(undefined)).toBeNull();
    expect(parseEmailVerificationToken('usr_1.123')).toBeNull();
    expect(parseEmailVerificationToken('usr_1.123.sig.extra')).toBeNull();
  });

  it('rejects a deadline that is not a usable number', () => {
    expect(parseEmailVerificationToken('usr_1.not-a-date.sig')).toBeNull();
    expect(parseEmailVerificationToken('usr_1.-1.sig')).toBeNull();
    expect(parseEmailVerificationToken('usr_1.1e999.sig')).toBeNull();
  });
});

describe('checkEmailVerificationToken', () => {
  it('accepts the token it issued, before the deadline', () => {
    expect(checkEmailVerificationToken(token, EMAIL, BEFORE)).toBe('valid');
  });

  it('matches the address whatever its case', () => {
    expect(checkEmailVerificationToken(token, 'Buyer@Example.COM', BEFORE)).toBe('valid');
  });

  it('reports a token of ours past its deadline as expired', () => {
    expect(checkEmailVerificationToken(token, EMAIL, AFTER)).toBe('expired');
  });

  it('refuses a link issued for a different address', () => {
    // Changing the address invalidates outstanding links on its own, because
    // the address is part of what was signed.
    expect(checkEmailVerificationToken(token, 'someone-else@example.com', BEFORE)).toBe('invalid');
  });

  it('refuses a signature lifted from another account´s link', () => {
    const other = emailVerificationToken('usr_2', EMAIL, EXPIRES);
    const grafted = `${USER}.${EXPIRES.getTime()}.${other.split('.')[2]}`;
    expect(checkEmailVerificationToken(grafted, EMAIL, BEFORE)).toBe('invalid');
  });

  it('refuses a stretched deadline', () => {
    // The deadline is signed, so moving it forward breaks the signature rather
    // than buying more time.
    const stretched = `${USER}.${AFTER.getTime() + 1}.${token.split('.')[2]}`;
    expect(checkEmailVerificationToken(stretched, EMAIL, AFTER)).toBe('invalid');
  });

  it('calls a forged token invalid, never expired', () => {
    // "Expired" is the answer that offers a fresh link; a made-up token must
    // not earn it, whatever expiry it claims.
    expect(checkEmailVerificationToken(`${USER}.${BEFORE.getTime()}.forged`, EMAIL, AFTER)).toBe(
      'invalid'
    );
  });

  it('refuses a tampered signature', () => {
    expect(checkEmailVerificationToken(`${token}x`, EMAIL, BEFORE)).toBe('invalid');
    expect(checkEmailVerificationToken(token.slice(0, -1), EMAIL, BEFORE)).toBe('invalid');
  });

  it('refuses a missing token', () => {
    expect(checkEmailVerificationToken('', EMAIL, BEFORE)).toBe('invalid');
    expect(checkEmailVerificationToken(null, EMAIL, BEFORE)).toBe('invalid');
    expect(checkEmailVerificationToken(undefined, EMAIL, BEFORE)).toBe('invalid');
  });
});
