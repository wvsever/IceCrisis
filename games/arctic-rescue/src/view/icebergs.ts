/** Icebergs on the open sea: few, far apart, and no two of a kind. All stand well away from the ice that bears walk on, with walls that nobody would take for a way up. */
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import type { Models } from '../../../../arctic-engine/client/assets.ts';
import type { Stage } from '../../../../arctic-engine/client/stage.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { creased, hash, remnant, smooth, value } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { NOISE } from '../../../../arctic-engine/tsl/noise.ts';
import { roll } from './coast.ts';

/** Peaks that the sea has worn, x, z, size and turn. The model is 23 metres long and 10 high. */
const PEAKS = [[-132, 128, 2.9, 1.2], [-64, 474, 4.6, 2.9], [106, -88, 1.3, 1.9]] as const;
/** Domes that have rolled over, x, z, metres high, turn and shape. */
const DOMES = [[124, 34, 13, 0.6, 3], [166, 436, 34, 2.4, 7]] as const;

/** A piece of an ice shelf, as it broke off: a level top under snow, and walls of twenty metres all around, which lean, as it lies askew in the water. */
function table(long: number, wide: number, high: number) {
  const N = 170, UP = 14, TOP = 8, W = UP + 1 + TOP, at: number[] = [], deep: number[] = [], index: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), x0 = long * Math.sign(c) * Math.abs(c) ** 0.62, z0 = wide * Math.sign(s) * Math.abs(s) ** 0.7, own = Math.floor(i / 5 + 0.7 * hash(i >> 2, 8)), edge = Math.min(((i / 5) % 1), 1 - ((i / 5) % 1)), rift = hash(own, 5) > 0.6 ? Math.max(0, 1 - edge * 5) : 0;
    const bay = 1 + 0.14 * roll(x0, z0, 30, 41) + 0.05 * roll(x0, z0, 11, 42), level = (x: number, z: number) => high * (1 + x / long * 0.13 - z / wide * 0.09) + 0.9 * roll(x, z, 24, 43);
    for (let j = 0; j < W; j++) {
      const u = Math.min(1, j / UP), k = j <= UP ? 1 : 1 - ((j - UP) / TOP) ** 1.3, back = j <= UP ? 2.6 * hash(own, 6) + 1.9 * hash(own, Math.floor(u * 4 + hash(own, 7)), 9) + rift * 3 * u + 1.6 * smooth(0.13, 0.02, u) + 0.9 * smooth(0.88, 1, u) + value(i * 0.9, j * 0.8, 44) * 0.7 : 4 * hash(own, 6) * k, l = Math.hypot(x0, z0), x = (x0 * bay - (x0 / l) * back) * k, z = (z0 * bay - (z0 / l) * back) * k;
      at.push(x, j <= UP ? -1.5 + (level(x, z) - rift * 2.4 + 1.5) * u : level(x, z) + 0.5, z); deep.push(j <= UP ? rift * 0.8 * u - 0.3 * smooth(0.7, 1, u) : -0.3);
      if (j + 1 < W) { const p = i * W + j, q = ((i + 1) % N) * W + j; index.push(p, p + 1, q, q, p + 1, q + 1); }
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('deep', new BufferAttribute(new Float32Array(deep), 1)); g.setIndex(index); return creased(g, 0.7);
}

export function icebergs(stage: Stage, models: Models) {
  stage.bergs(models, PEAKS);
  const put = (g: BufferGeometry, m: Material, x: number, z: number, turn: number, y = 0) => { const o = new Mesh(g, m); o.position.set(x, y, z); o.rotation.y = turn; o.name = 'iceberg'; o.receiveShadow = true; stage.scenery.add(o); };
  const old = iceMaterial(NOISE, { light: 0xd3e8ef, deep: 0x4a8fb4, glow: 0.08, snow: 1, scale: 0.6, geology: 'glacier' });
  put(table(62, 34, 21), old, 196, 236, 0.55);
  for (const [x, z, high, turn, shape] of DOMES) put(remnant(shape, false, 9).scale(high * 1.25, high, high * 1.1), old, x, z, turn, -high * 0.05);
}
