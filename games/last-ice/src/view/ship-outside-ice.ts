import { BufferGeometry, Euler, Float32BufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from 'three';
import type { V3 } from '../sim/solid';
import type { Batch } from './kit';
import { room0, S0, S1, skin, spotAt } from './ship-outside-hull';
import type { Paint } from './ship-outside-paint';
import type { Stage } from './stage';
import { chunk, icicle, plate, rough } from './terrain';

const { max, min, sin, cos, sign, PI } = Math, UP = new Vector3(0, 1, 0);

/** Puts places that lie near each other one after the other. `runs`: how many there are in each group, so that a group that is hidden or far away can be drawn as such. */
export function gathered(places: readonly Matrix4[], size = 4): { order: Matrix4[]; runs: number[] } {
  const cells = new Map<string, Matrix4[]>(); for (const m of places) { const e = m.elements, key = [e[12]!, e[13]!, e[14]!].map((c) => Math.floor(c / size)).join(), cell = cells.get(key); if (cell) cell.push(m); else cells.set(key, [m]); }
  const all = [...cells.values()]; return { order: all.flat(), runs: all.map((c) => c.length) };
}
/** Icicles, collected from everywhere and drawn with one call for each part of the ship. */
export class Icicles {
  private readonly places = new Map<string, Matrix4[]>();
  private seed = 41;
  luck() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  /** One icicle; `long` in metres. */
  add(at: V3, long: number, thick = 1) {
    const w = (0.07 + long * 0.13) * thick * (0.8 + this.luck() * 0.5), key = `${Math.floor((at[2] + 12) / 30)},${at[1] > 12 ? 1 : 0}`, m = new Matrix4().compose(new Vector3(at[0], at[1] + 0.015, at[2]), new Quaternion().setFromEuler(new Euler((this.luck() - 0.5) * 0.08, this.luck() * 6.3, 0.03 + (this.luck() - 0.5) * 0.08)), new Vector3(w, long, w));
    const list = this.places.get(key); if (list) list.push(m); else this.places.set(key, [m]);
  }
  /** Icicles along an edge, in groups: a few long ones among many short. `many` to the metre. */
  hang(from: V3, to: V3, long = 0.4, many = 7) {
    const a = new Vector3(...from), d = new Vector3(...to).sub(a), l = d.length(), n = Math.ceil(l * many);
    for (let k = 0; k < n; k++) { const t = (k + this.luck()) / n, p = a.clone().addScaledVector(d, t), group = rough(p.x * 1.9 + p.y, p.y, p.z * 1.9); if (group < 0.4 + this.luck() * 0.14) continue; this.add(p.toArray(), long * (0.12 + (group - 0.35) * 1.5 * this.luck() ** 1.6 + 0.1 * this.luck())); }
  }
  /** Icicles under a bar along her side. */
  side(from: number, to: number, y: number, side: number, out: number, long = 0.4, many = 6) { const step = 0.8; for (let s = from; s < to; s += step) this.hang(skin(s, y, side, out, true), skin(min(to, s + step), y, side, out, true), long, many); }
  build(stage: Stage, m: Material) {
    const g = icicle(6, 6); for (const list of this.places.values()) { const mesh = new InstancedMesh(g, m, list.length), { order, runs } = gathered(list); order.forEach((q, n) => mesh.setMatrixAt(n, q)); mesh.userData.runs = runs; mesh.receiveShadow = true; mesh.computeBoundingSphere(); stage.scene.add(mesh); }
  }
}

/** A skin of ice or snow on any surface: `thick` in metres, nothing where it is below zero, and `at` gives the point that far off the surface. */
export function patch(b: Batch, m: Material, u: [number, number, number], v: [number, number, number], at: (u: number, v: number, out: number) => V3, thick: (u: number, v: number) => number, flip = false) {
  const nu = max(1, Math.ceil((u[1] - u[0]) / u[2])), nv = max(1, Math.ceil((v[1] - v[0]) / v[2])), p: number[] = [], h: number[] = [], index: number[] = [], w = nv + 1;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const a = u[0] + ((u[1] - u[0]) * i) / nu, c = v[0] + ((v[1] - v[0]) * j) / nv, t = thick(a, c); h.push(t); p.push(...at(a, c, max(t, -0.06))); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * w + j, c = a + w; if (max(h[a]!, h[a + 1]!, h[c]!, h[c + 1]!) <= 0) continue; if (flip) index.push(a, c, a + 1, a + 1, c, c + 1); else index.push(a, a + 1, c, a + 1, c + 1, c); }
  if (!index.length) return; const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals(); b.put(m, g);
}

/** Snow that lies along a ledge: rounded, uneven, and hanging over a little. The line is the middle of the ledge. */
export function lip(b: Batch, m: Material, from: V3, to: V3, wide: number, high: number, bare = 0.34) {
  const a = new Vector3(...from), d = new Vector3(...to).sub(a), l = d.length(); if (l < 0.05) return; d.divideScalar(l); const across = new Vector3().crossVectors(d, UP).normalize(), n = max(2, Math.ceil(l / 0.16)), w = 8, p: number[] = [], h: number[] = [], index: number[] = [];
  for (let k = 0; k <= n; k++) { const q = a.clone().addScaledVector(d, (l * k) / n), r = rough(q.x * 1.3 + q.y * 3, q.y, q.z * 1.3), t = max(0, min(1, (r - bare) * 3.4)) * min(1, min(k, n - k) / 1.5 + 0.02); h.push(t); for (let j = 0; j < w; j++) { const c = (j / (w - 1)) * PI, o = -cos(c) * wide * 0.5 * (0.82 + 0.4 * r) * (0.4 + 0.6 * t), y = sin(c) ** 0.7 * high * t * (0.6 + 0.8 * r) - (j === 0 || j === w - 1 ? 0.012 * t + 0.004 : 0); p.push(q.x + across.x * o, q.y + y, q.z + across.z * o); } }
  for (let k = 0; k < n; k++) if (h[k]! + h[k + 1]! > 0) for (let j = 0; j + 1 < w; j++) { const c = k * w + j, e = c + w; index.push(c, c + 1, e, c + 1, e + 1, e); }
  if (!index.length) return; const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals(); b.put(m, g);
}
/** Snow heaped on a flat top, thinning out towards its edges. */
export function cap(b: Batch, m: Material, min0: V3, max0: V3, high: number, bare = 0.3) {
  const [x0, y, z0] = min0, [x1, , z1] = max0; patch(b, m, [x0, x1, 0.18], [z0, z1, 0.18], (x, z, o) => [x, y + o, z], (x, z) => { const e = min(x - x0, x1 - x, z - z0, z1 - z); return (rough(x * 1.1, y, z * 1.1) - bare) * high * 2 * min(1, e / 0.16 + 0.05) - 0.004; });
}

/** Where she lies in the frozen sea: ice frozen to her belt, broken slabs pushed up against her, plates that slid over each other. */
export function meeting(paint: Paint, b: Batch, drops: Icicles) {
  const { crust, slab } = paint;
  for (const side of [1, -1]) {
    // Each side has its own shapes, but they meet at the stem and in the middle of the stern.
    const both = (s: number, f: (side: number) => number) => { const k = min(1, max(0, (s - S0) / 2.5), max(0, (S1 - s) / 2.5)); return k >= 1 ? f(side) : f(0) * (1 - k) + f(side) * k; };
    // How high the ice reaches: higher at the bow, in tongues.
    const top = (s: number) => both(s, (d) => 0.16 + 1.5 * max(0, rough(s * 0.55 + d * 31, 1, 7) - 0.3) ** 1.2 + (s < 1 ? 0.55 + 0.7 * rough(s * 0.9, 3, d * 5) : 0) + 0.35 * rough(s * 3.1, d * 4, 2) ** 2);
    const thick = (s: number, y: number) => { const t = top(s), k = 1 - y / t, most = room0(s, y); return most * max(-0.5, min(1, k * 3.2)) * (k < 0 ? 0.6 : 0.4 + 0.85 * both(s, (d) => rough(s * 2.2, y * 2.6, d * 9))) + 0.03 * sin(y * 17 + rough(s, 1, 1) * 12) * max(0, min(1, k * 2)) - 0.012; };
    for (let s = S0; s < S1; s += 8) patch(b, crust, [s, min(S1, s + 8), 0.11], [-0.05, 2.7, 0.09], (u, y, o) => skin(u, y, side, min(o, room0(u, y))), thick, side < 0);
    // Spray has frozen under the strake: curtains that end in ragged tongues, thicker where they started. None where the two sides would make a face.
    for (let s = S0 + 3.2; s < S1; s += 10) patch(b, crust, [s, min(S1, s + 10), 0.07], [1.7, 3.9, 0.07], (u, y, o) => skin(u, y, side, o), (u, y) => { const w = rough(u * 0.7 + side * 12, 2, 4) - 0.2 * max(0, 1 - (u - S0 - 3.2) / 1.5) - 0.2 * max(0, 1 - (S1 - u) / 1.5), reach = max(0, w - (u < 1 ? 0.42 : 0.5)) * (u < 1 ? 5 : 4) * (0.35 + 0.9 * rough(u * 5.5, 1, side)), k = 1 - (3.88 - y) / max(0.05, reach); return y > 3.88 ? -0.05 : 0.1 * max(-0.6, min(1, k * 2.4)) * (k < 0 ? 0.5 : 0.22 + 1.1 * rough(u * 8, y * 0.7, side)) - 0.004; }, side < 0);
    // Slabs that stand against her side. What would stand in her way goes into the plating instead.
    const v = new Vector3(), h = (n: number, k: number) => { const q = sin(n * 45.233 + k * 91.7 + side * 5) * 43758.5453; return q - Math.floor(q); };
    for (let n = 0; n < 150; n++) {
      const bow = n < 44, s = bow ? S0 + 0.3 + h(n, 1) * 13 : 2 + h(n, 1) * 84, w = 0.45 + h(n, 2) ** 1.5 * (bow ? 1.3 : 1), t = 0.1 + h(n, 3) * 0.14, g = plate([w, t, w * (0.55 + h(n, 4) * 0.6)], n + side * 60, 0.16), o = spotAt(b, paint, s, 0, side), back = o.matrix.clone().invert();
      g.rotateY(h(n, 5) * 6.3); g.rotateX(1 + h(n, 6) * 0.75); g.rotateZ((h(n, 7) - 0.5) * 1.1); g.translate(0, w * (0.1 + h(n, 8) * 0.22), 0.02 + (bow ? h(n, 9) * 0.2 : 0));
      const p = g.attributes.position!; for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); const y = max(0, v.y), f = new Vector3(...skin(s, y, side, room0(s, y) + 0.03, true)).applyMatrix4(back).z; v.z = min(v.z, f - 0.05 * rough(v.x * 4 + n, v.y * 4, 1)); p.setXYZ(k, v.x, v.y, v.z); } g.computeVertexNormals(); o.put(slab, g);
    }
    // Thin plates that lie flat on the ice around her: she walks over them.
    for (let n = 0; n < 130; n++) { const s = S0 + h(n, 11) * 99, w = 0.3 + h(n, 12) ** 2 * 1.3, off = 0.1 + h(n, 13) ** 1.7 * 1.5, q = skin(s, 0, side, off + room0(s, 0) * 0.5, true); b.put(slab, plate([w, 0.1, w * (0.5 + h(n, 14) * 0.5)], n * 3 + side, 0.16), new Matrix4().compose(new Vector3(q[0], -0.012 + h(n, 16) * 0.012, q[2]), new Quaternion().setFromEuler(new Euler((h(n, 17) - 0.5) * 0.03, h(n, 15) * 6.3, (h(n, 18) - 0.5) * 0.03)), new Vector3(1, 1, 1))); }
    // Crumbs in the corner between ice and steel.
    const bit = chunk(6, 0); for (let n = 0; n < 420; n++) { const s = S0 + h(n, 21) * 99, z = 0.05 + h(n, 22) ** 3 * 0.26, q = skin(s, z * 0.2, side, room0(s, 0) + 0.05 - z * 0.45 + h(n, 23) ** 3 * 0.1, true); b.put(slab, bit, new Matrix4().compose(new Vector3(...q), new Quaternion().setFromEuler(new Euler(n, n * 2.1, n * 3.7)), new Vector3(z, z * 0.6, z))); }
    // Water from the outlets has frozen into columns.
    for (const z of [9, 28, 47, 66]) {
      patch(b, crust, [z - 1.5, z + 1.5, 0.05], [0, 3.86, 0.05], (u, y, o) => skin(u, y, side, min(o, 0.15), true), (u, y) => { const d = 3.9 - y, c = z + (rough(1, y * 0.8, z) - 0.5) * 0.5 * min(1, d), w = 0.12 + d * 0.12 + 0.35 * max(0, 1.1 - y) ** 2 + 0.34 * (rough(z + sign(u - z) * 5, y * 2.3, 3) - 0.4) * min(1, d), k = 1 - Math.abs((u - c) / w) ** 1.6, cord = rough(u * 7, y * 0.5, z); return max(-0.05, 0.13 * k + (cord - 0.5) * 0.16 * min(1, d)) + 0.02 * sin(y * 9 + cord * 9) * max(0, k); }, side < 0);
      for (let n = 0; n < 12; n++) { const s = z + (drops.luck() - 0.5) * 0.9; drops.add(skin(s, 3.6 - drops.luck() * 1.6, side, 0.08, true), 0.3 + drops.luck() * 0.8, 0.8); }
    }
    drops.side(S0, 1, 3.85, side, 0.03, 0.9, 7); drops.side(0.8, 74.8, 3.86, side, 0.07, 0.62, 6); drops.side(1.6, 74.6, 6.49, side, 0.05, 0.34, 4); drops.side(S0, 84, 8.65, side, 0.05, 0.42, 5);
  }
}
