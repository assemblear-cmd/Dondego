// Layout planner for the afisha-style poster mosaic (dondego.es/barcelona).
//
// The reference grid is an edge-to-edge masonry with 4px gutters, square
// corners and tiles of several footprints: a big hero, portrait tiles, a run
// of small squares and wide banners closing the block. Reproducing that means
// per-tile column/row spans rather than a uniform card grid.
//
// The whole layout is built out of shapes that fill their column count
// exactly, so the mosaic is a stack of flush rectangles and `dense` flow never
// leaves a hole — not even at the end, where an arbitrary number of events
// would otherwise leave the last block ragged:
//
//   * a repeating `cycle` carries the rhythm while there are enough tiles;
//   * whatever is left over is closed with `bands` — short strips sized 1..4
//     tiles that each fill the row completely.
//
// Three column counts, each with its own cycle and bands:
//
//   <md   2 columns — one full-width tile, then halves
//   md    4 columns — half-width hero, then quarters
//   lg+   9 columns — the reference block (a 9x9 region): 4x4 hero, a 3x3
//         beside it, two stacked 2x2, a 3x3 under the second column, three
//         2x2 along the bottom, then two wide banners (4x3 + 5x3)
//
// Tailwind's JIT only sees class names it can read in the source, so every
// span is a literal string in the `col` / `row` maps below.

export type TileSpan = { cols: number; rows: number };

export type TilePlacement = {
  /** Responsive `col-span-*` / `row-span-*` classes for this tile. */
  className: string;
  /** The 4x4 opener of a block — carries the larger title. */
  prominent: boolean;
};

type Layout = {
  cycle: TileSpan[];
  bands: Record<number, TileSpan[]>;
  col: Record<number, string>;
  row: Record<number, string>;
};

const BASE: Layout = {
  cycle: [
    { cols: 2, rows: 2 },
    { cols: 1, rows: 2 },
    { cols: 1, rows: 2 },
    { cols: 1, rows: 2 },
    { cols: 1, rows: 2 },
  ],
  bands: {
    1: [{ cols: 2, rows: 2 }],
    2: [
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
    ],
    3: [
      { cols: 2, rows: 2 },
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
    ],
    4: [
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
    ],
  },
  col: { 1: 'col-span-1', 2: 'col-span-2' },
  row: { 2: 'row-span-2' },
};

const MD: Layout = {
  cycle: [
    { cols: 2, rows: 4 },
    { cols: 1, rows: 2 },
    { cols: 1, rows: 2 },
    { cols: 1, rows: 2 },
    { cols: 1, rows: 2 },
  ],
  bands: {
    1: [{ cols: 4, rows: 3 }],
    2: [
      { cols: 2, rows: 2 },
      { cols: 2, rows: 2 },
    ],
    3: [
      { cols: 2, rows: 2 },
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
    ],
    4: [
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
      { cols: 1, rows: 2 },
    ],
  },
  col: { 1: 'md:col-span-1', 2: 'md:col-span-2', 4: 'md:col-span-4' },
  row: { 2: 'md:row-span-2', 3: 'md:row-span-3', 4: 'md:row-span-4' },
};

const LG: Layout = {
  cycle: [
    { cols: 4, rows: 4 },
    { cols: 3, rows: 3 },
    { cols: 2, rows: 2 },
    { cols: 2, rows: 2 },
    { cols: 3, rows: 3 },
    { cols: 2, rows: 2 },
    { cols: 2, rows: 2 },
    { cols: 2, rows: 2 },
    { cols: 4, rows: 3 },
    { cols: 5, rows: 3 },
  ],
  bands: {
    1: [{ cols: 9, rows: 3 }],
    2: [
      { cols: 4, rows: 3 },
      { cols: 5, rows: 3 },
    ],
    3: [
      { cols: 3, rows: 3 },
      { cols: 3, rows: 3 },
      { cols: 3, rows: 3 },
    ],
    4: [
      { cols: 2, rows: 2 },
      { cols: 2, rows: 2 },
      { cols: 2, rows: 2 },
      { cols: 3, rows: 2 },
    ],
    // The block without its two closing banners — a 9x6 region that still
    // opens with the hero, so a short page is not left heroless.
    8: [
      { cols: 4, rows: 4 },
      { cols: 3, rows: 3 },
      { cols: 2, rows: 2 },
      { cols: 2, rows: 2 },
      { cols: 3, rows: 3 },
      { cols: 2, rows: 2 },
      { cols: 2, rows: 2 },
      { cols: 2, rows: 2 },
    ],
  },
  col: {
    2: 'lg:col-span-2',
    3: 'lg:col-span-3',
    4: 'lg:col-span-4',
    5: 'lg:col-span-5',
    9: 'lg:col-span-9',
  },
  row: { 2: 'lg:row-span-2', 3: 'lg:row-span-3', 4: 'lg:row-span-4' },
};

/**
 * Row heights track the column width so tiles keep the reference's landscape
 * proportion at every breakpoint; the `min()` caps them once the container
 * stops growing.
 */
export const TILE_GRID_CLASS =
  'grid auto-rows-[17vw] grid-flow-row-dense grid-cols-2 gap-1 md:auto-rows-[min(9vw,5.5rem)] md:grid-cols-4 lg:auto-rows-[min(7.4vw,7.5rem)] lg:grid-cols-9';

/** Split a leftover tile count into closing bands the layout can render. */
function closingBands(rest: number, layout: Layout): number[] {
  const sizes = Object.keys(layout.bands)
    .map(Number)
    .sort((a, b) => b - a);
  const bands: number[] = [];

  while (rest > 0) {
    // Biggest band that fits, but never strand a single tile behind it: 5
    // closes as 3 + 2 rather than 4 + a lone full-width banner.
    const remaining = rest;
    const size =
      sizes.find((s) => s <= remaining && remaining - s !== 1) ??
      sizes.find((s) => s <= remaining)!;
    bands.push(size);
    rest -= size;
  }

  return bands;
}

function planFor(count: number, layout: Layout): TileSpan[] {
  const spans: TileSpan[] = [];
  while (count - spans.length >= layout.cycle.length) spans.push(...layout.cycle);
  for (const size of closingBands(count - spans.length, layout)) {
    spans.push(...layout.bands[size]);
  }
  return spans;
}

function spanClass(layout: Layout, span: TileSpan): string {
  const col = layout.col[span.cols];
  const row = layout.row[span.rows];
  if (!col || !row) throw new Error(`unmapped tile span ${span.cols}x${span.rows}`);
  return `${col} ${row}`;
}

/**
 * Plan the whole mosaic at once: the closing shapes depend on how many tiles
 * there are, so spans cannot be decided per tile in isolation.
 */
export function planTiles(count: number): TilePlacement[] {
  const base = planFor(count, BASE);
  const md = planFor(count, MD);
  const lg = planFor(count, LG);

  return Array.from({ length: count }, (_, i) => ({
    className: [spanClass(BASE, base[i]), spanClass(MD, md[i]), spanClass(LG, lg[i])].join(' '),
    prominent: lg[i].cols >= 4 && lg[i].rows >= 4,
  }));
}
