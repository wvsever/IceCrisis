import { float, vec4 } from 'three/tsl';
import type { ComputeNode, StorageTexture } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { LiveWater, type LiveOptions, type Worker } from '../../water/live-water.ts';

const options: LiveOptions = { size: 64, cell: 0.2, run: 4, bodies: 2, open: () => float(1), touch: ({ much }) => ({ height: much, hold: much, foam: much, air: much }), reach: { middle: 0, along: 2, aside: 2 }, lead: 0, shaped: [4, 6] };
describe('live water', () => {
  it('refuses what it cannot work out', () => { expect(() => new LiveWater({ ...options, size: 60 })).toThrow(/multiple of 8/); expect(() => new LiveWater({ ...options, run: 20 })).toThrow(/too fast/); });
  it('gives back all of its pictures, each time it is opened', () => {
    for (let round = 0; round < 2; round++) { const w = new LiveWater(options), own = Object.values(w).filter((v): v is StorageTexture => !!(v as { isTexture?: boolean } | null)?.isTexture); expect(own).toHaveLength(3); let gone = 0; for (const t of own) t.addEventListener('dispose', () => { gone++; }); w.dispose(); expect(gone).toBe(3); }
  });
  it('wants to know which water is open, in one way', () => { const { open, ...rest } = options, coast = () => vec4(1, 0, 0, 0); expect(() => new LiveWater(rest)).toThrow(/open or coast/); expect(() => new LiveWater({ ...options, coast })).toThrow(/open or coast/); void open; });
  it('takes the steps that the game counts, and looks for the coast once for all of them', () => {
    const { open, bodies, touch, reach, ...rest } = options, w = new LiveWater({ ...rest, coast: () => vec4(1, 0, 0, 0), stir: ({ coast }) => ({ height: coast.y, speed: float(0), foam: float(0) }) }), named = Object.entries(w.programs), done: string[] = []; void [open, bodies, touch, reach];
    const worker = { compute: (n: unknown) => { done.push(named.find(([, node]) => node === n as ComputeNode)![0]); } } as unknown as Worker;
    w.centre(3, 4); w.advance(worker, 2); w.advance(worker); w.show(worker); w.advance(worker, 0);
    expect(done).toEqual(['coast', 'first', 'second', 'first', 'second', 'coast', 'first', 'second', 'show']); w.dispose();
  });
});
