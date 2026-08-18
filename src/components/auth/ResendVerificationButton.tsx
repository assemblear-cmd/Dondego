'use client';

import { useState } from 'react';
import { Button } from '@/components/ui';
import type { Dictionary } from '@/i18n/config';

// Asks for a fresh confirmation link. The endpoint works out who to send it to
// from the session, so this component never handles an address itself.

type State = 'idle' | 'sending' | 'sent' | 'error';

export function ResendVerificationButton({ copy }: { copy: Dictionary['verifyEmail'] }) {
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function resend() {
    setState('sending');
    setMessage(null);
    try {
      const res = await fetch('/api/auth/verify-email', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      // The endpoint answers with a status, not with prose: the wording the
      // visitor reads is picked here, in their own language.
      if (!res.ok) throw new Error(copy.resendFailed);
      setState('sent');
      setMessage(data.alreadyVerified ? copy.resendAlready : copy.resendSent);
    } catch {
      setState('error');
      setMessage(copy.resendFailed);
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="primary" disabled={state === 'sending' || state === 'sent'} onClick={resend}>
        {state === 'sending' ? copy.resendSending : copy.resendCta}
      </Button>
      {message && (
        <p className={state === 'error' ? 'text-sm text-red-600 dark:text-red-400' : 'text-sm text-muted'}>
          {message}
        </p>
      )}
    </div>
  );
}
