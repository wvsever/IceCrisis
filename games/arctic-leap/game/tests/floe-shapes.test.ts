import type { Mesh } from 'three';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, test } from 'vitest';
import { SnowLevel } from '../src/rendering/snow-level';
import { JUMP, RECOVERY } from '../src/simulation/constants';
import { floePose, outOfReach, toLocal, type Floe } from '../src/simulation/course';
import { edgeInfo, FLOE_MODELS, FLOE_SHAPES, ICE_EDGE } from '../src/simulation/shapes';
import { FLOE_RADIUS } from '../src/world/decoration';
import { readShape } from './model-files.mjs';

/** Sides of all triangles of the model where they cut the water, and the height and size of its bounds. */
async function measure(id: string) {
  const { scene } = await new GLTFLoader().parseAsync(readShape(`${id}.glb`).buffer, '');
  scene.updateMatrixWorld(true);
  let radius = 0;
  const cuts: [Vector3, Vector3][] = [], low = new Vector3(Infinity, Infinity, Infinity), high = low.clone().negate();
  scene.traverse((o) => {
    const { geometry, isMesh } = o as Mesh;
    if (!isMesh) return;
    const at = geometry.attributes.position!, index = geometry.index!;
    const corners = Array.from({ length: at.count }, (_, i) => new Vector3().fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld));
    for (const p of corners) { low.min(p); high.max(p); radius = Math.max(radius, Math.hypot(p.x, p.z)); }
    for (let i = 0; i < index.count; i += 3) {
      const t = [0, 1, 2].map((k) => corners[index.getX(i + k)]!), cut: Vector3[] = [];
      t.forEach((p, k) => { const q = t[(k + 1) % 3]!; if (p.y < 0 !== q.y < 0) cut.push(p.clone().lerp(q, p.y / (p.y - q.y))); });
      if (cut.length === 2) cuts.push([cut[0]!, cut[1]!]);
    }
  });
  const waterline = (angle: number) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    let reach = 0;
    for (const [p, q] of cuts) {
      const a = p.z * c - p.x * s, b = q.z * c - q.x * s;
      if (a < 0 !== b < 0) { const m = p.clone().lerp(q, a / (a - b)); reach = Math.max(reach, m.x * c + m.z * s); }
    }
    return reach;
  };
  return { scene, waterline, size: high.sub(low), radius };
}

describe.each(FLOE_MODELS)('%s: the numbers of the rules are those of the ice that one sees', (id) => {
  const { outline, top, box, dimensions } = FLOE_SHAPES[id], ice = measure(id);

  test('size and waterline', async () => {
    const { size, waterline, radius } = await ice;
    expect(radius).toBeLessThan(FLOE_RADIUS[id]);
    size.toArray().forEach((v, i) => expect(v).toBeCloseTo(dimensions[i]!, 2));
    ICE_EDGE[id].forEach((reach, i, all) => expect(Math.abs(waterline((i / all.length) * 2 * Math.PI) - reach), `direction ${i}`).toBeLessThan(0.03));
  });

  test('the outline is convex, lies inside the factory box and never far over open water', async () => {
    const { waterline } = await ice, { center, size } = box;
    expect(top).toBeCloseTo(center[1] + size[1] / 2, 3);
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]!, c = outline[(i + 2) % outline.length]!;
      expect((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)).toBeGreaterThan(0);
      expect(Math.abs(a.x - center[0])).toBeLessThanOrEqual(size[0] / 2 + 0.002);
      expect(Math.abs(a.z - center[2])).toBeLessThanOrEqual(size[2] / 2 + 0.002);
      for (let f = 0; f < 1; f += 0.1) {
        const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
        // A bear at the edge has at least its inner paws over ice, and one that swims beside the edge is not inside the ice.
        const over = Math.hypot(x, z) - waterline(Math.atan2(z, x));
        expect(over).toBeLessThan(0.17);
        expect(-over).toBeLessThan(RECOVERY.bodyClearance + 0.1);
      }
    });
  });

  test('the snow inside the outline is flat enough for the paws', async () => {
    const level = new SnowLevel((await ice).scene);
    let places = 0, odd = 0, sum = 0;
    for (let x = -3.2; x < 3.2; x += 0.08) for (let z = -3.2; z < 3.2; z += 0.08) {
      if (edgeInfo(outline, x, z).inset < 0.1) continue;
      const above = level.at(x, z)! - top;
      places++; sum += above;
      // Cracks are up to 9 cm deep. Paws follow the snow within 6 cm.
      if (Math.abs(above) > 0.06) odd++;
      expect(above).toBeGreaterThan(-0.15);
      expect(above).toBeLessThan(0.1);
    }
    expect(places * 0.08 ** 2).toBeGreaterThan(10);
    expect(odd / places).toBeLessThan(0.08);
    expect(Math.abs(sum / places)).toBeLessThan(0.04);
  });

  test('there is room to land in the middle, at the height of the other floes', () => {
    expect(edgeInfo(outline, 0, 0).inset).toBeGreaterThan(4 * JUMP.uncertainMargin);
    expect(top).toBeGreaterThan(0.24);
    expect(top).toBeLessThan(0.29);
  });
});

describe('ice out of reach', () => {
  test('a floe that is called out of reach is one that nobody could touch at any time', () => {
    const still = { amplitude: 0, rate: 1, phase: 0 }, margin = JUMP.edgeForgiveness + 1;
    for (const model of Object.keys(FLOE_SHAPES) as (keyof typeof FLOE_SHAPES)[]) for (const amplitude of [0, 0.4]) {
      const floe: Floe = { id: 0, model, anchor: { x: 7, z: -3 }, heading: 0.3, driftX: { amplitude, rate: 0.2, phase: 1 }, driftZ: { amplitude: -amplitude, rate: 0.3, phase: 2 }, turn: { ...still, amplitude: 0.3 } };
      let out = 0;
      for (let way = 0; way < 360; way += 3) for (let far = 0; far < 12; far += 0.1) {
        const x = 7 + Math.sin(way * Math.PI / 180) * far, z = -3 + Math.cos(way * Math.PI / 180) * far;
        if (!outOfReach(floe, x, z, margin)) continue; out++;
        for (let t = 0; t < 40; t += 8) { const local = toLocal(floePose(floe, t), x, z); expect(edgeInfo(FLOE_SHAPES[model].outline, local.x, local.z).inset).toBeLessThan(-JUMP.edgeForgiveness - 0.5); }
      }
      expect(out).toBeGreaterThan(0);
    }
  });
});
