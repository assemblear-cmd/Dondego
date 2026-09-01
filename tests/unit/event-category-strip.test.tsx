import { fireEvent, render, screen } from '@testing-library/react';
import { EventCategoryStrip } from '@/components/events/EventCategoryStrip';

// The bar the listing pages file their categories under. What matters here is
// the button at its right edge: the strip itself scrolls sideways, so anything
// living inside the scroller rides off a phone screen and is never seen.
const ITEMS = [
  { key: 'all', label: 'Todas', href: '/calendario' },
  { key: 'vibe:gratis', label: 'Gratis', href: '/calendario?vibe=gratis', count: 45 },
  { key: 'category:concierto', label: 'Concierto', href: '/calendario?category=concierto', count: 96 },
];

describe('the category strip', () => {
  it('keeps More out of the scrolling row', () => {
    render(<EventCategoryStrip locale="es" ariaLabel="Categorías" items={ITEMS} />);

    const button = screen.getByRole('button', { name: /Más/ });
    expect(screen.getByRole('navigation', { name: 'Categorías' })).not.toContainElement(button);
  });

  it('lists the ideas and the categories, but not the strip’s own reset', () => {
    render(<EventCategoryStrip locale="es" ariaLabel="Categorías" items={ITEMS} />);
    fireEvent.click(screen.getByRole('button', { name: /Más/ }));

    const panel = screen.getByRole('menu');
    expect(panel).toHaveTextContent('Ideas para salir');
    expect(screen.getByRole('menuitem', { name: 'Gratis 45' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Concierto 96' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Todas' })).toBeNull();
  });
});
