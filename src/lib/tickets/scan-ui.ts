import type { ScanResult } from '@prisma/client';

/**
 * Fraction of the shorter side that the scanner actually reads. It matches the
 * on-screen reticle, so staff aim at a target that means something, and
 * decoding a smaller region is markedly faster than decoding the whole frame.
 */
export const SCAN_CROP_FRACTION = 0.72;

export type CropRect = { x: number; y: number; width: number; height: number };

/** The centred square the decoder samples out of a camera frame. */
export function centeredCrop(width: number, height: number): CropRect {
  const side = Math.max(1, Math.floor(Math.min(width, height) * SCAN_CROP_FRACTION));
  return {
    x: Math.floor((width - side) / 2),
    y: Math.floor((height - side) / 2),
    width: side,
    height: side,
  };
}

/**
 * How long a result stays on screen before the camera resumes. A valid ticket
 * clears itself so the queue keeps moving; anything else waits for a person,
 * because it needs one.
 */
export function holdMsForResult(result: string): number | null {
  return result === 'VALID' ? 1800 : null;
}

/**
 * Whether a scan outcome should read as success, warning, or refusal. Kept
 * separate from the component so it can be unit tested and so the Android and
 * web scanners can be checked against the same table.
 */
export type ScanTone = 'success' | 'warning' | 'danger';

export function toneForResult(result: string): ScanTone {
  switch (result as ScanResult) {
    case 'VALID':
      return 'success';
    case 'ALREADY_USED':
      return 'warning';
    default:
      return 'danger';
  }
}
