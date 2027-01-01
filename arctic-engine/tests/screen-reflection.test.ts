import { describe, expect, it } from 'vitest';
import { validateScreenReflection } from '../picture/screen-reflection.ts';

const settings = { distance: 20, bias: 0.04, thickness: 0.15, steps: 32 };

describe('screen-space reflection settings', () => {
  it('accepts a bounded view-space ray', () => {
    expect(() => validateScreenReflection(settings)).not.toThrow();
    expect(() => validateScreenReflection({ ...settings, steps: 64 })).not.toThrow();
  });

  it('rejects invalid lengths, bias, thickness and dispatch cost', () => {
    for (const patch of [
      { distance: NaN }, { distance: 0.01 }, { distance: Infinity },
      { bias: 0 }, { bias: -1 }, { thickness: 0 }, { thickness: 21 },
      { steps: 0 }, { steps: 65 }, { steps: 4.5 }, { steps: Infinity },
    ]) {
      expect(() => validateScreenReflection({ ...settings, ...patch })).toThrow(RangeError);
    }
  });
});
