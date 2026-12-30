import { CatmullRomCurve3, CylinderGeometry, Matrix4, TorusGeometry, TubeGeometry, Vector3, type Material } from 'three';
import type { V3 } from '../sim/solid';
import type { Batch } from './kit';
import { patch } from './ship-outside-ice';
import { wound, type Paint } from './ship-outside-paint';
import { rough } from './terrain';

/** Rope or wire through points, with its strands. */
export function rope(b: Batch, m: Material, points: Vector3[], radius: number, parts = points.length * 4, sides = 8) { const c = new CatmullRomCurve3(points); b.put(m, wound(new TubeGeometry(c, parts, radius, sides), c.getLength(), radius, 'x')); }

/** Containers on deck that never move: their footprint, bottom and top. */
const FREIGHT = [[-8, -5.4, 15, 21, 9, 11.6], [5.4, 8, 26, 32, 9, 11.6], [-2.5, 3.5, 16.5, 19.5, 9, 11.6], [-8, -5.4, 25, 31, 9, 11.6], [-7, -1, 39.2, 42.2, 9, 11.6]] as const;

/** What lies flat on the deck, or lines the hatch: she walks over all of it. */
export function deck(paint: Paint, b: Batch) {
  const { steel, dark, yellow, chain, rubber, hemp, grate, snow, wire } = paint;
  // Hatch: a low rim, guide rails and rungs in the opening.
  for (const s of [-1, 1]) { b.box(steel, [0.26, 0.05, 10.6], [s * 4.17, 9.025, 27]).box(steel, [8.6, 0.05, 0.26], [0, 9.025, 27 + s * 5.17]);
    // A rubber seal in a channel, cleats that press the lid down on it, and rust-proof guide plates.
    b.rod(rubber, [s * 4.06, 9.03, 21.95], [s * 4.06, 9.03, 32.05], 0.028, 8).rod(rubber, [-4.06, 9.03, 27 + s * 5.06], [4.06, 9.03, 27 + s * 5.06], 0.028, 8);
    for (let z = 22.6; z < 32; z += 1.1) b.box(dark, [0.16, 0.045, 0.1], [s * 4.38, 9.026, z]).rod(steel, [s * 4.38, 9.03, z - 0.05], [s * 4.38, 9.03, z + 0.05], 0.03, 8).box(steel, [0.26, 0.03, 0.05], [s * 4.5, 9.03, z]); for (let x = -3.4; x < 3.5; x += 1.13) b.box(dark, [0.1, 0.045, 0.16], [x, 9.026, 27 + s * 5.38]).box(steel, [0.05, 0.03, 0.26], [x, 9.03, 27 + s * 5.5]); b.bolts(steel, [s * 4.2, 9.05, 22.2], [s * 4.2, 9.05, 31.8], 16, [0, 1, 0], 0.03); for (const z of [23.5, 27, 30.5]) b.box(yellow, [0.09, 0.95, 0.22], [s * 3.97, 8.5, z]); for (const x of [-2.4, 0, 2.4]) b.box(yellow, [0.22, 0.95, 0.09], [x, 8.5, 27 + s * 4.97]); }
  // Lashing pots in rows, with a bar across.
  const pots: [number, number][] = []; for (let z = 11.5; z < 45; z += 3) for (const x of [-4.4, -1.5, 1.5, 4.4, 8.3]) if ((Math.abs(x) > 4.3 || z < 21 || z > 33) && !(z > 38.5 && x < 0) && !(z > 16 && z < 20 && Math.abs(x) < 4)) pots.push([x, z]);
  for (const [x, z] of pots) { b.put(steel, new TorusGeometry(0.13, 0.022, 4, 14), new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, 9.01, z)).put(dark, new CylinderGeometry(0.12, 0.12, 0.01, 12), new Matrix4().makeTranslation(x, 9.004, z)).box(steel, [0.24, 0.02, 0.03], [x, 9.014, z]); }
  // Manholes and sounding caps.
  for (const [x, z] of [[-6.8, 12.4], [6.7, 20.5], [2.4, 9.4], [6.8, 37.5], [-7.9, 50], [7.9, 60], [4.5, 73]] as const) { b.put(steel, new CylinderGeometry(0.36, 0.36, 0.035, 20), new Matrix4().makeScale(1, 1, 1.35).setPosition(x, 9.018, z)); for (let k = 0; k < 10; k++) { const a = k * 0.628; b.put(dark, new CylinderGeometry(0.024, 0.024, 0.05, 6), new Matrix4().makeTranslation(x + Math.cos(a) * 0.3, 9.03, z + Math.sin(a) * 0.42)); } }
  // Pipes and cables laid along the edge under flat straps.
  for (const [x, r] of [[8.55, 0.028], [8.45, 0.028], [8.33, 0.02]] as const) b.rod(steel, [x, 9.03, 17], [x, 9.03, 45.5], r, 6); for (let z = 18; z < 45; z += 2.2) b.box(steel, [0.4, 0.02, 0.05], [8.45, 9.05, z]);
  // Anchor chains from their pipes to the lockers, sunk in a channel.
  for (const s of [-1, 1]) {
    const from = new Vector3(s * 3.5, 9.03, -4.4), to = new Vector3(s * 1.6, 9.03, 1.6), d = to.clone().sub(from), n = 34, turn = Math.atan2(d.x, d.z);
    b.put(dark, new CylinderGeometry(0.34, 0.34, 0.02, 18), new Matrix4().makeTranslation(...from.toArray())).put(steel, new TorusGeometry(0.36, 0.05, 6, 20), new Matrix4().makeRotationX(Math.PI / 2).setPosition(from.x, 9.01, from.z)).put(dark, new CylinderGeometry(0.26, 0.26, 0.02, 16), new Matrix4().makeTranslation(...to.toArray())).put(steel, new TorusGeometry(0.28, 0.05, 6, 18), new Matrix4().makeRotationX(Math.PI / 2).setPosition(to.x, 9.01, to.z));
    for (let k = 0; k <= n; k++) { const at = from.clone().lerp(to, k / n), m = new Matrix4().makeRotationY(turn).multiply(new Matrix4().makeRotationZ(k % 2 ? 0.5 : -0.5)).multiply(new Matrix4().makeRotationX(Math.PI / 2)).multiply(new Matrix4().makeScale(0.68, 1.25, 1)).setPosition(at.x, 9.02, at.z); b.put(chain, new TorusGeometry(0.095, 0.03, 5, 10), m); }
  }
  // Mooring ropes in flat coils.
  for (const [x, z, r, turns] of [[-4.6, -1.8, 0.62, 7], [5, -0.6, 0.7, 8], [5.9, 14, 0.55, 6], [-6.2, 35, 0.66, 7], [5.6, 73.6, 0.7, 8], [-5.8, 74, 0.6, 7]] as const) { const p: Vector3[] = []; for (let k = 0; k <= turns * 12; k++) { const a = k * 0.5236, q = 0.12 + ((r - 0.12) * k) / (turns * 12); p.push(new Vector3(x + Math.cos(a) * q, 9.026 + Math.sin(k * 0.9) * 0.003, z + Math.sin(a) * q)); } p.push(new Vector3(x + r + 0.3, 9.028, z + 0.5), new Vector3(x + r + 0.8, 9.028, z + 0.4), new Vector3(x + r + 1.5, 9.028, z + 0.9), new Vector3(x + r + 1.9, 9.028, z + 0.7)); rope(b, hemp, p, 0.028, turns * 26); }

  // Drain channels along both edges, under gratings, with a sump at every scupper.
  for (const s of [-1, 1]) { b.box(dark, [0.26, 0.012, 74], [s * 8.72, 9.008, 38.2]).box(grate, [0.2, 0.02, 74], [s * 8.72, 9.014, 38.2]); for (const o of [-0.12, 0.12]) b.box(steel, [0.03, 0.04, 74], [s * 8.72 + o, 9.02, 38.2]); for (let z = 1.6; z < 75; z += 1.35) b.box(steel, [0.24, 0.024, 0.03], [s * 8.72, 9.018, z]); }
  // Doubler plates at the corners of the freight, with twist locks; rods and turnbuckles cross at its ends.
  for (const [x0, x1, z0, z1, y0, y1] of FREIGHT) {
    for (const x of [x0 + 0.1, x1 - 0.1]) for (const z of [z0 + 0.1, z1 - 0.1]) b.box(steel, [0.46, 0.03, 0.46], [x, y0 + 0.012, z]).box(dark, [0.24, 0.07, 0.24], [x + Math.sign(x - (x0 + x1) / 2) * 0.03, y0 + 0.035, z + Math.sign(z - (z0 + z1) / 2) * 0.03]);
    const long = z1 - z0 > x1 - x0, ends = long ? [z0, z1] : [x0, x1];
    for (const [n, e] of ends.entries()) { const out = n ? 1 : -1, a = long ? x0 : z0, c = long ? x1 : z1, at = (u: number, y: number, o: number): V3 => (long ? [u, y, e + out * o] : [e + out * o, y, u]);
      for (const [u, v] of [[a + 0.12, c - 0.25], [c - 0.12, a + 0.25]] as const) { const o = u < v ? 0.055 : 0.095, m = 0.3, k = (t: number) => at(u + (v - u) * t, y1 - 0.12 + (y0 + 0.04 - y1 + 0.12) * t, o + 0.03 * t); b.rod(steel, k(0), k(1 - m), 0.014, 6).rod(steel, k(1 - m), k(1 - m + 0.04), 0.026, 8); for (const q of [-0.024, 0.024]) { const p = k(1 - m + 0.03), r = k(0.93); b.rod(dark, [p[0] + (long ? q : 0), p[1], p[2] + (long ? 0 : q)], [r[0] + (long ? q : 0), r[1], r[2] + (long ? 0 : q)], 0.009, 5); } b.rod(steel, k(0.92), k(1), 0.016, 6).put(steel, new TorusGeometry(0.05, 0.014, 6, 12), new Matrix4().makeTranslation(...k(1))).box(dark, [0.07, 0.07, 0.07], k(0)); } }
  }
  // Snow has banked up at the foot of the freight and the house, no farther out than a hand.
  const bank = (x0: number, z0: number, x1: number, z1: number, high: number, wide = 0.15) => { const d = new Vector3(x1 - x0, 0, z1 - z0), l = d.length(); d.normalize(); const nx = -d.z, nz = d.x; patch(b, snow, [0, l, 0.14], [0, 1, 0.17], (u, v, o) => [x0 + d.x * u + nx * v * wide, 9 + o, z0 + d.z * u + nz * v * wide], (u, v) => high * (rough((x0 + d.x * u) * 0.9, 1, (z0 + d.z * u) * 0.9) - 0.32) * 2 * (1 - v) ** 1.6 * Math.min(1, u * 3, (l - u) * 3) - 0.004); };
  // The wind blows along X, so most of it lies behind them.
  for (const [x0, x1, z0, z1] of FREIGHT) { bank(x1, z1, x1, z0, 0.62); bank(x0, z0, x0, z1, 0.25); bank(x1, z0, x0, z0, 0.36); bank(x0, z1, x1, z1, 0.36); }
  bank(7, 70, 7, 46, 0.75); bank(-7, 46, -7, 70, 0.3); bank(7, 46, -7, 46, 0.42); bank(-7, 70, 7, 70, 0.4);
  // Hoses and cables that somebody left lying.
  const run = (m: Material, r: number, ...p: [number, number][]) => rope(b, m, p.map(([x, z]) => new Vector3(x, 9 + r, z)), r, p.length * 10);
  run(rubber, 0.026, [-6.6, 45.8], [-6.2, 44.9], [-3.4, 44.5], [-1.8, 43.4], [1.4, 43.7], [3.2, 42.2], [4.4, 40.1], [4, 38], [5.2, 36.4], [7.4, 36.1], [8.4, 35.2]);
  run(rubber, 0.02, [3.9, 46], [4.2, 45], [5.7, 43.9], [6.6, 41], [6.1, 38.4], [7.2, 34], [8.3, 33]); run(rubber, 0.022, [-0.5, 6.4], [-1.1, 7.6], [-2.9, 8.2], [-4.4, 10.4], [-6.2, 10.9], [-8, 9.9]); run(rubber, 0.02, [0.45, 6.3], [1.5, 8.1], [3.2, 9.3], [6.4, 9.1], [8.1, 9.7]);
  run(wire, 0.014, [4.9, 12.2], [3.4, 13.4], [1.2, 13], [-0.4, 14.2], [-3.2, 13.6], [-4.8, 14.4]); run(hemp, 0.02, [6.9, 24.8], [6, 23.6], [6.8, 22.4], [5.7, 21.5], [6.9, 20.9], [7.5, 21.6]);
  for (const [x, z] of [[-7.9, 36], [8.2, 24], [7.9, 46.4]] as const) for (let k = 0; k < 5; k++) b.put(rubber, new TorusGeometry(0.28 - k * 0.045, 0.022, 6, 26), new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, 9.024 + (k % 2) * 0.004, z));
}
