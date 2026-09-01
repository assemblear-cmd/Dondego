import { fireEvent, render, screen } from '@testing-library/react';
import { HeaderCalendarPicker } from '@/components/layout/HeaderCalendarPicker';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/calendario',
  useRouter: () => ({ push }),
}));

// A day in the middle of a month, so the panel opens with days both behind and
// ahead of it inside the same grid.
const TODAY = new Date('2026-09-15T15:00:00Z');

function openPicker() {
  render(<HeaderCalendarPicker locale="es" label="Elegir fecha" />);
  fireEvent.click(screen.getByRole('button', { name: 'Elegir fecha' }));
}

describe('the calendar picker', () => {
  beforeEach(() => {
    push.mockClear();
    vi.useFakeTimers();
    vi.setSystemTime(TODAY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens on the current month', () => {
    openPicker();

    expect(screen.getByRole('dialog')).toHaveTextContent('Septiembre 2026');
  });

  it('marks today, and offers it as the date the Apply button would take', () => {
    openPicker();

    const today = screen.getByRole('button', { name: 'martes, 15 de septiembre de 2026' });
    expect(today).toHaveAttribute('aria-current', 'date');
    expect(today).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(push).toHaveBeenCalledWith('/calendario/2026-09-15');
  });

  it('leaves out the days that have already gone', () => {
    openPicker();

    expect(screen.queryByRole('button', { name: /14 de septiembre de 2026/ })).toBeNull();
    expect(screen.getByRole('button', { name: /16 de septiembre de 2026/ })).toBeTruthy();
  });

  it('will not walk back into a month the listing cannot show', () => {
    openPicker();

    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Octubre 2026');
    expect(screen.getByRole('button', { name: 'Mes anterior' })).not.toBeDisabled();
  });
});

describe('the calendar picker on the last day of a month', () => {
  beforeEach(() => {
    push.mockClear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-31T15:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens on the week today is in rather than on four empty ones', () => {
    openPicker();

    // Today, then the days of the next month that finish its week — and no row
    // above them, because August has none left to offer.
    const days = [...screen.getByRole('dialog').querySelectorAll('button[aria-label*="de 2026"]')];
    expect(days.map((day) => day.textContent)).toEqual(['31', '1', '2', '3', '4', '5', '6']);
  });
});
