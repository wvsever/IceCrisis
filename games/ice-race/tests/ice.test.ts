import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { COLLAPSES } from '../src/sim/calving.ts';
import { bank, LENGTH, nearest, pointAt } from '../src/sim/pack-ice.ts';
import { brokenGlacier, FOOT_LONG, footAt, rubble, tunnel } from '../src/view/glacier.ts';

const { stay, slabs } = brokenGlacier((await new GLTFLoader().parseAsync(new Uint8Array(readFileSync(new URL('../public/ice/glacier-wall.glb', import.meta.url))).buffer, '')).scene);
type Shape = typeof stay;
describe('ice', () => {
  it('fits the glacier to the shore and to the parts that the rules bring down', () => {
    // Numbers of the Arctic Factory's tool for this wall, metres along the foot. Another course needs another wall.
    expect(FOOT_LONG).toBeCloseTo(133.17, 0);
    for (const [n, wanted] of [[25.55, 68.61], [80.7, 105.6]].entries()) for (const end of [0, 1]) expect(footAt(COLLAPSES[n]!.part[end]! * LENGTH)).toBeCloseTo(wanted[end]!, 0);
  });
  it('leaves no gap in the glacier, before a part comes down and after it', () => {
    const shown = (g: Shape) => new Mesh(g, new MeshBasicMaterial({ side: DoubleSide })), rest = shown(stay), ray = new Raycaster(), gaps: string[] = [];
    slabs.forEach(({ front, scar }, n) => {
      const [a, b] = COLLAPSES[n]!.part;
      for (const [when, part] of [['before', front], ['after', scar]] as const) for (let i = -2; i <= 42; i++) for (const y of [1, 3, 5, 7]) {
        const s = (a + ((b - a) * i) / 40) * LENGTH, p = pointAt(s, 0); ray.set(new Vector3(p.x, y, p.z), new Vector3(p.tz, 0, -p.tx));
        // Ice, and not far behind the foot.
        const far = (ray.intersectObjects([rest, shown(part)])[0]?.distance ?? Infinity) - bank(s, -1).edge - 3.7; if (far > 15) gaps.push(`${when} ${n}: ${i}/40, ${y} m high, ${far.toFixed(1)} m`);
      }
    });
    expect(gaps).toEqual([]);
  }, 30_000);
  it('has separate triangles, sound numbers and a depth for every corner', () => {
    for (const g of [stay, tunnel(), ...slabs.flatMap((s) => [s.front, s.scar])]) {
      expect(g.index).toBeNull(); expect(g.attributes.deep!.count).toBe(g.attributes.position!.count);
      for (const a of Object.values(g.attributes)) expect((a.array as Float32Array).every(Number.isFinite)).toBe(true);
    }
  });
  it('keeps glacier, tunnel and rubble out of the channel', () => {
    for (const g of [stay, tunnel(), ...slabs.flatMap((s) => [s.front, s.scar])]) {
      const p = g.attributes.position!; let least = Infinity;
      for (let n = 0; n < p.count; n++) { if (p.getY(n) > 5 || p.getY(n) < -0.5) continue; const at = nearest(p.getX(n), p.getZ(n)); least = Math.min(least, at.far - bank(at.s, at.side).edge); }
      expect(least).toBeGreaterThan(-0.6);
    }
    for (const m of rubble(() => 0)) { const x = m.elements[12]!, z = m.elements[14]!, at = nearest(x, z); expect(at.far - bank(at.s, at.side).edge).toBeGreaterThan(0.8); }
    expect(LENGTH).toBeGreaterThan(0);
  });
});
