'use client';

import { useEffect } from 'react';
import { Button, Container, LinkButton } from '@/components/ui';

// Until 2026-08-27 the site had no error boundary at all, so when the database
// stopped answering every page rendered Next's own fallback — a bare
// "Application error: a server-side exception has occurred" over a white
// screen, with a digest and nothing else. A reader could not tell an outage
// from a page that no longer exists, and had nowhere to go from it.
//
// This is deliberately the only thing on the page that does not need the
// database: it must render when nothing else can.

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The digest is the only thread back to the server-side stack in the
    // platform logs, so it goes to the browser console too — a reader who
    // reports the problem can then quote something that identifies it.
    console.error('Page failed to render', error.digest ?? '', error);
  }, [error]);

  return (
    <Container>
      <div className="mx-auto flex max-w-lg flex-col items-start gap-4 py-20">
        <h1 className="text-2xl font-bold text-ink">Algo se rompió de nuestro lado</h1>
        <p className="text-body">
          No pudimos cargar esta página. El problema es nuestro, no tuyo — estamos trabajando en
          ello. Volvé a intentar en un momento.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button onClick={reset}>Reintentar</Button>
          <LinkButton href="/" variant="secondary">
            Ir al inicio
          </LinkButton>
        </div>
        {error.digest && (
          <p className="pt-4 text-sm text-muted">
            Código del error: <code className="font-mono">{error.digest}</code>
          </p>
        )}
      </div>
    </Container>
  );
}
