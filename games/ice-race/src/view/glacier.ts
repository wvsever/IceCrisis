/** The front of the glacier, with the parts of it that come down, the rubble at its foot, and the tunnel through a hill of ice. */
import { BufferAttribute, BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLLAPSES } from '../sim/calving.ts';
import { bank, LENGTH, pointAt } from '../sim/pack-ice.ts';
import type { Slab } from './collapse.ts';
import { creased, hash, smooth, value } from '../../../../arctic-engine/ice/ice-shapes.ts';

/** Parts of the lap: the glacier on the left, and the tunnel. */
export const GLACIER = [0.262, 0.412] as const, TUNNEL = [0.694, 0.719] as const;

/** `UP` rows from the foot to the edge and `BACK` rows over the top. `EDGE` is the last row of what comes down. */
const STEP = 0.37, UP = 36, BACK = 10, EDGE = UP + 1, HIGH = 16.5, WIDE = UP + BACK;
interface Point { x: number; y: number; z: number; deep: number }

/** Where one serac ends and the next begins, metres along the glacier. Some stand alone, others are wide walls. */
const GAPS = (() => { const list = [-6], long = (GLACIER[1] - GLACIER[0]) * LENGTH; for (let n = 0; list.at(-1)! < long + 8; n++) list.push(list.at(-1)! + 2.6 + 7.4 * hash(n, 4) ** 1.7); return list; })();
/** Flat and hollow breaks, as where blocks have come off: metres into the ice. */
function breaks(s: number, y: number) {
  const W = 3.1, H = 4.3, i = Math.floor(s / W), j = Math.floor(y / H); let most = -9;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const ds = s - (a + 0.15 + 0.7 * hash(a, b, 11)) * W, dy = y - (b + 0.15 + 0.7 * hash(a, b, 12)) * H;
    most = Math.max(most, hash(a, b, 13) * 1.1 + (hash(a, b, 14) - 0.5) * 0.75 * ds + (hash(a, b, 15) - 0.45) * 0.42 * dy - 0.13 * ds * ds - 0.055 * dy * dy);
  }
  return most;
}

/** The whole front as a sheet of points: up from the foot, over the edge and down again far behind. */
function front() {
  const s0 = GLACIER[0] * LENGTH, long = Math.round(((GLACIER[1] - GLACIER[0]) * LENGTH) / STEP), at: Point[] = [];
  for (let i = 0; i <= long; i++) {
    const end = Math.min(1, Math.min(i, long - i) / (long * 0.17)), rise = Math.sqrt(end * (2 - end)) * (0.8 + 0.3 * value(i * STEP * 0.045, 3));
    for (let j = 0; j <= WIDE; j++) {
      // The points lie a little out of line, so pieces that break off along them have uneven edges. In the crevasses they would cross each other.
      const free = i > 0 && i < long && j > 0 && j < UP && GAPS.every((g) => Math.abs(g - i * STEP) > 2.6) ? 0.5 : 0, m = (i + (hash(i, j, 26) - 0.5) * free) * STEP, s = s0 + m, foot = bank(s, -1).edge + 3.7, u = Math.min(1, (j + (hash(i, j, 27) - 0.5) * free) / UP), over = Math.max(0, (j - UP) / BACK) ** 1.5, face = 1 - smooth(0, 0.5, over);
      // Gaps wander and lean as they go up; the seracs lean with them.
      const c = m + (value(u * 2.4, m * 0.03, 21) - 0.5) * 2.1 + (value(u * 7, m * 0.1, 22) - 0.5) * 0.5; let k = 0; while (GAPS[k + 1]! < c) k++;
      const left = c - GAPS[k]!, right = GAPS[k + 1]! - c, near = Math.min(left, right), gap = left < right ? k : k + 1, wide = GAPS[k + 1]! - GAPS[k]!;
      const own = (n: number, salt: number) => hash(n, salt, 30), join = 0.5 * (1 - smooth(0, 0.7, near)), next = left < right ? k - 1 : k + 1, of = (salt: number) => own(k, salt) * (1 - join) + own(next, salt) * join;
      // One in four has lost its upper part. Narrow ones stand higher.
      const lost = (n: number) => (own(n, 1) < 0.25 ? 0.3 + 0.25 * own(n, 2) : 0), low = lost(k) * (1 - join) + lost(next) * join, tall = 0.86 + 0.26 * of(3) - low;
      // Crevasses: open above, closed below, and not all of them reach the foot.
      const from = own(gap, 4) * 0.55, open = 0.3 + (0.35 + 1.1 * own(gap, 5)) * smooth(from, 1, u), depth = (0.8 + 3.9 * own(gap, 6)) * smooth(from - 0.15, from + 0.3, u) * face, rift = Math.max(0, 1 - near / (open + 0.45)) ** 0.8;
      const round = 1 - smooth(0, Math.min(2.2, wide * 0.45), near), top = Math.max(2.5, HIGH * rise * tall) - round * round * 1.9 * rise + (value(m * 0.5, 7, 23) - 0.5) * 1.1 - Math.abs(left / wide - own(k, 7)) * 2.6 * own(k, 8);
      const crown = smooth(0.8, 1, u), cornice = own(k, 9) > 0.55 ? 1 : 0, y0 = -1 + (top + 1) * u;
      // Metres back from the foot of the wall.
      let out = of(10) * 3 + of(11) * 1.8 * u + rift * depth + ((breaks(m + k * 5, y0) - 0.6) * (1 + 0.6 * of(12)) + breaks((m + 50) * 1.9, y0 * 1.7) * 0.32) * face + (value(m * 0.9, y0 * 0.55, 24) - 0.5) * 0.45 * face;
      // The sea has eaten into the foot, the edge has melted round, and on some the wind has built a lip of snow.
      out += 1.7 * (1 - smooth(0.02, 0.2, u)) + crown * crown * (cornice ? -0.55 : 1.05) * face; out = Math.max(0, out);
      const plateau = HIGH * rise * 0.98 + (value(m * 0.12, over * 6, 25) - 0.5) * 2.2, y = over > 0 ? top + (plateau - top) * smooth(0.02, 0.42, over) * 0.9 + 2.4 * rise * Math.sin(Math.min(1, over * 1.6) * Math.PI) - (plateau + 5) * smooth(0.55, 1, over) : y0;
      const p = pointAt(s, -(foot + out + (1 - rise) * 3 + over * 46));
      at.push({ x: p.x, y, z: p.z, deep: Math.min(1, rift * Math.min(1, depth / 2.2) * 1.15) * face - (1 - rift) * crown * round * 0.8 * face - (over === 0 ? 0.35 * smooth(0.7, 1, u) * (1 - rift) : 0) });
    }
  }
  return { at, long, s0 };
}

/** Joins rows of points, with smooth normals where the ice melted and sharp ones where it broke. */
function sheet(at: readonly Point[], wide: number, long: number, turned = false, angle = 0.8) {
  const place = new Float32Array(at.length * 3), deep = new Float32Array(at.length), index: number[] = [];
  at.forEach((p, n) => { place.set([p.x, p.y, p.z], n * 3); deep[n] = p.deep; });
  for (let i = 0; i < long; i++) for (let j = 0; j < wide; j++) { const a = i * (wide + 1) + j, b = a + wide + 1; index.push(...(turned ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(place, 3)); g.setAttribute('deep', new BufferAttribute(deep, 1)); g.setIndex(index);
  return creased(g, angle);
}
/** Some of the squares of a sheet. They keep the normals of the whole, so no seam shows between the pieces. */
function piece(g: BufferGeometry, wide: number, i0: number, i1: number, j0: number, j1: number) {
  const part = new BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const size = a.itemSize, from = a.array as Float32Array, to = new Float32Array((i1 - i0) * (j1 - j0) * 6 * size);
    for (let i = i0, n = 0; i < i1; i++, n += (j1 - j0) * 6 * size) to.set(from.subarray((i * wide + j0) * 6 * size, (i * wide + j1) * 6 * size), n);
    part.setAttribute(name, new BufferAttribute(to, size));
  }
  return part;
}

/** The glacier in parts: what stays, and for each great collapse the front that comes down and the fresh ice behind it. */
export function brokenGlacier() {
  const { at, long, s0 } = front(), whole = sheet(at, WIDE, long), stay: BufferGeometry[] = [], slabs: Slab[] = []; let from = 0;
  for (const { part: [a, b] } of COLLAPSES) {
    const i0 = Math.round((a * LENGTH - s0) / STEP), i1 = Math.round((b * LENGTH - s0) / STEP), scar: Point[] = [];
    stay.push(piece(whole, WIDE, from, i0, 0, WIDE), piece(whole, WIDE, i0, i1, EDGE, WIDE)); from = i1;
    for (let i = i0; i <= i1; i++) for (let j = 0; j <= EDGE; j++) {
      // A hollow, freshly broken face, deepest in the middle. It meets the old front at both ends, and the top behind the edge, point for point.
      const p = at[i * (WIDE + 1) + j]!, top = at[i * (WIDE + 1) + EDGE]!, u = (i - i0) / (i1 - i0), v = j / EDGE, s = s0 + i * STEP, q = pointAt(s, 0), ends = Math.min(i - i0, i1 - i);
      const back = (1 - v) * (-2.4 + value(s * 0.3, v * 3, 8) * 1.8) + smooth(0, 0.12, v) * (1 - smooth(0.88, 1, v)) * ((breaks(s * 0.8 + 40, v * 13) - 0.5) * 1.5 - Math.sin(v * 3.14) * 1.2), y = -1 + (top.y + 1) * v;
      // Left of the course is along (tz, -tx).
      const k = ends === 0 || j === EDGE ? 0 : Math.max(0.03, smooth(0, 0.2, Math.min(u, 1 - u))), to = [top.x - q.tz * back, y, top.z + q.tx * back] as const;
      scar.push({ x: p.x + (to[0] - p.x) * k, y: p.y + (to[1] - p.y) * k, z: p.z + (to[2] - p.z) * k, deep: 0.25 * k + p.deep * (1 - k) });
    }
    slabs.push({ front: piece(whole, WIDE, i0, i1, 0, EDGE), scar: sheet(scar, EDGE, i1 - i0) });
  }
  stay.push(piece(whole, WIDE, from, long, 0, WIDE));
  return { stay: mergeGeometries(stay)!, slabs };
}

/** Blocks that lie at the foot, in fans below the seracs that lost their top. `ground` is the height of the snow. */
export function rubble(ground: (x: number, z: number) => number) {
  const list: Matrix4[] = [], s0 = GLACIER[0] * LENGTH, long = (GLACIER[1] - GLACIER[0]) * LENGTH; let seed = 43; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lay = (m: number, out: number, size: number) => {
    const s = s0 + m, p = pointAt(s, -(bank(s, -1).edge + out)); if (m < 4 || m > long - 4) return;
    list.push(new Matrix4().compose(new Vector3(p.x, ground(p.x, p.z) + size * 0.12, p.z), new Quaternion().setFromAxisAngle(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), random() * 6.3), new Vector3(size * (0.8 + random() * 0.6), size * (0.6 + random() * 0.5), size * (0.8 + random() * 0.5))));
  };
  for (let k = 0; k + 1 < GAPS.length; k++) {
    const lost = hash(k, 1, 30) < 0.25, wide = GAPS[k + 1]! - GAPS[k]!, mid = (GAPS[k]! + GAPS[k + 1]!) / 2;
    for (let n = lost ? 26 : 3; n > 0; n--) { const far = random(); lay(mid + (random() + random() - 1) * wide * (lost ? 0.9 : 0.5), 5 - far * (lost ? 3.4 : 1.6), (lost ? 0.35 + random() ** 3 * 2.3 : 0.3 + random() ** 2 * 0.8) * (1.15 - far * 0.45)); }
  }
  return list;
}

/** A hill of ice that the channel runs through. */
export function tunnel() {
  const N = 52, M = 60, s0 = TUNNEL[0] * LENGTH, s1 = TUNNEL[1] * LENGTH, arch = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v)), outer: Point[] = [], inner: Point[] = [];
  // The arch is drawn from an angle. These angles lie so that the points are evenly far apart along it. Near the middle and at both ends a small
  // turn is a large step, so they are looked up in finer steps there.
  const angles = (() => {
    const K = 900, all = Array.from({ length: K + 1 }, (_, k) => { const w = (k / K) * 2 - 1, t = 1 - (1 - Math.abs(w)) ** 4; return Math.acos(-Math.sign(w) * t * t); }), at = (k: number) => [17 * arch(-Math.cos(all[k]!)), 11 * Math.sqrt(Math.sin(all[k]!))] as const, run = [0];
    for (let k = 1; k <= K; k++) { const [x, y] = at(k), [u, v] = at(k - 1); run.push(run[k - 1]! + Math.hypot(x - u, y - v)); }
    return Array.from({ length: M + 1 }, (_, j) => (j === M ? Math.PI : all[run.findIndex((l) => l >= (run[K]! * j) / M - 1e-9)]!));
  })();
  const add = (list: Point[], i: number, j: number, skin: number) => {
    const s = s0 + ((s1 - s0) * i) / N, a = angles[j]!, even = (j / M) * Math.PI, side = -Math.cos(a) < 0 ? -1 : 1, mouth = 1 - Math.min(1, Math.min(i, N - i) / (N * 0.2)), wide = value(s * 0.35 + 7, a * 3.2, 2), lump = wide + value(s * 0.9, a * 8, 4) * 0.4;
    // Running water has cut smooth hollows into the inside. Outside, the hill is broken like the glacier, under snow. Hollows only make the way wider.
    const cups = (value(s * 0.32, even * 4, 31) * 0.6 + value(s * 1.1, even * 11, 32) * 0.16) * (1 - skin), crag = skin * (0.9 + Math.max(-0.5, (breaks(s * 0.8 + 9, even * 7) - 0.4) * 1.5));
    const half = bank(s, side).edge + 0.9 + lump * 0.7 + mouth * 0.7 + cups + skin * (3.5 + 4.5 * (1 - mouth) + lump * 3) + crag, high = 7.4 + 3.4 * Math.sin(a) - wide * 0.9 + mouth * 0.8 + cups + skin * (1.6 + 2.6 * (1 - mouth) + lump * 2.6) + crag;
    const p = pointAt(s, half * arch(-Math.cos(a)));
    list.push({ x: p.x, y: -1.2 + high * Math.sqrt(Math.sin(a) + 1e-9), z: p.z, deep: skin ? -0.25 : 0.7 * (1 - mouth) * (0.45 + 0.55 * smooth(0.2, 1, cups)) - mouth * 0.3 });
  };
  // The first and last row of the outside lie on the inside too, so the ends are closed.
  for (let i = -1; i <= N + 1; i++) for (let j = 0; j <= M; j++) add(outer, Math.max(0, Math.min(N, i)), j, i < 0 || i > N ? 0 : 1);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) add(inner, i, j, 0);
  return mergeGeometries([sheet(outer, M, N + 2, true), sheet(inner, M, N, false, 1.1)])!;
}
