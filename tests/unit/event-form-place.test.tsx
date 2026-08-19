import { renderToStaticMarkup } from 'react-dom/server';

// The form is a client component that reaches for the app router on save.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { EventForm } from '@/components/organizer/EventForm';

/** The <details> block holding the given text, markup and all. */
function blockContaining(html: string, needle: string) {
  const blocks = html.split('<details').slice(1);
  return blocks.find((block) => block.includes(needle)) ?? '';
}

/** Whether that block renders expanded — the `open` attribute, not the `open:` classes. */
function isOpen(block: string) {
  return /(^|\s)open(=|\s|>)/.test(block.slice(0, block.indexOf('>')));
}

describe('the place block on the create form', () => {
  const html = renderToStaticMarkup(<EventForm mode="create" locale="en" />);

  it('keeps the address out of the schedule block', () => {
    expect(blockContaining(html, 'Starts')).not.toContain('Street and number');
  });

  it('gives the address a collapsible block of its own', () => {
    const place = blockContaining(html, 'Street and number');
    expect(place).toContain('Place');
    expect(place).toContain('City');
    // Collapsed until the organizer has something to put there.
    expect(isOpen(place)).toBe(false);
  });

  it('opens the block when the event already has an address', () => {
    const filled = renderToStaticMarkup(
      <EventForm
        mode="edit"
        locale="en"
        eventId="evt_1"
        initial={{
          title: 'Lecture',
          shortDescription: '',
          description: '',
          category: 'otros',
          address: 'Av. Providencia 1234',
          city: 'Santiago',
          startsAt: '2026-08-20T20:00',
          endsAt: '2026-08-20T22:00',
          eventType: 'free',
          coverImage: '',
          rules: '',
          contactName: '',
          contactEmail: '',
          contactPhone: '',
        }}
      />
    );
    const place = blockContaining(filled, 'Av. Providencia 1234');
    expect(isOpen(place)).toBe(true);
    // The collapsed header says where the event is without opening it.
    expect(place).toContain('Av. Providencia 1234, Santiago');
  });
});
