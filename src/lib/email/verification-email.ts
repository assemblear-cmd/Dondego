import { escapeHtml, type RenderedEmail } from '@/lib/email/ticket-email';
import { emailConfigured, sendEmail } from '@/lib/email/transport';
import { getAppUrl } from '@/lib/payments/stripe';
import { EMAIL_VERIFICATION_TTL_MS, emailVerificationToken } from '@/lib/email-verification';
import { consumeRateLimit, emailKey } from '@/lib/rate-limit';

// The "confirm your address" email. Rendering is pure and kept apart from
// sending — the same split the ticket email uses — so the layout is testable
// without a mail provider.
//
// Nothing in the product waits on this message arriving: it only unlocks
// claiming purchases and scanner invitations addressed to this email. That is
// why `sendVerificationEmail` reports failure instead of throwing — a mail
// outage must never cost someone their registration.

export function renderVerificationEmail(verifyUrl: string): RenderedEmail {
  const subject = 'Confirm your email for DondeGO';

  const text = [
    'Confirm your email',
    '',
    'Confirming lets us hand you tickets bought with this address before you had',
    'an account, and door-scanner invitations sent to it. Your account already',
    'works without it.',
    '',
    `Confirm: ${verifyUrl}`,
    '',
    'The link is valid for 7 days. If you did not create a DondeGO account, ignore',
    'this email — nothing was done to your address.',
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
                Confirm your email
              </td>
            </tr>
            <tr>
              <td style="padding:8px 24px 0 24px;font:400 15px/22px Helvetica,Arial,sans-serif;color:#374151;">
                Confirming lets us hand you tickets bought with this address before you
                had an account, and door-scanner invitations sent to it. Your account
                already works without it.
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:24px;">
                <a href="${escapeHtml(verifyUrl)}"
                   style="display:inline-block;padding:12px 20px;border-radius:999px;background:#ff5a5f;color:#ffffff;font:700 14px/20px Helvetica,Arial,sans-serif;text-decoration:none;">
                  Confirm my email
                </a>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:0 24px 24px 24px;font:400 12px/18px Helvetica,Arial,sans-serif;color:#9ca3af;">
                The link is valid for 7 days. If you did not create a DondeGO account,
                ignore this email — nothing was done to your address.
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

/**
 * Mails the confirmation link. Returns whether the provider accepted it, and
 * never throws, so an account can be registered whether or not mail is working.
 */
export async function sendVerificationEmail(user: { id: string; email: string }): Promise<boolean> {
  if (!emailConfigured()) {
    console.warn('[email] Mail not configured — no verification email sent.');
    return false;
  }

  const recipientLimit = await consumeRateLimit('verification_email_recipient', emailKey(user.email));
  if (!recipientLimit.ok) {
    console.warn('[email] Verification email skipped: this address got enough of them this hour.');
    return false;
  }

  try {
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS);
    const token = emailVerificationToken(user.id, user.email, expiresAt);
    const verifyUrl = `${getAppUrl()}/verify-email?token=${encodeURIComponent(token)}`;
    const message = renderVerificationEmail(verifyUrl);
    return await sendEmail({
      to: user.email,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
  } catch (error) {
    console.error('[email] Verification email failed:', error);
    return false;
  }
}
