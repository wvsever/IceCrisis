/** Dark cliffs beside the channel: a block of bedded rock with broken walls on all its sides, as the lap passes its back as well. Nothing here can be hit. */
import { BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bank, LENGTH, pointAt } from '../sim/pack-ice.ts';
import { boulder, heap } from '../../../../arctic-engine/land/rocks.ts';
import { smooth } from '../../../../arctic-engine/core/rolling.ts';
import { hash, value } from '../../../../arctic-engine/core/scatter.ts';

/** Normals that bend over soft edges and break at sharp ones: each point is doubled for every group of faces that lie within `turn` radians of each other. Triangles without a surface are left out. */
export function creased(at: readonly number[], index: readonly number[], turn: number): BufferGeometry {
  const near = Math.cos(turn), faces: number[] = [], out: number[] = [], sum: number[] = [], to: number[] = [], own: number[] = [], next: number[] = [], head = new Int32Array(at.length / 3).fill(-1);
  for (let n = 0; n < index.length; n += 3) {
    const a = index[n]! * 3, b = index[n + 1]! * 3, c = index[n + 2]! * 3, ux = at[b]! - at[a]!, uy = at[b + 1]! - at[a + 1]!, uz = at[b + 2]! - at[a + 2]!, vx = at[c]! - at[a]!, vy = at[c + 1]! - at[a + 1]!, vz = at[c + 2]! - at[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, size = Math.hypot(x, y, z); if (size < 1e-4) continue;
    faces.push(a / 3, b / 3, c / 3, x, y, z, size);
  }
  // Large faces first, so that they set the direction of their group and a worn edge joins one of them.
  const order = Array.from({ length: faces.length / 7 }, (_, n) => n * 7).sort((a, b) => faces[b + 6]! - faces[a + 6]!);
  for (const f of order) for (let k = 0; k < 3; k++) {
    const p = faces[f + k]!, x = faces[f + 3]!, y = faces[f + 4]!, z = faces[f + 5]!, size = faces[f + 6]!; let g = head[p]!;
    for (; g >= 0; g = next[g]!) { const d = own[g * 3]! * x + own[g * 3 + 1]! * y + own[g * 3 + 2]! * z; if (d > near * size) break; }
    if (g < 0) { g = next.length; next.push(head[p]!); head[p] = g; own.push(x / size, y / size, z / size); sum.push(0, 0, 0); out.push(at[p * 3]!, at[p * 3 + 1]!, at[p * 3 + 2]!); }
    sum[g * 3]! += x; sum[g * 3 + 1]! += y; sum[g * 3 + 2]! += z; to[f / 7 * 3 + k] = g;
  }
  for (let n = 0; n < sum.length; n += 3) { const size = Math.hypot(sum[n]!, sum[n + 1]!, sum[n + 2]!); sum[n]! /= size; sum[n + 1]! /= size; sum[n + 2]! /= size; }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(out), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(sum), 3)); g.setIndex(to); return g;
}

/** Half the depth of the block, metres, which is also how round its ends are; its height; and how many rows lie on top. */
const HALF = 18, HEIGHT = 21, CAP = 4;
/** One upright row of points. `s` runs along the block for the noise, `at` gives the place so many metres in from the foot. */
interface Column { s: number; joint: number; /** From the middle of its joint, metres. */ off: number; /** 0 at the front, 1 at the back. */ behind: number; /** Metres to the end of the block. */ end: number; at(inward: number, aside?: number): { x: number; z: number } }

/**
 * Beds of rock lie on each other, cut by upright joints into blocks that stand out, lean or have fallen out. Where a bed draws back lies a ledge.
 * The rows and columns of points run along the edges of the blocks. The walls go all the way around: along the channel, around both ends and along the back, where the blocks are larger.
 */
export function cliffs([from, to]: readonly [number, number]): BufferGeometry {
  const s0 = from * LENGTH + HALF, s1 = to * LENGTH - HALF, foot = (s: number) => bank(s, -1).edge + 3.6, columns: Column[] = [], turn = Math.PI * HALF;
  // Around the block: the front, the far end, the back and the near end.
  const front = s1 - s0, around = front * 2 + turn * 2;
  for (let u = 0, joint = 0; u < around; joint++) {
    const ahead = u < front, wide = ahead ? 0.9 + 2.3 * hash(joint, 11) ** 1.4 : 1.6 + 3.4 * hash(joint, 11) ** 1.3;
    for (const f of ahead ? [0.04, 0.35, 0.66, 0.96] : [0.04, 0.5, 0.96]) {
      const w = Math.min(around, u + wide * f), off = (f - 0.5) * wide;
      if (w < front) { const s = s0 + w; columns.push({ s, joint, off, behind: 0, end: Math.min(s - s0, s1 - s) + HALF, at: (i, b = 0) => pointAt(s + b, -(foot(s) + i)) }); continue; }
      const back = w - front - turn;
      if (back >= 0 && back < front) { const s = s1 - back; columns.push({ s: s + 400, joint, off, behind: 1, end: Math.min(s - s0, s1 - s) + HALF, at: (i, b = 0) => pointAt(s - b, -(foot(s) + 2 * HALF - i)) }); continue; }
      const far = back < 0, s = far ? s1 : s0, a = (far ? w - front : w - front * 2 - turn) / HALF + (far ? 0 : Math.PI), p = pointAt(s, -(foot(s) + HALF)), q = pointAt(s, -(foot(s) + HALF - 1)), nx = q.x - p.x, nz = q.z - p.z;
      columns.push({ s: w + 90, joint, off, behind: (1 - Math.cos(a)) / 2, end: HALF * (1 - Math.abs(Math.sin(a))), at: (i, b = 0) => { const r = HALF - i, c = Math.cos(a + b / HALF) * r, t = Math.sin(a + b / HALF) * r; return { x: p.x + nx * c + p.tx * t, z: p.z + nz * c + p.tz * t }; } });
    }
    u += wide;
  }
  columns.push({ ...columns[0]! });
  const up: { y: number; bed: number; part: number; thick: number }[] = [];
  for (let y = 0, bed = 0; y < HEIGHT * 1.5; bed++) { const thick = 0.55 + 1.9 * hash(bed, 12) ** 1.6; for (const part of thick > 1 ? [0.05, 0.5, 0.95] : [0.06, 0.94]) up.push({ y: y + thick * part, bed, part, thick }); y += thick; }
  const SHAPES = [2, 9, 15].map((n) => boulder(n)), stones: { shape: BufferGeometry; at: Matrix4 }[] = [], at: number[] = [], wide = up.length + CAP, count = columns.length - 1;
  columns.forEach((c, i) => {
    const { s, joint, off, behind, end } = c, fault = Math.floor(joint / 6 + hash(Math.floor(joint / 6), 15) * 0.5);
    // Towards its ends the block comes down in steps of whole beds.
    const low = 0.5 + 0.5 * smooth(0, 1, (Math.round((end / 26) * 4 + hash(fault, 18) - 0.5)) / 4), smoothLow = 0.5 + 0.5 * smooth(0, 26, end);
    const level = (HEIGHT * (0.78 + 0.34 * value(s * 0.05, 3)) + (value(s * 0.11, 8) - 0.4) * 8) * (1 - 0.2 * behind), top = level * low + hash(joint, 3) * 1.5 + (hash(fault, 16) - 0.5) * 3;
    // Bays and buttresses, and here and there a chimney where the rock between two joints has gone.
    const bay = value(s * 0.075, 1) * 5 + value(s * 0.19, 2.5) * 2, chimney = hash(joint, 13) < 0.13 ? 1.3 + hash(joint, 14) * 1.4 : 0, pile = (1.6 + 3.8 * value(s * 0.1, 21)) * (1 + 0.5 * behind), dip = (value(s * 0.06, 6) - 0.5) * 3 + (hash(fault, 17) - 0.5) * 2.4;
    let back = 0, last = -1, y = 0, out = 0, done = false;
    for (const { y: rest, bed, part, thick } of up) {
      if (!done) {
        // Beds draw back by more in one place than in another.
        if (bed !== last) { if (last >= 0) { const ledge = 3.8 * smooth(0.54, 0.84, value(s * 0.13 + bed * 3.7, bed * 1.9, 5)) * (0.35 + hash(joint >> 1, bed, 6)); if (ledge > 0.3) back += ledge * Math.max(0, 1 - back / 9); } last = bed; }
        const group = hash(joint, bed, 1) < 0.4 ? joint - 1 : joint, block = (hash(group, bed, 2) - 0.5) * 0.9 + (hash(joint, Math.floor((bed + joint % 3) / 4), 4) - 0.5) * 1.7 - (hash(joint, bed, 9) < 0.08 ? 0.8 + hash(joint, bed, 10) : 0);
        const high = -1 + rest + (dip + (value(s * 0.45, bed * 2.3, 24) - 0.5) * 0.7 + (hash(joint, bed, 25) - 0.5) * 0.3) * Math.min(1, rest / 4); y = Math.min(top, high); done = high >= top;
        // No face stands quite square: it is turned around the upright and leans a little.
        const leans = off * (hash(joint, Math.floor(bed / 3), 22) - 0.5) * 0.9 + (part - 0.5) * (hash(joint, bed, 23) - 0.35) * 0.55;
        out = 3.4 + back + bay * Math.min(1, rest / HEIGHT) + chimney * (0.5 + 0.5 * Math.min(1, rest / HEIGHT)) - block + leans + (value(s * 1.4, y * 1.4, 7) - 0.5) * 0.3 + (hash(i % count, bed * 3 + part * 2, 26) - 0.5) * (part === 0.5 ? 0.42 : 0.26);
        // Frost bites the upper edge of a bed, most of all at its corners, so that no slab ends in a straight line.
        if (part > 0.9 && !done) { const bite = hash(i % count, bed, 41) < 0.26 + Math.abs(off) * 0.12 ? 0.3 + 0.7 * hash(i % count, bed, 42) : 0.12 * hash(i % count, bed, 43); out += bite * 0.34; y -= bite * 0.5 * Math.min(1, thick); }
        // Fallen stone and snow lie against the foot at the slope at which they come to rest.
        if (y < pile) out = Math.max(0.1, Math.min(out, 4 + bay * 0.1 - (pile - y) * 1.35 + (value(s * 0.8, y * 0.9, 17) - 0.5) * 0.5));
        out = Math.min(HALF - 2.5, out);
      }
      // Joints wander on their way up.
      const p = c.at(out, (value(joint * 0.35, rest * 0.16, 27) - 0.5) * 2.6 * Math.min(1, rest / 5) + (hash(i % count, bed * 3 + part * 2, 28) - 0.5) * 0.22); at.push(p.x, y, p.z);
    }
    // On top the snow hides the joints. Front and back meet on a line in the middle, and go a little past it.
    const ridge = c.at(HALF), crown = HEIGHT * smoothLow * (0.86 + 0.3 * value(ridge.x * 0.04, ridge.z * 0.04, 19)) + 1.5;
    for (let k = 1; k <= CAP; k++) { const f = (k / CAP) ** 1.4, p = c.at(out + (HALF + 0.4 - out) * f); at.push(p.x, k === CAP ? crown : y + 0.14 + (crown - y) * smooth(-0.1, 1, f), p.z); }
    // Blocks that came down, the largest at the bottom.
    for (let n = 0; n < (behind ? i % 2 : 2); n++) {
      const f = hash(i, n, 31), size = (0.2 + 0.95 * hash(i, n, 32) ** 3) * (1.25 - f * 0.6), y = pile * (0.12 + 0.62 * f), inward = 3.4 + bay * 0.1 + chimney * 0.5 - (pile - y) * 1.35 + 0.1, p = c.at(inward);
      if (size > 0.34 && 3.4 - (pile - y) * 1.35 > size * 0.5) stones.push({ shape: SHAPES[(i + n) % 3]!, at: new Matrix4().compose(new Vector3(p.x, y + size * 0.1, p.z), new Quaternion().setFromEuler(new Euler(hash(i, n, 33) * 6, hash(i, n, 34) * 6, 0)), new Vector3(size * 1.15, size * 0.9, size)) });
    }
  });
  const index: number[] = [];
  for (let i = 0; i < columns.length - 1; i++) for (let j = 0; j < wide - 1; j++) { const a = i * wide + j, b = a + wide; index.push(a, b, a + 1, a + 1, b, b + 1); }
  return mergeGeometries([creased(at, index, 0.42), heap(stones)])!;
}
