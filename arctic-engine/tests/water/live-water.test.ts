import { float } from 'three/tsl';
import type { StorageTexture } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { LiveWater, type LiveOptions } from '../../water/live-water.ts';

const options: LiveOptions = { size: 64, cell: 0.2, run: 4, bodies: 2, open: () => float(1), touch: ({ much }) => ({ height: much, hold: much, foam: much, air: much }), reach: { middle: 0, along: 2, aside: 2 }, lead: 0, shaped: [4, 6] };
describe('live water', () => {
  it('refuses what it cannot work out', () => { expect(() => new LiveWater({ ...options, size: 60 })).toThrow(/multiple of 8/); expect(() => new LiveWater({ ...options, run: 20 })).toThrow(/too fast/); });
  it('gives back all of its pictures, each time it is opened', () => {
    for (let round = 0; round < 2; round++) { const w = new LiveWater(options), own = Object.values(w).filter((v): v is StorageTexture => !!(v as { isTexture?: boolean } | null)?.isTexture); expect(own).toHaveLength(3); let gone = 0; for (const t of own) t.addEventListener('dispose', () => { gone++; }); w.dispose(); expect(gone).toBe(3); }
  });
});
