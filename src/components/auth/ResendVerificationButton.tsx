'use client';

import { useState } from 'react';
import { Button } from '@/components/ui';

// Asks for a fresh confirmation link. The endpoint works out who to send it to
// from the session, so this component never handles an address itself.

type State = 'idle' | 'sending' | 'sent' | 'error';

export function ResendVerificationButton() {
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState<string | null>(null);

  async function resend() {
    setState('sending');
    setMessage(null);
    try {
      const res = await fetch('/api/auth/verify-email', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Could not send the email.');
      setState('sent');
      setMessage(
        data.alreadyVerified
          ? 'This address is already confirmed — nothing to do.'
          : 'Sent. Check your inbox for the new link.'
      );
    } catch (error) {
      setState('error');
      setMessage(error instanceof Error ? error.message : 'Could not send the email.');
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="primary" disabled={state === 'sending' || state === 'sent'} onClick={resend}>
        {state === 'sending' ? 'Sending…' : 'Send me a new link'}
      </Button>
      {message && (
        <p className={state === 'error' ? 'text-sm text-red-600 dark:text-red-400' : 'text-sm text-muted'}>
          {message}
        </p>
      )}
    </div>
  );
}
