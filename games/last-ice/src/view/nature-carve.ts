import { BufferAttribute, BufferGeometry, CylinderGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { V3 } from '../sim/solid';
import { chance } from './nature-relief';
import { chunk, rough, wornBox } from './terrain';

const UP = new Vector3(0, 1, 0), step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Sole and four toes of a paw, one unit wide: middle, half sizes, turn. */
const PADS: readonly (readonly [number, number, number, number, number])[] = [[0, -0.16, 0.5, 0.36, 0], [-0.6, 0.42, 0.14, 0.21, 0.4], [-0.22, 0.7, 0.16, 0.24, 0.12], [0.22, 0.7, 0.16, 0.24, -0.12], [0.6, 0.42, 0.14, 0.21, -0.4]];
/** 0 outside the sign of the paw, 1 on the bottom of the carving. */
export function paw(x: number, y: number): number {
  let most = 0;
  for (const [cx, cy, a, b, t] of PADS) { const c = Math.cos(t), s = Math.sin(t), dx = x - cx, dy = y - cy, u = (dx * c + dy * s) / a, v = (dy * c - dx * s) / b, e = cx === 0 ? 2.5 : 2; most = Math.max(most, 1 - step(0.8, 1.08, (Math.abs(u) ** e + Math.abs(v + (cx === 0 ? 0.22 * (1 - u * u) - 0.1 : 0)) ** e) ** (1 / e))); }
  return most;
}

/** A block with the paw cut into its two large sides; frost has settled in the hollow. `at`: height of the sign from the middle, `k`: its size. */
export function carved(size: V3, wear: number, seed: number, at: number, k: number, deep: number, cell = 0.05): BufferGeometry {
  const g = wornBox(size, wear, seed, cell), p = g.attributes.position!, air = new Float32Array(p.count * 3), flat = size[2] / 2 - wear * 1.2;
  for (let n = 0; n < p.count; n++) {
    const x = p.getX(n), y = p.getY(n), z = p.getZ(n); if (Math.abs(z) < flat) continue;
    const cut = paw(x / k, (y - at) / k) * (0.82 + 0.3 * rough(x * 7, y * 7, z)); if (cut <= 0) continue;
    p.setZ(n, z - Math.sign(z) * deep * cut); air[n * 3 + 1] = cut; air[n * 3 + 2] = cut * (0.75 + 0.5 * rough(x * 5 + 3, y * 5, z));
  }
  g.setAttribute('air', new BufferAttribute(air, 3)); g.computeVertexNormals(); return g;
}

/** A stone that the ice has carried and people or bears have set upright: narrower at the top, leaning, with a carved paw. */
export function menhir(seed: number): BufferGeometry {
  const g = carved([1.04, 1.95, 0.46], 0.24, seed, 0.12, 0.33, 0.05, 0.035), p = g.attributes.position!;
  for (let n = 0; n < p.count; n++) { const x = p.getX(n), y = p.getY(n), z = p.getZ(n), t = (y + 0.97) / 1.95, near = Math.abs(x) < 0.34 && y > -0.15 && y < 0.55 ? 0 : 1, k = 1 - 0.2 * t * t; p.setXYZ(n, x * k + (rough(y * 1.7 + seed, 1, 4) - 0.5) * 0.12 + (rough(x * 2, y * 2.4, seed) - 0.5) * 0.05 * near, y + (t > 0.8 ? x * 0.16 : 0) + (rough(x * 3 + seed, 7, 1) - 0.5) * 0.08 * t, z * (1.12 - 0.16 * t) + (rough(x * 2.4, y * 2.2 + seed, 9) - 0.5) * 0.06 * near); }
  g.computeVertexNormals(); return g;
}

/** The altar: an old block of ice with a carved rim, broken in places, and three bowls for the hearts. Stands on its origin. */
export const BOWLS = 0.52;
export function altar(): BufferGeometry {
  const around = 120, profile: [number, number][] = [[1.34, -0.04], [1.32, 0.06], [1.22, 0.13], [1.2, 0.2], [1.04, 0.27], [0.95, 0.36], [0.9, 0.48], [0.88, 0.6], [0.9, 0.7], [0.96, 0.78], [1.06, 0.83], [1.1, 0.87], [1.1, 0.93], [1.09, 0.99], [1.05, 1.035], [0.99, 1.05]];
  for (let n = 1; n <= 26; n++) profile.push([0.99 * (1 - n / 26), 1.05]);
  const points: number[] = [], air: number[] = [], index: number[] = [], rows = profile.length;
  profile.forEach(([r, y], row) => { for (let k = 0; k < around; k++) {
    const a = (k / around) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), top = row > 14, side = !top;
    // Flutes on the waist; the rim is chipped by age.
    const flute = side && y > 0.25 && y < 0.8 ? 0.055 * Math.abs(Math.sin(a * 9)) * step(0.25, 0.42, y) * step(0.8, 0.66, y) : 0, chip = side ? Math.max(0, rough(c * 5 + 3, y * 3, s * 5) - 0.56) * (y > 0.8 || y < 0.2 ? 1.3 : 0.4) : 0;
    const q = r - flute - chip * 0.6 + (side ? (rough(c * 2.2, y * 2, s * 2.2) - 0.5) * 0.09 : 0), x = c * q, z = s * q; let h = y + (top || y > 1 ? (rough(x * 2.5 + 9, 1, z * 2.5) - 0.5) * 0.035 : 0), hidden = flute * 5, snow = 0;
    if (top || y > 1) for (let n = 0; n < 3; n++) { const d = Math.hypot(x - Math.sin(n * 2.094) * BOWLS, z - Math.cos(n * 2.094) * BOWLS); h += 0.03 * Math.exp(-(((d - 0.29) / 0.045) ** 2)) - 0.13 * (1 - step(0.02, 0.27, d)); hidden = Math.max(hidden, 0.5 * (1 - step(0.1, 0.27, d))); snow = Math.max(snow, step(0.36, 0.55, d)); }
    points.push(x, h, z); air.push(hidden, 0, top && snow > 0.99 ? 0.2 : 0);
  } });
  for (let r = 0; r + 1 < rows; r++) for (let k = 0; k < around; k++) { const a = r * around + k, b = r * around + (k + 1) % around, c = a + around, d = b + around; index.push(a, c, b, b, c, d); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.setAttribute('air', new BufferAttribute(new Float32Array(air), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

/** Old clear ice that has grown out of the floor: a few thick, uneven prisms with broken tips, and rubble at their feet. */
export function shards(seed: number): BufferGeometry {
  const random = chance(seed * 977 + 5), parts: BufferGeometry[] = [], count = 3 + Math.floor(random() * 3);
  for (let n = 0; n < count; n++) {
    const tall = n ? 0.4 + random() * 0.6 : 1.15 + random() * 0.5, wide = (n ? 0.13 : 0.2) + tall * 0.07 + random() * 0.05, sides = 5 + Math.floor(random() * 3), rows = [0, 0.3, 0.62, 0.84, 1], g = new CylinderGeometry(1, 1, 1, sides, 4), p = g.attributes.position!;
    const turn = Array.from({ length: sides }, () => 0.7 + random() * 0.5), cutX = (random() - 0.5) * 1.3, cutZ = (random() - 0.5) * 1.3, bend = (random() - 0.5) * 0.12;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k), t = p.getY(k) + 0.5, row = Math.round(t * 4), side = Math.round((Math.atan2(x, z) / (Math.PI * 2)) * sides + sides) % sides, taper = [1.12, 1, 0.86, 0.66, 0.3][row]!, r = Math.hypot(x, z) < 0.01 ? 0 : wide * taper * turn[side]! * (row === 3 && side % 2 ? 1.12 : 1), a = (side / sides) * Math.PI * 2 + (turn[side]! - 0.95) * 0.4;
      const px = Math.sin(a) * r + bend * t * t, pz = Math.cos(a) * r * 0.72; p.setXYZ(k, px, rows[row]! * tall + (row === 4 ? (px * cutX + pz * cutZ) * 1.6 : 0) - 0.1, pz);
    }
    const a = n * 2.3 + random(), out = n ? 0.16 + random() * 0.2 : 0, m = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(UP, new Vector3(Math.sin(a) * out * 1.7, 1, Math.cos(a) * out * 1.7).normalize())).setPosition(Math.sin(a) * out, 0, Math.cos(a) * out);
    const f = g.toNonIndexed(); f.computeVertexNormals(); parts.push(f.applyMatrix4(m));
  }
  for (let n = 0; n < 7; n++) { const s = 0.1 + random() * 0.24, a = random() * 6.3, r = 0.3 + random() * 0.35; const c = chunk(n + seed, 1); parts.push((c.index ? c.toNonIndexed() : c).applyMatrix4(new Matrix4().makeRotationY(a).scale(new Vector3(s, s * 0.7, s)).setPosition(Math.sin(a) * r, s * 0.12, Math.cos(a) * r))); }
  return mergeGeometries(parts.map((g) => { for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name); return g; }));
}

/** Water that froze while it ran down a wall: ribs that grow together, thick at the top and again at the foot. Hangs from its origin, faces +Z, stays within 0.14 m of the wall. */
export function flowstone(wide: number, high: number, seed: number): BufferGeometry {
  const random = chance(seed * 313 + 11), across = Math.ceil(wide / 0.034), down = Math.ceil(high / 0.12), points: number[] = [], index: number[] = [];
  // Thick columns in the middle, thinner and shorter ones toward the sides; between them the wall shows.
  const ribs = Array.from({ length: Math.ceil(wide * 4.2) }, () => { const x = (random() + random() - 1) * wide * 0.5, mid = 1 - Math.abs(x) / (wide * 0.5); return { x, r: 0.09 + random() * 0.1 + mid * 0.09, top: (1 - mid) * random() * 0.35, end: 0.25 + mid * 0.7 + random() * 0.45, sway: random() * 6, taper: 0.35 + random() * 0.4 }; });
  for (let j = 0; j <= down; j++) for (let i = 0; i <= across; i++) {
    const x = (i / across - 0.5) * wide, t = j / down, y = -t * high; let z = -0.6;
    for (const b of ribs) {
      if (t < b.top) continue; const s = (t - b.top) / (b.end - b.top), whole = b.end >= 1, k = whole ? 1 - 0.35 * Math.min(1, s) + Math.exp(-(1 - t) * high * 2) * 0.9 : Math.max(0, 1 - s) ** b.taper; if (k <= 0) continue;
      const r = b.r * k * Math.sqrt(Math.max(0, Math.min(1, ((t - b.top) * high) / 0.45))) * (1 + 0.1 * Math.sin(y * 7 + b.sway) + 0.06 * Math.sin(y * 17 + b.sway * 2)), d = x - b.x - Math.sin(y * 0.8 + b.sway) * 0.07; if (Math.abs(d) < r) { const out = Math.sqrt(r * r - d * d) * 1.15 - 0.14, h = Math.max(0, 1 - Math.abs(z - out) / 0.09); z = Math.max(z, out) + (z > -0.5 ? h * h * 0.02 : 0); }
    }
    points.push(x, y, Math.min(0.14, z));
  }
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) { const a = j * (across + 1) + i, b = a + across + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

/** A tuft of frost feathers, one unit wide. */
export function frostFlower(): BufferGeometry {
  const random = chance(41), points: number[] = [];
  for (let n = 0; n < 11; n++) { const a = n * 2.4 + random(), l = 0.3 + random() * 0.25, up = 0.25 + random() * 0.5, c = Math.cos(a), s = Math.sin(a), w = 0.05 + random() * 0.03;
    points.push(-s * w, 0, c * w, s * w, 0, -c * w, c * l * 0.7 - s * w * 1.4, up * 0.7, s * l * 0.7 + c * w * 1.4, s * w, 0, -c * w, c * l, up, s * l, c * l * 0.7 - s * w * 1.4, up * 0.7, s * l * 0.7 + c * w * 1.4); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.computeVertexNormals(); return g;
}

/** A pebble of clear ice, licked smooth by water, with shallow cups. */
export function pebble(radius: number, base: BufferGeometry): BufferGeometry {
  base.deleteAttribute('uv'); base.deleteAttribute('normal'); const g = mergeVertices(base, 1e-4), p = g.attributes.position!, v = new Vector3();
  for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n).normalize(); let cut = 0; for (let k = 0; k < 9; k++) { const a = k * 2.4, y = 1 - (k + 0.5) / 4.5, r = Math.sqrt(Math.max(0, 1 - y * y)); cut = Math.max(cut, v.x * Math.cos(a) * r + v.y * y + v.z * Math.sin(a) * r - 0.86); } const q = radius * (1 - cut * 0.9 + (rough(v.x * 4, v.y * 4, v.z * 4) - 0.5) * 0.1); p.setXYZ(n, v.x * q, v.y * q * (v.y < 0 ? 1.45 : 1.2), v.z * q * 0.84); }
  g.computeVertexNormals(); return g;
}
