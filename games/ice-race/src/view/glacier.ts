/** The front of the glacier, with the parts of it that come down, the rubble at its foot, and the tunnel through a hill of ice. */
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLLAPSES } from '../sim/calving.ts';
import { bank, LENGTH, pointAt } from '../sim/pack-ice.ts';
import type { Slab } from './collapse.ts';
import { creased, hash, smooth, value } from '../../../../arctic-engine/ice/ice-shapes.ts';

/** Parts of the lap: the glacier on the left, and the tunnel. */
export const GLACIER = [0.262, 0.412] as const, TUNNEL = [0.694, 0.719] as const;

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

/** Joins rows of points, with smooth normals where the ice melted and sharp ones where it broke. */
function sheet(at: readonly Point[], wide: number, long: number, turned = false, angle = 0.8) {
  const place = new Float32Array(at.length * 3), deep = new Float32Array(at.length), index: number[] = [];
  at.forEach((p, n) => { place.set([p.x, p.y, p.z], n * 3); deep[n] = p.deep; });
  for (let i = 0; i < long; i++) for (let j = 0; j < wide; j++) { const a = i * (wide + 1) + j, b = a + wide + 1; index.push(...(turned ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(place, 3)); g.setAttribute('deep', new BufferAttribute(deep, 1)); g.setIndex(index);
  return creased(g, angle);
}
/** How far behind the edge of the channel the foot of the glacier stands, metres. */
const BEHIND = 3.7;
/** The foot of the glacier: how far along it each place on the lap lies, in metres. In a bend that is more than along the lap. */
const FOOT = (() => {
  const s0 = GLACIER[0] * LENGTH, n = 1000, step = ((GLACIER[1] - GLACIER[0]) * LENGTH) / n, run = new Float64Array(n + 1), at = (i: number) => { const s = s0 + i * step; return pointAt(s, -(bank(s, -1).edge + BEHIND)); };
  for (let i = 1, p = at(0); i <= n; i++) { const q = at(i); run[i] = run[i - 1]! + Math.hypot(q.x - p.x, q.z - p.z); p = q; }
  return { s0, step, run };
})();
export const FOOT_LONG = FOOT.run.at(-1)!;
/** The place on the lap that lies so far along the foot, and back. */
function lapAt(far: number) { const { run, s0, step } = FOOT; let a = 0, b = run.length - 1; while (b - a > 1) { const c = (a + b) >> 1; if (run[c]! <= far) a = c; else b = c; } return s0 + (a + (far - run[a]!) / (run[b]! - run[a]!)) * step; }
export function footAt(s: number) { const k = Math.max(0, Math.min(FOOT.run.length - 1.001, (s - FOOT.s0) / FOOT.step)), i = Math.floor(k); return FOOT.run[i]! + (FOOT.run[i + 1]! - FOOT.run[i]!) * (k - i); }

/** A part of the glacier that the Arctic Factory calculated along a straight foot, bent along the shore, as separate triangles. */
function bent(from: Mesh) {
  from.updateMatrixWorld(true); const g = from.geometry.index ? from.geometry.toNonIndexed() : from.geometry, at = g.attributes.position!, way = g.attributes.normal!, air = g.attributes._air!, v = new Vector3();
  const place = new Float32Array(at.count * 3), normal = new Float32Array(at.count * 3), deep = new Float32Array(at.count);
  for (let n = 0; n < at.count; n++) {
    v.fromBufferAttribute(at, n).applyMatrix4(from.matrixWorld); const s = lapAt(FOOT_LONG - v.x), p = pointAt(s, -(bank(s, -1).edge + BEHIND));
    // Into the ice is along (tz, -tx), and x runs against the lap.
    place.set([p.x + p.tz * v.z, v.y, p.z - p.tx * v.z], n * 3); v.fromBufferAttribute(way, n).normalize(); normal.set([p.tz * v.z - p.tx * v.x, v.y, -p.tx * v.z - p.tz * v.x], n * 3);
    deep[n] = air.getX(n) * 2.1 - 0.8;
  }
  const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(place, 3)); o.setAttribute('normal', new BufferAttribute(normal, 3)); o.setAttribute('deep', new BufferAttribute(deep, 1)); return o;
}
/** The glacier in parts: what stays, and for each great collapse the front that comes down and the fresh ice behind it. `wall` is ice/glacier-wall.glb. */
export function brokenGlacier(wall: Object3D) {
  const part = (name: string) => { const o = wall.getObjectByName(name); if (!(o instanceof Mesh)) throw new Error(`glacier-wall.glb: no ${name}`); return bent(o); };
  return { stay: part('stay'), slabs: COLLAPSES.map((_, n): Slab => ({ front: part(`front-${n}`), scar: part(`scar-${n}`) })) };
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
