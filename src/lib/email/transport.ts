// Outbound email over the Resend HTTP API. Plain `fetch` rather than the SDK:
// one endpoint, one shape, and nothing extra to keep in sync at build time.
//
// Mail is optional infrastructure. With no API key configured (local dev, CI,
// preview deploys) `sendEmail` logs and reports "not sent" instead of throwing,
// so checkout and the Stripe webhook never fail because mail is down.

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export type EmailAttachment = {
  filename: string;
  contentBase64: string;
  contentType?: string;
  // Set to reference this attachment inline from the HTML as `cid:<contentId>`.
  contentId?: string;
};

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
};

function apiKey(): string | null {
  return process.env.RESEND_API_KEY?.trim() || null;
}

/** Sender address, e.g. `DondeGO <tickets@dondego.cl>` — a verified domain. */
export function emailFrom(): string | null {
  return process.env.EMAIL_FROM?.trim() || null;
}

export function emailConfigured(): boolean {
  return Boolean(apiKey() && emailFrom());
}

/**
 * Sends one message. Returns whether the provider accepted it — callers use
 * that to decide whether to mark the underlying record as delivered. Never
 * throws: an unsent email is a retryable state, not a failed request.
 */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const key = apiKey();
  const from = emailFrom();
  if (!key || !from) {
    console.warn(
      `[email] Not configured (RESEND_API_KEY / EMAIL_FROM) — skipped "${message.subject}".`
    );
    return false;
  }

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        attachments: message.attachments?.map((attachment) => ({
          filename: attachment.filename,
          content: attachment.contentBase64,
          content_type: attachment.contentType,
          content_id: attachment.contentId,
        })),
      }),
    });

    if (!response.ok) {
      // Resend answers with a JSON error body; it carries no recipient data.
      const detail = await response.text().catch(() => '');
      console.error(`[email] Send failed (${response.status}): ${detail.slice(0, 500)}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error('[email] Send failed:', error);
    return false;
  }
}
