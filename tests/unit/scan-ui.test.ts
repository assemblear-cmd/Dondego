import { describe, expect, it } from 'vitest';
import {
  SCAN_CROP_FRACTION,
  centeredCrop,
  holdMsForResult,
  toneForResult,
} from '@/lib/tickets/scan-ui';

describe('scanner crop', () => {
  it('samples a centred square off the shorter side', () => {
    const crop = centeredCrop(1280, 720);
    expect(crop.width).toBe(crop.height);
    expect(crop.width).toBe(Math.floor(720 * SCAN_CROP_FRACTION));
    // Equal margins left and right, so the square sits under the reticle.
    expect(crop.x).toBe(Math.floor((1280 - crop.width) / 2));
    expect(1280 - (crop.x + crop.width)).toBe(1280 - crop.width - crop.x);
  });

  it('stays inside the frame in portrait too', () => {
    const crop = centeredCrop(720, 1280);
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.y).toBeGreaterThanOrEqual(0);
    expect(crop.x + crop.width).toBeLessThanOrEqual(720);
    expect(crop.y + crop.height).toBeLessThanOrEqual(1280);
  });

  it('never produces a zero-sized crop', () => {
    // A frame can be 0x0 for a beat while the camera starts up.
    for (const [w, h] of [[0, 0], [1, 1], [2, 480]]) {
      const crop = centeredCrop(w, h);
      expect(crop.width).toBeGreaterThan(0);
      expect(crop.height).toBeGreaterThan(0);
    }
  });
});

describe('scan result presentation', () => {
  it('only a valid ticket clears itself', () => {
    expect(holdMsForResult('VALID')).toBeGreaterThan(0);
    // Everything else needs a person, so it waits for one.
    for (const result of ['ALREADY_USED', 'INVALID', 'EXPIRED', 'NO_ACCESS', 'EVENT_MISMATCH']) {
      expect(holdMsForResult(result)).toBeNull();
    }
  });

  it('maps results onto three tones', () => {
    expect(toneForResult('VALID')).toBe('success');
    expect(toneForResult('ALREADY_USED')).toBe('warning');
    for (const result of ['INVALID', 'CANCELLED', 'REFUNDED', 'EXPIRED', 'EVENT_MISMATCH', 'NO_ACCESS']) {
      expect(toneForResult(result)).toBe('danger');
    }
  });

  it('treats an unrecognised result as a refusal', () => {
    // A result the client does not know must never read as "let them in".
    expect(toneForResult('SOMETHING_NEW')).toBe('danger');
    expect(holdMsForResult('SOMETHING_NEW')).toBeNull();
  });
});
