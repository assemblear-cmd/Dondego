import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/components/auth/PasswordResetForms';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: getDictionary(await getLocale()).passwordReset.forgotTitle,
    robots: { index: false, follow: false },
  };
}

export default async function ForgotPasswordPage() {
  const dictionary = getDictionary(await getLocale());
  return (
    <section className="min-h-[calc(100vh-4rem)] bg-surface py-12 flex items-center">
      <ForgotPasswordForm copy={dictionary.passwordReset} authCopy={dictionary.auth} />
    </section>
  );
}
