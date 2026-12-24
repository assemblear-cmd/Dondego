'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field } from '@/components/ui/Field';
import { Card } from '@/components/ui/Card';
import { Container } from '@/components/ui/Container';
import type { Dictionary } from '@/i18n/config';

type Copy = Dictionary['passwordReset'];
type AuthCopy = Pick<Dictionary['auth'], 'email' | 'emailPlaceholder' | 'passwordHint' | 'genericError' | 'networkError'>;

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Container>
      <div className="mx-auto max-w-[440px]">
        <Card className="p-8">
          <h1 className="mb-4 text-2xl font-bold text-ink">{title}</h1>
          {children}
        </Card>
      </div>
    </Container>
  );
}

function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {message}
    </div>
  );
}

/** Asks for a reset link. Whatever the address, the answer reads the same. */
export function ForgotPasswordForm({ copy, authCopy }: { copy: Copy; authCopy: AuthCopy }) {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const email = (new FormData(e.currentTarget).get('email') as string | null) ?? '';
    try {
      const res = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        setSent(true);
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? authCopy.genericError);
      }
    } catch {
      setError(authCopy.networkError);
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <Shell title={copy.sentTitle}>
        <p className="text-sm text-body">{copy.sentBody}</p>
      </Shell>
    );
  }

  return (
    <Shell title={copy.forgotTitle}>
      <p className="mb-6 text-sm text-body">{copy.forgotIntro}</p>
      <ErrorNote message={error} />
      <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
        <Field label={authCopy.email} htmlFor="email">
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder={authCopy.emailPlaceholder}
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? copy.sending : copy.sendLink}
        </Button>
      </form>
    </Shell>
  );
}

/**
 * Sets the new password. The token is not on this page at all: the emailed
 * link left it in a cookie only the reset routes receive.
 */
export function ResetPasswordForm({ copy, authCopy }: { copy: Copy; authCopy: AuthCopy }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const password = (new FormData(e.currentTarget).get('password') as string | null) ?? '';
    try {
      const res = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        setDone(true);
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? authCopy.genericError);
      }
    } catch {
      setError(authCopy.networkError);
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <Shell title={copy.doneTitle}>
        <p className="mb-6 text-sm text-body">{copy.doneBody}</p>
        <Link href="/login" className="font-medium text-coral hover:underline">
          {copy.backToLogin}
        </Link>
      </Shell>
    );
  }

  return (
    <Shell title={copy.resetTitle}>
      <p className="mb-6 text-sm text-body">{copy.resetIntro}</p>
      <ErrorNote message={error} />
      <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
        <Field label={copy.newPassword} htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            placeholder={authCopy.passwordHint}
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? copy.saving : copy.save}
        </Button>
      </form>
      {error && (
        <p className="mt-6 text-center text-sm">
          <Link href="/forgot-password" className="font-medium text-coral hover:underline">
            {copy.requestNew}
          </Link>
        </p>
      )}
    </Shell>
  );
}
