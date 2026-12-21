'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field } from '@/components/ui/Field';
import { Card } from '@/components/ui/Card';
import { Container } from '@/components/ui/Container';
import { LinkButton } from '@/components/ui/LinkButton';
import Link from 'next/link';
import type { Dictionary } from '@/i18n/config';

interface AuthFormProps {
  mode: 'login' | 'register';
  /** Resolved server-side, so the form renders in the visitor's language. */
  copy: Dictionary['auth'];
}

/** An origin nothing real can share, to resolve a redirect target against. */
const REDIRECT_BASE = 'https://redirect.invalid';

/**
 * `?redirect=` is attacker-controlled and ends up in `window.location.href`.
 * Only a same-origin *path* is safe there: an absolute URL turns the login page
 * into an open redirect for phishing, and a `javascript:` URI runs as the
 * visitor who just signed in.
 *
 * Looking at the first characters is not enough to tell. A browser reads
 * `//evil.com` as protocol-relative, reads `/\evil.com` the same way because it
 * treats a backslash as a slash, and drops tabs and newlines before it parses
 * at all. So the value is resolved the way the browser will resolve it, and
 * kept only if it is still on the origin it started from.
 */
export function safeRedirect(value: string | null): string {
  if (!value || !value.startsWith('/')) return '/';
  try {
    const url = new URL(value, REDIRECT_BASE);
    if (url.origin !== REDIRECT_BASE) return '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
}

export function AuthForm({ mode, copy }: AuthFormProps) {
  const searchParams = useSearchParams();
  const redirect = safeRedirect(searchParams.get('redirect'));

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setLoading(true);

    // Read straight off the form: a password manager can fill these fields
    // without React ever seeing a change event, and those values must still
    // be the ones we submit.
    const fields = new FormData(e.currentTarget);
    const filled = (key: string, fallback: string) => (fields.get(key) as string | null) || fallback;

    const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const payload =
      mode === 'register'
        ? { name: filled('name', name), email: filled('email', email), password: filled('password', password) }
        : { email: filled('email', email), password: filled('password', password) };

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        window.location.href = redirect;
      } else {
        const data = await res.json();
        setError(data.error ?? copy.genericError);
      }
    } catch {
      setError(copy.networkError);
    } finally {
      setLoading(false);
    }
  }

  const otherModeHref =
    mode === 'login'
      ? `/register${redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`
      : `/login${redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`;

  const heading = mode === 'login' ? copy.loginTitle : copy.registerTitle;

  return (
    <Container>
      <div className="mx-auto max-w-[440px]">
        <Card className="p-8">
          <h1 className="mb-6 text-2xl font-bold text-ink">{heading}</h1>

          {error && (
            <div role="alert" className="mb-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 border border-red-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
            {mode === 'register' && (
              <Field label={copy.fullName} htmlFor="name">
                <Input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={copy.namePlaceholder}
                />
              </Field>
            )}

            <Field label={copy.email} htmlFor="email">
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={copy.emailPlaceholder}
              />
            </Field>

            <Field label={copy.password} htmlFor="password">
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? copy.passwordHint : ''}
              />
            </Field>

            {mode === 'login' && (
              <Link
                href="/forgot-password"
                className="-mt-2 self-end text-sm font-medium text-coral hover:underline"
              >
                {copy.forgotPassword}
              </Link>
            )}

            <Button type="submit" size="lg" className="w-full mt-1" disabled={loading}>
              {loading
                ? mode === 'login'
                  ? copy.loginLoading
                  : copy.registerLoading
                : mode === 'login'
                  ? copy.loginCta
                  : copy.registerCta}
            </Button>
          </form>

          {/* The header no longer carries a Sign up button — logging in is the
              single door, and visitors without an account find it here. */}
          {mode === 'login' ? (
            <div className="mt-6 border-t border-ink/10 pt-6">
              <LinkButton href={otherModeHref} variant="secondary" size="lg" className="w-full">
                {copy.signUp}
              </LinkButton>
            </div>
          ) : (
            <p className="mt-6 text-center text-sm text-muted">
              {copy.haveAccount}{' '}
              <Link href={otherModeHref} className="text-coral hover:underline font-medium">
                {copy.login}
              </Link>
            </p>
          )}
        </Card>
      </div>
    </Container>
  );
}
