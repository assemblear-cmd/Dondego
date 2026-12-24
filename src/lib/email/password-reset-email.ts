import { escapeHtml, type RenderedEmail } from '@/lib/email/ticket-email';
import { emailConfigured, sendEmail } from '@/lib/email/transport';
import { getAppUrl } from '@/lib/payments/stripe';

// The "reset your password" email. Rendering is pure and kept apart from
// sending, the same split the other emails use.
//
// The link goes to an API route, not to the form itself: that route moves the
// token into a cookie and redirects to /reset-password, so the token never sits
// in the address of a page — where analytics and the Referer header would
// carry it off.

export const PASSWORD_RESET_LINK_MINUTES = 45;

export function passwordResetLink(token: string): string {
  return `${getAppUrl()}/api/auth/password-reset/link?token=${encodeURIComponent(token)}`;
}

export function renderPasswordResetEmail(resetUrl: string): RenderedEmail {
  const subject = 'Reset your DondeGO password';

  const text = [
    'Reset your password',
    '',
    'Someone asked to reset the password of the DondeGO account with this email.',
    'If it was you, choose a new one here:',
    '',
    resetUrl,
    '',
    `The link works once and expires in ${PASSWORD_RESET_LINK_MINUTES} minutes. Setting a new`,
    'password signs your account out on every device.',
    '',
    'If you did not ask for this, ignore this email — your password stays as it is.',
  ].join('\n');

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px 0;background:#f4f4f5;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="480"
                 style="width:480px;max-width:100%;background:#ffffff;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:24px 24px 0 24px;font:700 22px/28px Helvetica,Arial,sans-serif;color:#111827;">
                Reset your password
              </td>
            </tr>
            <tr>
              <td style="padding:8px 24px 0 24px;font:400 15px/22px Helvetica,Arial,sans-serif;color:#374151;">
                Someone asked to reset the password of the DondeGO account with this
                email. If it was you, choose a new one below.
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:24px;">
                <a href="${escapeHtml(resetUrl)}"
                   style="display:inline-block;padding:12px 20px;border-radius:999px;background:#ff5a5f;color:#ffffff;font:700 14px/20px Helvetica,Arial,sans-serif;text-decoration:none;">
                  Choose a new password
                </a>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:0 24px 24px 24px;font:400 12px/18px Helvetica,Arial,sans-serif;color:#9ca3af;">
                The link works once and expires in ${PASSWORD_RESET_LINK_MINUTES} minutes. Setting a
                new password signs your account out on every device. If you did not ask
                for this, ignore this email — your password stays as it is.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}

/** Mails the reset link. Never throws; returns whether the provider accepted it. */
export async function sendPasswordResetEmail(to: string, token: string): Promise<boolean> {
  if (!emailConfigured()) {
    console.warn('[email] Mail not configured — no password reset email sent.');
    return false;
  }
  try {
    const message = renderPasswordResetEmail(passwordResetLink(token));
    return await sendEmail({ to, subject: message.subject, html: message.html, text: message.text });
  } catch (error) {
    console.error('[email] Password reset email failed:', error);
    return false;
  }
}
