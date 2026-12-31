/** Rock and broken ice along the trail: the stones that stop a scooter, outcrops, cairns, and ridges of ice around the lake. */
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Material, type Object3D, type Texture } from 'three';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FJELL } from '../../sim/fjell.ts';
import { iceMaterial } from '../../../../../arctic-engine/ice/ice.ts';
import { chunk, plate } from '../../../../../arctic-engine/ice/ice-shapes.ts';
import { chance } from '../../../../../arctic-engine/built/kit.ts';
import { boulder, footing, heap, rockSurface } from '../../../../../arctic-engine/land/rocks.ts';
import { CRAGS, free, inland, SPOTS } from './plan.ts';

const UP = new Vector3(0, 1, 0), { bank, LENGTH, pointAt, snow } = FJELL;
type Stone = { shape: BufferGeometry; at: Matrix4 };
const shapes = new Map<number, BufferGeometry>(), shape = (n: number) => { let g = shapes.get(n); if (!g) shapes.set(n, g = boulder(n)); return g; };
const laid = (x: number, y: number, z: number, turn: number, w: number, h: number, d: number, tilt = 0, way = 0) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(Math.cos(way), 0, Math.sin(way)), tilt).multiply(new Quaternion().setFromAxisAngle(UP, turn)), new Vector3(w, h, d));

/** A stone that stops a scooter: as wide as the rules say, and as high. */
export function stopper(n: number, radius: number, high: number) {
  const g = shape(30 + n).clone(), p = g.attributes.position!; let far = 0, top = 0;
  // Its widest place stands on the ground; what is below that only holds it there.
  for (let i = 0; i < p.count; i++) { far = Math.max(far, Math.hypot(p.getX(i), p.getZ(i))); top = Math.max(top, p.getY(i)); }
  const low = -0.28; return g.translate(0, -low, 0).applyMatrix4(new Matrix4().makeScale(radius / far, high / (top - low), radius / far));
}
/** All of them. One that lies near the wall has more stones behind it, for the rules let nobody through there. */
export function stoppers(): BufferGeometry {
  return heap(FJELL.OBSTACLES.flatMap((o, n) => {
    const y = snow.height(o.x, o.z), first = stopper(n, o.radius, o.high - y), out: Stone[] = [{ shape: first, at: laid(o.x, y, o.z, n * 2.3, 1, 1, 1) }];
    if (o.shut) for (let far = o.radius * 1.45, k = 1; far < o.gap + 0.4; far += o.radius * 1.25, k++) { const x = o.x + o.ox * far, z = o.z + o.oz * far, r = 0.92 - 0.1 * (k % 2); out.push({ shape: first, at: laid(x, footing(snow.height, x, z, 0.8).low + 0.05, z, n * 2.3 + k * 1.9, r, r * (k % 2 ? 0.8 : 1.05), r) }); }
    return out;
  }));
}

/**
 * An outcrop: bedrock that stands out of the snow. It is one skin over the ground, whose height at each spot is the highest of the broken
 * blocks around it: a leaning top, and steep sides along the joints of the rock. So nothing can hang in the air, and no gap shows through.
 */
function crag([part, side, off, long, deep, high]: (typeof CRAGS)[number], n: number): Stone[] {
  const random = chance(n + 60), s0 = part * LENGTH, m = pointAt(s0, side * (bank(s0, side).edge + off)), ax = m.tx, az = m.tz, bx = -m.tz * side, bz = m.tx * side, out: Stone[] = [], wave = random() * 9, skew = (random() - 0.5) * 0.5, joint = random() * 1.5;
  const world = (a: number, b: number) => ({ x: m.x + ax * a + bx * b, z: m.z + az * a + bz * b }), dip = [(random() - 0.5) * 0.4, 0.05 + random() * 0.2] as const;
  /** How high the whole stands here, 0 to 1: steep to the trail, long and low behind, with a shoulder or two. */
  const body = (a: number, b: number) => { const u = (2 * a) / long - skew * (b / deep - 0.3), v = b / deep, ends = Math.max(0, 1 - Math.abs(u) ** 2.4), front = Math.min(1, Math.max(0, v * 3.4 + 0.12)), rear = Math.min(1, Math.max(0, (1.05 - v) * 1.7)); return ends * front * rear * (0.72 + 0.2 * Math.sin(a * 0.42 + wave) + 0.12 * Math.sin(a * 0.93 + b * 0.5 + wave * 3)); };
  type Block = { a: number; b: number; top: number; ga: number; gb: number; sides: [number, number, number, number][] };
  const blocks: Block[] = [], lay = (size: number, lift: number) => { for (let b = size * 0.3; b < deep; b += size * 0.8) for (let a = -long / 2; a < long / 2; a += size * 0.95) {
    const pa = a + (random() - 0.5) * size * 0.8, pb = b + (random() - 0.5) * size * 0.7, h = body(pa, pb); if (h < 0.13) { random(); continue; }
    blocks.push({ a: pa, b: pb, top: high * h * (0.8 + random() * 0.35) + lift, ga: dip[0] + (random() - 0.5) * 0.4, gb: dip[1] + (random() - 0.5) * 0.35, sides: Array.from({ length: 5 }, (_, k) => { const t = joint + k * 1.2566 + (random() - 0.5) * 0.6; return [Math.cos(t), Math.sin(t), size * (0.42 + random() * 0.3), 1.3 + random() * 1.9]; }) });
  } };
  lay(3.4, 0); lay(1.5, -0.12);
  const rise = (a: number, b: number) => { let most = -0.7; for (const q of blocks) { const u = a - q.a, v = b - q.b; if (u * u + v * v > 30) continue; let h = q.top + u * q.ga + v * q.gb; for (const [ca, cb, far, steep] of q.sides) { const d = u * ca + v * cb - far; if (d > 0) h = Math.min(h, q.top + far * (ca * q.ga + cb * q.gb) - d * steep); } if (h > most) most = h; } return most; };
  const cell = 0.34, wide = Math.ceil((long + 3) / cell), back = Math.ceil((deep + 3) / cell), at: number[] = [], index: number[] = [], up: number[] = [];
  for (let j = 0; j <= back; j++) for (let i = 0; i <= wide; i++) {
    const a = -long / 2 - 1.5 + i * cell + 0.09 * Math.sin(i * 12.9 + j * 78.2), b = -1.2 + j * cell + 0.09 * Math.sin(i * 39.3 + j * 11.1), p = world(a, b), land = snow.height(p.x, p.z);
    // Where the outcrop meets something of the plan, a wall of ice, or comes too near to the trail, it stays under the snow.
    const fall = Math.hypot(snow.height(p.x + 0.8, p.z) - snow.height(p.x - 0.8, p.z), snow.height(p.x, p.z + 0.8) - snow.height(p.x, p.z - 0.8)) / 1.6;
    const room = Math.min(1, Math.max(0, (inland(p.x, p.z) - off + 1.4) / 0.8)) * (free(p.x, p.z, 0.5) ? 1 : 0) * Math.min(1, Math.max(0, (1.15 - fall) / 0.35)), h = room * (rise(a, b) + 0.7) - 0.7; at.push(p.x, land + h, p.z); up.push(h);
  }
  for (let j = 0; j < back; j++) for (let i = 0; i < wide; i++) { const p = j * (wide + 1) + i, q = p + 1, r = p + wide + 1, s = r + 1; if (Math.max(up[p]!, up[q]!, up[r]!, up[s]!) < -0.35) continue; const flip = Math.abs(at[p * 3 + 1]! - at[s * 3 + 1]!) < Math.abs(at[q * 3 + 1]! - at[r * 3 + 1]!), t = flip ? [p, q, s, p, s, r] : [p, q, r, q, s, r]; if (side > 0) index.push(t[0]!, t[2]!, t[1]!, t[3]!, t[5]!, t[4]!); else index.push(...t); }
  if (index.length) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); out.push({ shape: mergeVertices(toCreasedNormals(g, 0.5)), at: new Matrix4() }); }
  // What has fallen lies at the foot.
  for (let k = 0; k < long * 0.7; k++) { const z = 0.2 + random() ** 2 * 0.65, p = world((random() - 0.5) * long * 1.2, -0.3 - random() * 1.6), g = footing(snow.height, p.x, p.z, z); if (inland(p.x, p.z) < off - 2.2 || g.high - g.low > z || !free(p.x, p.z, z)) continue; out.push({ shape: shape(Math.floor(random() * 9) + 1), at: laid(p.x, g.low + z * 0.2, p.z, random() * 6, z * 1.3, z * 0.8, z, random() * 0.5, random() * 6) }); }
  return out;
}
/** Flat stones laid on each other, with a pole in the largest one. */
function cairn(x: number, z: number, high: number, n: number): Stone[] {
  const random = chance(n + 210), out: Stone[] = [], wide = high * 0.52, y0 = footing(snow.height, x, z, wide * 0.6).low, rows = Math.round(high / 0.27);
  for (let r = 0; r < rows; r++) { const t = r / (rows - 1), R = wide * (1 - t * 0.78), m = Math.max(1, Math.round(R * 6.3 / 0.62)); for (let k = 0; k < m; k++) { const a = (k / m) * 6.283 + r * 1.1 + random() * 0.4, q = m === 1 ? 0 : R * (0.62 + random() * 0.16), s = 0.42 + random() * 0.16; out.push({ shape: shape(10 + Math.floor(random() * 6)), at: laid(x + Math.cos(a) * q, y0 + 0.08 + r * (high / rows), z + Math.sin(a) * q, -a + random() * 0.5, s, 0.2 + random() * 0.07, s * 0.85, (random() - 0.5) * 0.25, a) }); } } return out;
}

/** Everything of rock, in meshes of the parts of the land. */
export function rocks(noise: Texture): Mesh[] {
  const own: Stone[][] = CRAGS.map(crag); SPOTS.forEach(({ thing, x, z }, n) => { if (thing === 'cairn') own.push(cairn(x, z, 1.9, n)); if (thing === 'varde') own.push(cairn(x, z, 4.4, n)); });
  const stone = iceMaterial(noise, { light: 0x9c9389, deep: 0x47433f, glow: 0, rough: 0.62, snow: 1, geology: rockSurface }), bare = iceMaterial(noise, { light: 0x857c73, deep: 0x322f2e, glow: 0, rough: 0.55, snow: 0.45, geology: rockSurface });
  const cells = new Map<string, Stone[]>(), e = new Vector3(); for (const list of own) { if (!list.length) continue; e.fromBufferAttribute(list[0]!.shape.attributes.position!, 0).applyMatrix4(list[0]!.at); const key = `${Math.floor(e.x / 95)} ${Math.floor(e.z / 95)}`; cells.set(key, [...(cells.get(key) ?? []), ...list]); }
  const show = (g: BufferGeometry, m: Material, name: string) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; o.name = name; return o; };
  return [show(stoppers(), bare, 'stones'), ...[...cells.values()].map((list) => show(heap(list), stone, 'rock'))];
}

/** Ice that was pressed up: in a line along the rim of the lake, and around the ship. */
export function ridges(noise: Texture): Object3D[] {
  const ice = iceMaterial(noise, { light: 0xcfe9f2, deep: 0x5fa9c8, glow: 0.1, snow: 0.7 }), kinds = [plate(3, 7, 0.24), plate(8, 6, 0.3), plate(12, 8, 0.2), chunk(5, 1)], sets: Matrix4[][] = kinds.map(() => []), random = chance(41);
  const put = (x: number, z: number, size: number, steep: number, way: number, rise: number) => { if (inland(x, z) < 1.2 + size * 0.5 || !free(x, z, 0.25 + size * 0.3)) return; const k = random() < 0.3 ? 3 : Math.floor(random() * 3); sets[k]!.push(laid(x, snow.height(x, z) + rise * size, z, random() * 6.3, size, size * (k === 3 ? 0.75 : 1), size * (0.7 + random() * 0.3), k === 3 ? random() * 0.6 : steep * (0.5 + random() * 0.7), way + (random() - 0.5) * 1.1)); };
  // The rim, in stretches with gaps. The plates lean away from the lake.
  for (let n = 0; n < 420; n++) { const a = (n / 420) * 6.283, wave = Math.sin(a * 5 + 1) + 0.7 * Math.sin(a * 11 + 2); if (wave < 0.1) continue; const k = 0.955 + (random() - 0.5) * 0.035, x = 46 + Math.cos(a) * 84 * k, z = 108 + Math.sin(a) * 30 * k; if (z > 131) continue; put(x, z, 0.5 + random() ** 1.5 * (0.8 + wave * 0.45), 0.9, a + Math.PI / 2, 0.18); }
  for (const { thing, x, z, turn } of SPOTS) if (thing === 'trawler' || thing === 'boat') {
    const [w, l] = thing === 'trawler' ? [5.7, 21.2] : [2.5, 6.3], many = thing === 'trawler' ? 150 : 46, c = Math.cos(turn), s = Math.sin(turn);
    // They lie against the hull, which is narrow at the bow.
    for (let n = 0; n < many; n++) { const a = (n / many) * 6.283, bow = Math.sin(a) > 0 ? 1 : 0.92, half = w * (bow === 1 ? Math.max(0, 1 - Math.max(0, Math.sin(a) - 0.25) ** 2 * 1.7) : 1), size = (thing === 'trawler' ? 0.7 : 0.45) + random() ** 2 * (thing === 'trawler' ? 1.3 : 0.6), u = Math.sign(Math.cos(a)) * Math.min(half, Math.abs(Math.cos(a)) * w * 1.6) + Math.cos(a) * (0.5 + random() * 1.3), q = Math.sin(a) * (l + 0.4 + random() * 1.2), px = x + u * c + q * s, pz = z - u * s + q * c; if (inland(px, pz) < 2) continue; const k = random() < 0.35 ? 3 : Math.floor(random() * 3); sets[k]!.push(laid(px, snow.height(px, pz) + 0.14 * size, pz, random() * 6.3, size, size * (k === 3 ? 0.7 : 1), size * 0.85, k === 3 ? 0.4 : 0.35 + random() * 0.8, Math.atan2(-(Math.cos(a) * c + Math.sin(a) * s), Math.sin(a) * c - Math.cos(a) * s) + (random() - 0.5))); }
  }
  return kinds.map((g, k) => { const o = new InstancedMesh(g, ice, sets[k]!.length); sets[k]!.forEach((m, n) => o.setMatrixAt(n, m)); o.castShadow = o.receiveShadow = true; o.name = 'ridges'; return o; });
}
