import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/components/auth/PasswordResetForms';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: getDictionary(await getLocale()).passwordReset.resetTitle,
    robots: { index: false, follow: false },
  };
}

export default async function ResetPasswordPage() {
  const dictionary = getDictionary(await getLocale());
  return (
    <section className="min-h-[calc(100vh-4rem)] bg-surface py-12 flex items-center">
      <ResetPasswordForm copy={dictionary.passwordReset} authCopy={dictionary.auth} />
    </section>
  );
}
