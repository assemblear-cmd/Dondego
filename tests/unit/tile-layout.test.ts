import { describe, expect, it } from 'vitest';
import { planTiles } from '@/components/shows/tileLayout';

// The mosaic relies on `grid-flow-row-dense`: tiles of mixed footprints are
// packed into the first slot that fits. That only looks right if the planned
// spans actually tile each breakpoint's column count for the exact number of
// events on the page — otherwise the last block ends ragged and leaves white
// holes on the right. These tests replay CSS grid's dense placement over the
// real class strings to guard that, for every plausible tile count.

const BREAKPOINTS = [
  { prefix: '', columns: 2 },
  { prefix: 'md:', columns: 4 },
  { prefix: 'lg:', columns: 9 },
] as const;

function spanAt(className: string, prefix: string): { cols: number; rows: number } {
  const tokens = className.split(/\s+/);
  const read = (axis: 'col' | 'row') => {
    const token = tokens.find((t) => t.startsWith(`${prefix}${axis}-span-`));
    if (!token) throw new Error(`missing ${prefix}${axis}-span in "${className}"`);
    return Number(token.slice(`${prefix}${axis}-span-`.length));
  };
  return { cols: read('col'), rows: read('row') };
}

/** Dense row-flow placement: first free rectangle, scanning top-left first. */
function packDense(classNames: string[], columns: number, prefix: string): boolean[][] {
  const grid: boolean[][] = [];
  const cellFree = (row: number, col: number) => !(grid[row]?.[col] ?? false);
  const ensureRow = (row: number) => {
    while (grid.length <= row) grid.push(new Array<boolean>(columns).fill(false));
  };

  for (const className of classNames) {
    const { cols, rows } = spanAt(className, prefix);
    for (let row = 0; ; row += 1) {
      ensureRow(row + rows - 1);
      let placed = false;
      for (let col = 0; col + cols <= columns; col += 1) {
        let fits = true;
        for (let r = row; r < row + rows && fits; r += 1) {
          for (let c = col; c < col + cols; c += 1) {
            if (!cellFree(r, c)) {
              fits = false;
              break;
            }
          }
        }
        if (!fits) continue;
        for (let r = row; r < row + rows; r += 1) {
          for (let c = col; c < col + cols; c += 1) grid[r][c] = true;
        }
        placed = true;
        break;
      }
      if (placed) break;
    }
  }

  return grid;
}

describe('poster mosaic layout', () => {
  it('plans one placement per tile', () => {
    expect(planTiles(0)).toEqual([]);
    expect(planTiles(1)).toHaveLength(1);
    expect(planTiles(37)).toHaveLength(37);
  });

  it('opens a full block with a hero and closes without one', () => {
    const block = planTiles(10);
    expect(block[0].prominent).toBe(true);
    expect(block.slice(1).every((tile) => !tile.prominent)).toBe(true);

    // A short page is all closing bands, so nothing is blown up to hero size.
    expect(planTiles(3).some((tile) => tile.prominent)).toBe(false);

    // …except the eight-tile close, which is the block minus its banners and
    // keeps the hero. That is the homepage mosaic's size.
    expect(planTiles(8)[0].prominent).toBe(true);
  });

  it('starts every tenth tile as a new hero', () => {
    const plan = planTiles(30);
    expect(plan.map((tile, i) => (tile.prominent ? i : -1)).filter((i) => i >= 0)).toEqual([
      0, 10, 20,
    ]);
  });

  for (const { prefix, columns } of BREAKPOINTS) {
    const label = prefix || 'base';

    it(`fills the ${label} grid (${columns} columns) solid for any tile count`, () => {
      for (let count = 1; count <= 40; count += 1) {
        const classNames = planTiles(count).map((tile) => tile.className);

        for (const className of classNames) {
          expect(spanAt(className, prefix).cols).toBeLessThanOrEqual(columns);
        }

        const grid = packDense(classNames, columns, prefix);
        const filled = grid.flat().filter(Boolean).length;

        // Every cell of every row is covered: no hole inside the mosaic, and
        // no ragged tail at the bottom right.
        expect(`${label} n=${count}: ${filled}/${grid.length * columns}`).toBe(
          `${label} n=${count}: ${grid.length * columns}/${grid.length * columns}`
        );
      }
    });
  }

  it('reproduces the reference block on the 9-column grid', () => {
    // 4x4 hero, 3x3, two stacked 2x2, a 3x3, three 2x2 and two wide banners —
    // exactly 81 cells, so one block fills a 9x9 region.
    const classNames = planTiles(10).map((tile) => tile.className);
    expect(classNames.map((c) => spanAt(c, 'lg:'))).toEqual([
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
    ]);
    expect(packDense(classNames, 9, 'lg:')).toHaveLength(9);
  });
});
