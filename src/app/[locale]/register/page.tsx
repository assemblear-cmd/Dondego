import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '@/components/auth/AuthForm';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(await getLocale()).nav.signup };
}

export default async function RegisterPage() {
  const copy = getDictionary(await getLocale()).auth;
  return (
    <section className="min-h-[calc(100vh-4rem)] bg-surface py-12 flex items-center">
      <Suspense>
        <AuthForm mode="register" copy={copy} />
      </Suspense>
    </section>
  );
}
