import { describe, expect, it } from 'vitest';
import { TILE_CYCLE, isHeroTile, tileSpan } from '@/components/shows/tileLayout';

// The mosaic relies on `grid-flow-row-dense`: tiles of mixed footprints are
// packed into the first slot that fits. That only looks right if the span
// pattern actually tiles each breakpoint's column count — a bad span leaves
// visible white holes in the grid. These tests replay CSS grid's dense
// placement over the real class strings to catch that.

const BREAKPOINTS = [
  { prefix: '', columns: 2 },
  { prefix: 'md:', columns: 4 },
  { prefix: 'lg:', columns: 9 },
] as const;

function spanAt(index: number, prefix: string): { cols: number; rows: number } {
  const tokens = tileSpan(index).split(/\s+/);
  const read = (axis: 'col' | 'row') => {
    const token = tokens.find((t) => t.startsWith(`${prefix}${axis}-span-`));
    if (!token) throw new Error(`missing ${prefix}${axis}-span on tile ${index}`);
    return Number(token.slice(`${prefix}${axis}-span-`.length));
  };
  return { cols: read('col'), rows: read('row') };
}

/** Dense row-flow placement: first free rectangle, scanning top-left first. */
function packDense(count: number, columns: number, prefix: string): boolean[][] {
  const grid: boolean[][] = [];
  const cellFree = (row: number, col: number) => !(grid[row]?.[col] ?? false);
  const ensureRow = (row: number) => {
    while (grid.length <= row) grid.push(new Array<boolean>(columns).fill(false));
  };

  for (let i = 0; i < count; i += 1) {
    const { cols, rows } = spanAt(i, prefix);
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
  it('exposes one span entry per position in the cycle', () => {
    const spans = new Set(Array.from({ length: TILE_CYCLE }, (_, i) => tileSpan(i)));
    expect(spans.size).toBeGreaterThan(1);
    // The pattern repeats, so tile N and tile N + cycle look the same.
    expect(tileSpan(0)).toBe(tileSpan(TILE_CYCLE));
    expect(tileSpan(3)).toBe(tileSpan(TILE_CYCLE + 3));
  });

  it('opens every block with a hero tile and nothing else', () => {
    expect(isHeroTile(0)).toBe(true);
    expect(isHeroTile(TILE_CYCLE)).toBe(true);
    for (let i = 1; i < TILE_CYCLE; i += 1) expect(isHeroTile(i)).toBe(false);
  });

  for (const { prefix, columns } of BREAKPOINTS) {
    const label = prefix || 'base';

    it(`never spans wider than the ${label} grid (${columns} columns)`, () => {
      for (let i = 0; i < TILE_CYCLE; i += 1) {
        expect(spanAt(i, prefix).cols).toBeLessThanOrEqual(columns);
      }
    });

    it(`packs without holes at ${label}`, () => {
      const grid = packDense(TILE_CYCLE * 3, columns, prefix);

      for (let col = 0; col < columns; col += 1) {
        const rows = grid.map((row) => row[col]);
        const lastFilled = rows.lastIndexOf(true);
        // Every cell above the column's last tile must be covered; a `false`
        // in between is a hole dense flow could not backfill.
        for (let row = 0; row < lastFilled; row += 1) {
          expect(`${label} r${row} c${col}: ${rows[row]}`).toBe(`${label} r${row} c${col}: true`);
        }
      }
    });
  }

  it('reproduces the reference block on the 9-column grid', () => {
    // 4x4 hero, 3x3, two stacked 2x2, a 3x3, three 2x2 and two wide banners —
    // exactly 81 cells, so one block fills a 9x9 region.
    const area = Array.from({ length: TILE_CYCLE }, (_, i) => {
      const { cols, rows } = spanAt(i, 'lg:');
      return cols * rows;
    }).reduce((sum, n) => sum + n, 0);

    expect(area).toBe(81);
    expect(packDense(TILE_CYCLE, 9, 'lg:')).toHaveLength(9);
  });
});
