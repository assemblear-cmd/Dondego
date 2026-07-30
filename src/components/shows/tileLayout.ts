// Layout primitives for the afisha-style poster mosaic (dondego.es/barcelona).
//
// The reference grid is an edge-to-edge masonry with 4px gutters, square
// corners and tiles of four different footprints: one big hero, a couple of
// "portrait" tiles, a run of small squares and a pair of wide banners at the
// bottom of each block. Reproducing that rhythm means fixed column/row spans
// rather than a uniform card grid, so the pattern lives here as literal
// Tailwind class strings (the JIT compiler only sees classes it can read in
// the source, so these can never be built by string interpolation).
//
// Three column counts, each with its own repeating cycle. Every cycle tiles
// its column count exactly, so with `grid-flow-row-dense` the mosaic never
// leaves a hole:
//
//   <md   2 columns, cycle of 5 — one full-width tile, then singles
//   md    4 columns, cycle of 5 — half-width hero, then singles
//   lg+   9 columns, cycle of 10 — the reference block (a 9x9 region)
//
// The lg cycle mirrors the screenshot one-for-one: 4x4 hero, 3x3 beside it,
// two 2x2 stacked on the right, a 3x3 under the second column, three 2x2
// along the bottom, then two wide banners (4x3 + 5x3) closing the block.
const TILE_SPANS = [
  'col-span-2 row-span-2 md:col-span-2 md:row-span-3 lg:col-span-4 lg:row-span-4',
  'col-span-1 row-span-2 md:col-span-1 md:row-span-2 lg:col-span-3 lg:row-span-3',
  'col-span-1 row-span-2 md:col-span-1 md:row-span-2 lg:col-span-2 lg:row-span-2',
  'col-span-1 row-span-2 md:col-span-1 md:row-span-2 lg:col-span-2 lg:row-span-2',
  'col-span-1 row-span-2 md:col-span-1 md:row-span-2 lg:col-span-3 lg:row-span-3',
  'col-span-2 row-span-2 md:col-span-2 md:row-span-3 lg:col-span-2 lg:row-span-2',
  'col-span-1 row-span-2 md:col-span-1 md:row-span-2 lg:col-span-2 lg:row-span-2',
  'col-span-1 row-span-2 md:col-span-1 md:row-span-2 lg:col-span-2 lg:row-span-2',
  'col-span-1 row-span-2 md:col-span-1 md:row-span-2 lg:col-span-4 lg:row-span-3',
  'col-span-1 row-span-2 md:col-span-1 md:row-span-2 lg:col-span-5 lg:row-span-3',
] as const;

/** Number of tiles after which the mosaic pattern repeats. */
export const TILE_CYCLE = TILE_SPANS.length;

/**
 * Row heights track the column width so tiles keep the reference's ~1.35
 * landscape proportion at every breakpoint; the `min()` caps them once the
 * container stops growing.
 */
export const TILE_GRID_CLASS =
  'grid auto-rows-[17vw] grid-flow-row-dense grid-cols-2 gap-1 md:auto-rows-[min(9vw,5.5rem)] md:grid-cols-4 lg:auto-rows-[min(7.4vw,7.5rem)] lg:grid-cols-9';

/** Tailwind span classes for the tile at `index` in the mosaic. */
export function tileSpan(index: number): string {
  return TILE_SPANS[index % TILE_CYCLE];
}

/**
 * Whether the tile at `index` is a hero (the 4x4 opener of a block). Heroes
 * carry the larger title size in the reference.
 */
export function isHeroTile(index: number): boolean {
  return index % TILE_CYCLE === 0;
}
