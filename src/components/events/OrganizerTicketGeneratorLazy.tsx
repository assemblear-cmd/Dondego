'use client';

import dynamic from 'next/dynamic';

// A client boundary whose only job is to keep the ticket generator — and the
// `qrcode` library inside it — out of the public event page's bundle.
//
// The generator is shown to exactly one person: the organizer who owns the
// event. Importing it straight from EventPublicView put its chunks into the
// route entry for every anonymous visitor. Calling `next/dynamic` there did not
// help either: in a Server Component the option that actually defers a chunk,
// `ssr: false`, is not allowed, so the chunk stayed in the route's manifest.
//
// Hence this file. `ssr: false` is legal inside a Client Component, and it is
// what moves the import into a chunk the browser fetches only once the
// component is really rendered. The cost is that the generator paints after
// hydration instead of arriving in the server HTML — invisible to the public,
// and acceptable for a tool only its owner ever opens.
export const OrganizerTicketGenerator = dynamic(
  () => import('./OrganizerTicketGenerator').then((m) => m.OrganizerTicketGenerator),
  { ssr: false }
);
