import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Matrix4, TorusGeometry } from 'three';
import type { V3 } from '../sim/solid';
import type { Batch } from './kit';
import { frame, Spot } from './ship-outside-parts';
import { room, type Paint, type Signs } from './ship-outside-paint';

const LONG = 7.4, HALF = LONG / 2;
/** Outline of an enclosed lifeboat: how wide it is, how deep its keel lies and how high its roof, along t from -1 (stern) to 1 (bow). */
const wide = (t: number) => 1.24 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), t > 0 ? 2.6 : 4.5)), 0.62), deep = (t: number) => 1.12 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 5)), 0.6), high = (t: number) => (t > 0 ? 1.22 - 0.5 * t * t : 1.22 - 0.12 * t * t) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 7)), 0.5);
/** A point of the skin; `a` goes from the keel (0) over the side (0.5) to the roof (1). */
function skin(t: number, a: number, side: number): V3 {
  const w = wide(t);
  if (a < 0.5) { const k = a * 2; return [side * w * Math.pow(Math.sin(k * Math.PI / 2), 0.8), -deep(t) * Math.pow(Math.cos(k * Math.PI / 2), 0.9), t * HALF]; }
  const k = Math.min(1, (a - 0.5) * 2); return [side * w * (0.96 - 0.04 * k) * Math.pow(Math.max(0, Math.cos(k * Math.PI / 2)), 0.55), 0.1 + high(t) * Math.pow(Math.sin(k * Math.PI / 2), 0.75), t * HALF];
}
function shell(): BufferGeometry {
  const p: number[] = [], index: number[] = [], N = 30, A = 11, row = A * 2 + 1;
  for (let n = 0; n <= N; n++) { const u = -1 + (2 * n) / N, t = Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.7)); for (let k = -A; k <= A; k++) p.push(...skin(t, 1 - Math.abs(k) / A, Math.sign(k) || 1)); }
  // The section starts at the keel on one side and ends there on the other.
  for (let n = 0; n < N; n++) for (let k = 0; k + 1 < row; k++) { const a = n * row + k, b = a + row; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

/** Enclosed lifeboats in their davits, high over the side decks. */
export function boats(paint: Paint, signs: Signs, b: Batch) {
  const { orange, white, steel, dark, glass, chain } = paint, hull = shell(), y = 14.05, z = 57.6;
  for (const s of [-1, 1]) {
    // The boat's own X points away from the ship.
    const o = new Spot(b, paint, [s * 8.75, y, z], 0), at = (t: number, a: number, side: number, out = 0): V3 => { const q = skin(t, a, side); return [q[0] + side * out, q[1], q[2]]; };
    o.put(orange, hull);
    // Fender, keel, skids and the wheel tower.
    for (const side of [-1, 1]) {
      let last = at(-0.99, 0.5, side); for (let n = 1; n <= 16; n++) { const next = at(-0.99 + (1.98 * n) / 16, 0.5, side); o.rod(dark, last, next, 0.075, 6); last = next; }
      for (let n = 0; n < 7; n++) { const t = -0.8 + n * 0.23, q = at(t, 0.47, side, 0.03), r = at(t + 0.23, 0.47, side, 0.03); b.cable(white, o.to(q), o.to(r), 0.014, 0.26, 4); }
      for (const t of [-0.5, -0.24, 0.02, 0.28, 0.54]) { const q = at(t, 0.655, side); o.put(dark, frame(0.46, 0.24, 0, 0.05, 0.09), [q[0] - side * 0.02, q[1], q[2]], new Matrix4().makeRotationY(side * Math.PI / 2 - side * (t > 0.4 ? 0.22 : 0)).multiply(new Matrix4().makeRotationX(-0.16))); }
      const q = at(-0.02, 0.36, side, 0.02); o.put(signs.material, signs.words(s > 0 ? 'IRON TIDE 1' : 'IRON TIDE 2', 0.24, 1.7, '#f0ece0'), [q[0] + side * 0.07, q[1] - 0.05, q[2] + 0.4], new Matrix4().makeRotationY(side * Math.PI / 2).multiply(new Matrix4().makeRotationX(0.32)));
      o.box(white, [0.03, 0.05, 4.6], [side * 1.235, 0.14, 0]);
    }
    // Reflecting tape over the roof, a side hatch and a roof hatch.
    for (const t of [-0.12, 0.42]) for (const side of [-1, 1]) for (let k = 0; k < 7; k++) o.beam(white, at(t, 0.56 + k * 0.063, side, 0.004), at(t, 0.56 + (k + 1) * 0.063, side, 0.004), 0.07, 0.025);
    for (const side of [-1, 1]) { const q = at(0.15, 0.6, side); o.put(orange, frame(0.62, 0.72, 0.05, 0.05, 0.12), [q[0] - side * 0.05, 0.5, q[2]], new Matrix4().makeRotationY(side * Math.PI / 2).multiply(new Matrix4().makeRotationX(-0.12))); }
    o.box(orange, [0.7, 0.1, 0.7], [0, 1.33, 1.2]);
    let keel = skin(-0.93, 0, 1); for (let n = 1; n <= 10; n++) { const next = skin(-0.93 + 0.19 * n, 0, 1); o.beam(orange, [0, keel[1] - 0.05, keel[2]], [0, next[1] - 0.05, next[2]], 0.1, 0.16); keel = next; }
    o.box(orange, [1.15, 0.5, 1.2], [0, 1.42, -1.95]).put(glass, room(new BoxGeometry(1.19, 0.26, 1.04), 7), [0, 1.48, -1.95]).put(glass, room(new BoxGeometry(0.98, 0.26, 1.24), 7), [0, 1.48, -1.95]).box(orange, [1.25, 0.07, 1.3], [0, 1.69, -1.95]); for (const X of [-0.58, 0.58]) for (const Z of [-2.55, -1.95, -1.35]) o.box(orange, [0.07, 0.4, 0.07], [X, 1.48, Z]);
    o.put(steel, new TorusGeometry(0.27, 0.035, 6, 16), [0, -0.62, -HALF - 0.02]).put(steel, new CylinderGeometry(0.21, 0.21, 0.03, 8), [0, -0.62, -HALF], new Matrix4().makeRotationX(Math.PI / 2)).box(white, [0.04, 0.5, 0.26], [0, -0.6, -HALF - 0.24]);
    o.rod(steel, [0.35, 1.2, 0.2], [0.35, 1.28, 2], 0.018, 5).rod(steel, [-0.35, 1.2, 0.2], [-0.35, 1.28, 2], 0.018, 5);
    // Davits: a frame on the wall, an arm that reaches over the boat, falls and blocks.
    for (const Z of [-2.75, 2.65]) {
      const inn = -s * 1.72, p = (x: number, h: number): V3 => [s * (x - 8.75), h - y, Z], arm: V3[] = [p(7.12, 12.65), p(7.16, 15.6), p(7.35, 16.35), p(7.85, 16.72), p(8.75, 16.62)];
      for (let n = 0; n + 1 < arm.length; n++) o.beam(white, arm[n]!, arm[n + 1]!, 0.24, 0.3); for (const q of arm.slice(1, 4)) o.box(white, [0.24, 0.24, 0.25], q);
      o.beam(white, p(7.1, 14.2), p(7.9, 16.6), 0.1); o.box(steel, [0.1, 0.6, 0.55], [inn + s * 0.04, -1.2, Z]).box(steel, [0.1, 0.5, 0.55], [inn + s * 0.04, 1.4, Z]);
      o.put(steel, new CylinderGeometry(0.17, 0.17, 0.12, 12), p(8.75, 16.42), new Matrix4().makeRotationX(Math.PI / 2)).box(dark, [0.16, 0.26, 0.2], p(8.75, 15.86)); for (const d of [-0.07, 0.07]) o.rod(dark, [d, 16.4 - y, Z], [d, 15.9 - y, Z], 0.014, 5);
      o.rod(steel, p(8.75, 15.75), [0, high(Z / HALF) + 0.05, Z], 0.04, 6).box(dark, [0.34, 0.12, 0.34], [0, high(Z / HALF) + 0.08, Z]);
      // Chocks that hold it off the wall.
      o.beam(dark, p(7.1, 13.3), p(7.62, 13.35), 0.16);
    }
    o.rod(chain, [0, 16.75 - y, -2.75], [0, 16.75 - y, 2.65], 0.035, 6);
    // Winch on the wall between the davits.
    o.box(steel, [0.14, 0.7, 1.1], [-s * 1.7, 2.1, 0]).put(dark, new CylinderGeometry(0.2, 0.2, 0.8, 12), [-s * 1.5, 2.1, 0], new Matrix4().makeRotationX(Math.PI / 2));
  }
}
