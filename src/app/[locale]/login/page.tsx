import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '@/components/auth/AuthForm';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export function generateMetadata(): Metadata {
  return { title: getDictionary(getLocale()).nav.login };
}

export default function LoginPage() {
  return (
    <section className="min-h-[calc(100vh-4rem)] bg-surface py-12 flex items-center">
      <Suspense>
        <AuthForm mode="login" copy={getDictionary(getLocale()).auth} />
      </Suspense>
    </section>
  );
}
