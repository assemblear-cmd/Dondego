'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Field, Input, Textarea } from '@/components/ui';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import {
  canSubmitVerification,
  verificationBadgeState,
  type OrganizationVerificationStatus,
} from '@/lib/organizations/verification';
import type { Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';

// The badge next to the organization's name, and the application behind it.
// Pressing the hollow check opens the confirmation dialog; a verified or
// already-submitted page renders the badge as plain art, not a button.

export type LatestVerificationRequest = {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  adminNotes: string | null;
  documentName: string | null;
  /** Already formatted by the server page, so no date library ships here. */
  submittedOn: string;
};

type UploadedDocument = { path: string; name: string; type: string };

const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
const ACCEPTED_DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export function OrganizationVerification({
  status,
  latest,
  locale,
  defaults,
}: {
  status: OrganizationVerificationStatus;
  latest: LatestVerificationRequest | null;
  locale: Locale;
  /** Prefilled from the signed-in account, so the form starts half-done. */
  defaults: { fullName: string; contactEmail: string };
}) {
  const router = useRouter();
  const copy = getOrganizerCopy(locale).organization;
  const t = copy.verification;

  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(defaults.fullName);
  const [message, setMessage] = useState('');
  const [contactEmail, setContactEmail] = useState(defaults.contactEmail);
  const [contactPhone, setContactPhone] = useState('');
  const [document, setDocument] = useState<UploadedDocument | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  const canApply = canSubmitVerification(status);
  const badgeState = verificationBadgeState(status);
  const badgeTitle =
    badgeState === 'verified'
      ? copy.badgeVerified
      : badgeState === 'pending'
        ? copy.badgePending
        : copy.badgeApply;

  useEffect(() => {
    if (!open) return;
    firstFieldRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  async function uploadDocument(file: File) {
    setError(null);
    if (!ACCEPTED_DOCUMENT_TYPES.includes(file.type) || file.size > MAX_DOCUMENT_BYTES) {
      setError(t.documentFailed);
      return;
    }

    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/organizer/organization/verification/upload', {
        method: 'POST',
        body,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.path) throw new Error(data.error ?? t.documentFailed);
      setDocument({ path: data.path, name: data.name, type: data.type });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.documentFailed);
    } finally {
      setUploading(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/organizer/organization/verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          message,
          contactEmail,
          contactPhone,
          documentPath: document?.path ?? '',
          documentName: document?.name ?? '',
          documentType: document?.type ?? '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.submitFailed);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.submitFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {canApply ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          title={copy.badgeApply}
          className="rounded-full p-1 text-muted transition hover:bg-black/5 hover:text-coral focus:outline-none focus-visible:ring-2 focus-visible:ring-coral dark:hover:bg-white/10"
        >
          <VerifiedBadge state="none" title={copy.badgeApply} size={22} />
          <span className="sr-only">{copy.badgeApply}</span>
        </button>
      ) : (
        <VerifiedBadge state={badgeState} title={badgeTitle} size={22} className="mx-1" />
      )}

      {status === 'PENDING' && <p className="text-sm text-muted">{t.pendingNotice}</p>}
      {status === 'VERIFIED' && <p className="text-sm text-muted">{t.verifiedNotice}</p>}
      {status === 'REJECTED' && (
        <div className="space-y-1">
          <p className="text-sm text-muted">{t.rejectedNotice}</p>
          {latest?.adminNotes && (
            <p className="text-sm text-body">
              <span className="font-semibold">{t.adminNotes}:</span> {latest.adminNotes}
            </p>
          )}
        </div>
      )}
      {latest && status !== 'UNVERIFIED' && (
        <p className="text-xs text-muted">{t.submittedOn(latest.submittedOn)}</p>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/50 p-4"
          // A press on the backdrop closes the dialog; presses inside the panel
          // never reach this handler.
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          {/* Card renders a plain <div> with no ARIA passthrough, so the dialog
              semantics live on the wrapper. */}
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="verification-dialog-title"
            className="w-full max-w-lg"
          >
            <Card className="space-y-4 p-6">
            <div>
              <h2 id="verification-dialog-title" className="text-lg font-bold text-ink">
                {t.dialogTitle}
              </h2>
              <p className="mt-1 text-sm text-body">{t.dialogIntro}</p>
            </div>

            <form onSubmit={submit} className="space-y-3">
              <Field label={t.fullName}>
                <Input
                  ref={firstFieldRef}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder={t.fullNamePlaceholder}
                  minLength={3}
                  maxLength={160}
                  required
                />
              </Field>

              <Field label={t.message}>
                <Textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder={t.messagePlaceholder}
                  rows={4}
                  minLength={20}
                  maxLength={2000}
                  required
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t.contactEmail}>
                  <Input
                    type="email"
                    value={contactEmail}
                    onChange={(event) => setContactEmail(event.target.value)}
                    required
                  />
                </Field>
                <Field label={t.contactPhone}>
                  <Input
                    type="tel"
                    value={contactPhone}
                    onChange={(event) => setContactPhone(event.target.value)}
                    maxLength={40}
                  />
                </Field>
              </div>

              <Field label={t.document} hint={t.documentHint}>
                <Input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  disabled={uploading || busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void uploadDocument(file);
                  }}
                  className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-coral file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white hover:file:bg-coral-dark"
                />
              </Field>

              <p className="text-sm text-muted" aria-live="polite">
                {uploading ? t.documentUploading : document?.name}
              </p>
              {document && !uploading && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setDocument(null)}>
                  {t.documentRemove}
                </Button>
              )}

              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="submit" variant="primary" disabled={busy || uploading}>
                  {busy ? t.submitting : t.submit}
                </Button>
                <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                  {t.cancel}
                </Button>
              </div>
            </form>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
