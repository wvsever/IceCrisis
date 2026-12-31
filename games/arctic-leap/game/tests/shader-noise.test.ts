import { describe, expect, it } from 'vitest';
import { vec2 } from 'three/tsl';
import { fractalNoise2D, MAX_NOISE_OCTAVES, NOISE_PERIOD } from '../../../../arctic-engine/tsl/value-noise.ts';

describe('procedural noise graph budget', () => {
  it('rejects invalid topology rather than expanding an unbounded graph', () => {
    for (const n of [-1, 0, 1.5, MAX_NOISE_OCTAVES + 1, NaN, Infinity]) {
      expect(() => fractalNoise2D(vec2(0, 0), n)).toThrow('octave count');
    }
    for (let n = 1; n <= MAX_NOISE_OCTAVES; n++) {
      expect(() => fractalNoise2D(vec2(0, 0), n)).not.toThrow();
    }
    expect(NOISE_PERIOD).toBe(251);
  });
});
