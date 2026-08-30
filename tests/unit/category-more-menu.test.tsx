import { fireEvent, render, screen } from '@testing-library/react';
import { CategoryMoreMenu } from '@/components/home/CategoryMoreMenu';

// The strip shows what fits the viewport; everything else — including the
// idea-led collections, which have no room in the strip at all — is behind
// "Más". The panel keeps the two lists apart so a reader can tell a mood from
// a genre.
const GROUPS = [
  {
    title: 'Ideas para salir',
    items: [
      { href: '/calendario?vibe=gratis', label: 'Gratis', count: 9 },
      // A count is left off wherever the menu cannot promise one.
      { href: '/calendario?vibe=intelectual', label: 'Intelectual' },
    ],
  },
  {
    title: 'Categorías',
    items: [{ href: '/calendario?category=concierto', label: 'Concierto', count: 12 }],
  },
];

describe('the More menu', () => {
  it('keeps the whole list closed until it is asked for', () => {
    render(<CategoryMoreMenu locale="es" groups={GROUPS} />);

    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('button', { name: /Más/ })).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens both blocks, ideas first', () => {
    render(<CategoryMoreMenu locale="es" groups={GROUPS} />);
    fireEvent.click(screen.getByRole('button', { name: /Más/ }));

    const panel = screen.getByRole('menu');
    expect(panel).toHaveTextContent('Ideas para salir');
    expect(panel).toHaveTextContent('Categorías');
    expect(panel.textContent!.indexOf('Ideas para salir')).toBeLessThan(
      panel.textContent!.indexOf('Categorías')
    );
    expect(screen.getByRole('menuitem', { name: /Gratis/ })).toHaveAttribute(
      'href',
      '/calendario?vibe=gratis'
    );
    expect(screen.getByRole('menuitem', { name: /Concierto/ })).toHaveAttribute(
      'href',
      '/calendario?category=concierto'
    );
  });

  it('prints a count only where there is one to promise', () => {
    render(<CategoryMoreMenu locale="es" groups={GROUPS} />);
    fireEvent.click(screen.getByRole('button', { name: /Más/ }));

    expect(screen.getByRole('menuitem', { name: 'Gratis 9' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Intelectual' })).toBeInTheDocument();
  });

  it('stays out of the way when there is nothing to list', () => {
    const { container } = render(
      <CategoryMoreMenu locale="es" groups={[{ title: 'Categorías', items: [] }]} />
    );

    expect(container).toBeEmptyDOMElement();
  });
});
