/**
 * A row of chips that stays on one line on a phone.
 *
 * The Android app never wraps a chip row: Discover, the organizer console and
 * the account list all put their sections on a single line you swipe sideways.
 * The web console used to wrap instead, so ten admin tabs became four stacked
 * rows before the page even started. These classes bleed the row to the screen
 * edges (so the last chip is visibly cut off and reads as scrollable), hide the
 * scrollbar, and hand the wrapping row back at `sm` where there is width for it.
 */
export const scrollStrip =
  '-mx-4 flex snap-x items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none] ' +
  '[&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0';

/** Every chip inside a {@link scrollStrip}: full width, never squeezed. */
export const scrollStripItem = 'shrink-0 snap-start whitespace-nowrap';
