'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Field } from '@/components/ui/Field';
import { Card } from '@/components/ui/Card';
import { Container } from '@/components/ui/Container';
import Link from 'next/link';

// The form runs on the client, so it cannot read the locale cookie itself: the
// page resolves the language and hands the copy down.
export type AuthCopy = {
  loginTitle: string;
  registerTitle: string;
  fullName: string;
  namePlaceholder: string;
  email: string;
  password: string;
  passwordHint: string;
  loginCta: string;
  registerCta: string;
  loginLoading: string;
  registerLoading: string;
  noAccount: string;
  createAccount: string;
  haveAccount: string;
  login: string;
  genericError: string;
  networkError: string;
};

interface AuthFormProps {
  mode: 'login' | 'register';
  copy: AuthCopy;
}

export function AuthForm({ mode, copy }: AuthFormProps) {
  const searchParams = useSearchParams();
  const redirect = searchParams.get('redirect') || '/';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setLoading(true);

    const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const payload =
      mode === 'register'
        ? { name, email, password }
        : { email, password };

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
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </Field>

            <Field label={copy.password} htmlFor="password">
              <Input
                id="password"
                type="password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? copy.passwordHint : ''}
              />
            </Field>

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

          <p className="mt-6 text-center text-sm text-muted">
            {mode === 'login' ? (
              <>
                {copy.noAccount}{' '}
                <Link href={otherModeHref} className="text-coral hover:underline font-medium">
                  {copy.createAccount}
                </Link>
              </>
            ) : (
              <>
                {copy.haveAccount}{' '}
                <Link href={otherModeHref} className="text-coral hover:underline font-medium">
                  {copy.login}
                </Link>
              </>
            )}
          </p>
        </Card>
      </div>
    </Container>
  );
}
