/** What makes the parts of the lap differ: a stony shore with a village, basalt columns, a ship in the ice, a lighthouse. Nothing here can be hit. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector2, Vector3, type Material, type Texture,
} from 'three';
import { attribute, cameraViewMatrix, float, fract, length, max, min, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bank, between, LENGTH, nearest, PACK_ICE, pointAt } from '../sim/pack-ice.ts';
import { settlement, type Plan, type Plot } from '../../../../arctic-engine/built/houses.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { joined } from '../../../../arctic-engine/built/kit.ts';
import { chance } from '../../../../arctic-engine/tsl/gravel.ts';
import { basaltSurface, bedded, type Column, columns, rockSurface, seated, skerry } from '../../../../arctic-engine/land/rocks.ts';
import { BANK, kindOf, rockyShore, small } from './shore-rock.ts';
import { steamer } from './vessels.ts';
import { weathered } from '../../../../arctic-engine/built/weathered.ts';
import { wreckSteel } from './wreck-steel.ts';
import { cloud, inPoint, whole } from '../../../../arctic-engine/effects/particles.ts';
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';
import { smooth } from '../../../../arctic-engine/core/rolling.ts';

/** 1 in a part of the lap, 0 outside it, with soft ends. */
const within = (s: number, [from, to]: readonly [number, number]) => { const half = ((to - from) * LENGTH) / 2, d = Math.abs(between(((from + to) / 2) * LENGTH, s)); return 1 - smooth(half - 6, half + 8, d); };
/** Part of the lap, side (0 is both) and how bare the ground is. */
const STONY = [[[0.04, 0.215], -1, 0.95], [[0.075, 0.195], 1, 0.7], [[0.43, 0.65], 1, 0.9], [[0.925, 0.962], -1, 0.8]] as const, DEEP = [0.728, 0.875] as const, VILLAGE = [0.088, 0.162] as const;
export const stony = (s: number, side: number) => STONY.reduce((most, [part, way, much]) => way === side || !way ? Math.max(most, within(s, part) * much) : most, 0);
/** Where old, deep blue ice stands along the banks. */
export const deepIce = (s: number) => within(s, DEEP);
/** Where the land is level, so houses can stand on it. */
export const level = (s: number, side: number) => (side < 0 ? within(s, VILLAGE) : 0);

const COLUMNS = { s: 0.468 * LENGTH, side: 1 } as const, SHIP = { s: 0.79 * LENGTH, side: -1, off: 11 } as const, LIGHT = { s: 0.945 * LENGTH, side: -1, off: 11 } as const;
const place = (s: number, side: number, off: number) => pointAt(s, side * (bank(s, side).edge + off));
const keep = [[place(SHIP.s, SHIP.side, SHIP.off), 24], [place(LIGHT.s, LIGHT.side, LIGHT.off), 14], [place(COLUMNS.s, COLUMNS.side, 8), 20]] as const;
/** Whether something stands here, so no iceberg or ridge is put in its way. */
export const isTaken = (x: number, z: number) => { if (keep.some(([p, r]) => Math.hypot(p.x - x, p.z - z) < r)) return true; const p = nearest(x, z); return p.far < 60 && level(p.s, p.side < 0 ? -1 : 1) > 0.1; };
/** Loose ice and stones leave room for the ship and the landing place. */
export const isOpen = (s: number, side: number) => side < 0 && (Math.abs(between(SHIP.s, s)) < 13 || Math.abs(between(0.118 * LENGTH, s)) < 7);

/** The houses of the village: part of the lap, metres from the bank, and the form. `room` in front and `side` keep porches out of the neighbours. */
const VILLAGERS: readonly (readonly [number, number, Plan])[] = [
  [0.091, 9, { w: 6.6, d: 4.8, h: 2.6, rise: 2.5, colour: 0x7c231c, porch: 'entry', room: 6, side: 4.6 }],
  [0.1, 15, { w: 5.8, d: 5, h: 2.6, rise: 2.6, colour: 0xa87630, porch: 'stoop', room: 5, side: 4.2, panes: 2 }],
  [0.107, 7.5, { w: 6, d: 4.9, h: 2.6, rise: 2.7, colour: 0x3a566a, gable: true, porch: 'veranda', room: 5.6, side: 4, metal: true, roof: 0x4a4e50 }],
  [0.128, 8.5, { w: 7.8, d: 5.4, h: 4.7, rise: 2.6, colour: 0x7c231c, porch: 'stoop', room: 6, side: 5, dormer: 'gable', chimneys: 2, panes: 2, stone: 0x86847d, door: 0x2d4b3d }],
  [0.121, 19, { w: 5.8, d: 5, h: 2.6, rise: 2.5, colour: 0x3f5a47, gable: true, porch: 'stoop', room: 6, side: 4.2, roof: 0x5b2c25, metal: true }],
  [0.138, 16, { w: 6.4, d: 5.2, h: 2.7, rise: 2.7, colour: 0xd6d4c8, trim: 0x9ea39c, porch: 'step', room: 5, side: 4.2, dormer: 'small', door: 0x3a566a }],
  [0.142, 7.5, { w: 5.9, d: 4.8, h: 2.7, rise: 2.7, colour: 0xa87630, gable: true, porch: 'stoop', room: 5.6, side: 4, stone: 0x86847d, door: 0x6b2a20 }],
  [0.152, 10, { w: 6.6, d: 5, h: 2.7, rise: 2.6, colour: 0x3a566a, porch: 'veranda', room: 6, side: 4.6, dormer: 'pair', panes: 3 }],
  [0.113, 27, { w: 5.8, d: 4.8, h: 2.6, rise: 2.5, colour: 0x7c231c, porch: 'step', room: 5, side: 4.2, brick: false }],
  [0.133, 29, { w: 5.6, d: 4.8, h: 2.6, rise: 2.4, colour: 0x7d4a2c, gable: true, porch: 'step', room: 5, side: 4 }],
  [0.158, 21, { w: 5.8, d: 4.8, h: 2.6, rise: 2.5, colour: 0x7c231c, porch: 'entry', room: 5.6, side: 4.2 }],
];
const HUT: Plan = { w: 4.4, d: 3.6, h: 2.4, rise: 1.7, colour: 0xd6d4c8, trim: 0x8a2620, porch: 'step', room: 4, side: 3.4, brick: false };

let seed = 29; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const paint = (g: BufferGeometry, colour: number) => { const flat = g.index ? g.toNonIndexed() : g, c = new Color(colour), n = flat.attributes.position!.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); flat.setAttribute('color', new BufferAttribute(a, 3)); return flat; };
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: number) => { const g = new BoxGeometry(w, h, d); g.translate(x, y, z); return paint(g, colour); };
export const pole = (r: number, a: Vector3, b: Vector3, colour: number, r2 = r) => { const d = b.clone().sub(a), g = new CylinderGeometry(r2, r, d.length(), 7); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); return paint(g, colour); };
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

const WOOD = 0x6d5a45;
/** An old steamer: 34 metres long, bow towards +z, keel at the bottom. */
export const ship = steamer;

/** A tower of 13 metres with red and white bands, a gallery and a lantern. */
export function lighthouse() {
  const parts: BufferGeometry[] = [], round = (points: [number, number][], colour: number) => paint(new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), 28), colour), wide = (y: number) => 2.15 - y * 0.085;
  for (let n = 0; n < 5; n++) parts.push(round([[wide(n * 2.1), n * 2.1], [wide(n * 2.1 + 2.1), n * 2.1 + 2.1]], n % 2 ? 0xd2cec4 : 0x8a2620));
  parts.push(round([[1.2, 10.5], [2, 10.7], [2, 10.95], [0, 10.95]], 0x2c2f33), round([[1.35, 12.75], [1.3, 13], [0.7, 13.7], [0.12, 14], [0.1, 14.6], [0, 14.7]], 0x6f1d18));
  for (let n = 0; n < 12; n++) { const a = (n / 12) * 6.283, b = ((n + 1) / 12) * 6.283; parts.push(pole(0.03, v(Math.cos(a) * 1.9, 10.9, Math.sin(a) * 1.9), v(Math.cos(a) * 1.9, 11.8, Math.sin(a) * 1.9), 0x2c2f33), pole(0.025, v(Math.cos(a) * 1.9, 11.8, Math.sin(a) * 1.9), v(Math.cos(b) * 1.9, 11.8, Math.sin(b) * 1.9), 0x2c2f33)); if (n % 2) parts.push(pole(0.04, v(Math.cos(a) * 1.12, 10.9, Math.sin(a) * 1.12), v(Math.cos(a) * 1.12, 12.8, Math.sin(a) * 1.12), 0x2c2f33)); }
  for (let n = 0; n < 3; n++) { const a = 0.4 + n * 2.1, y = 2.6 + n * 3; const g = new BoxGeometry(0.5, 0.8, 0.14); g.translate(0, y, wide(y) - 0.02); g.rotateY(a); parts.push(paint(g, 0x1a2024)); }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }))!;
}

/** The masses of basalt: middle and radius along the shore and inland, and height. */
const MASSES = [[-6, 1.6, 5.2, 4.3, 9.4], [-10.8, 2.6, 4, 3.6, 6.9], [-0.8, 3, 4.4, 3.4, 7.9], [3.9, 2.2, 3.5, 3.7, 5.3], [-14.6, 2, 2.8, 3, 3.9], [8.2, 3.2, 3, 2.9, 3.2], [12.7, 1.8, 3.2, 3, 4.7], [16, 2.6, 1.9, 2.2, 2.1], [-4.2, -3.6, 4.6, 2, 3], [1.9, -3.2, 2.7, 1.9, 1.7], [-11.4, -2.4, 2.8, 1.9, 2], [8.6, -1.8, 2.6, 1.8, 1.1], [13.4, -2.2, 2.4, 1.6, 1.8]] as const;

export class Coast {
  readonly root = new Group();
  private readonly time = shared(0);
  private readonly lamp = new MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffd98a, emissiveIntensity: 1 });

  constructor(noise: Texture, ground: (x: number, z: number) => number) {
    seed = 29; // Identical scenery when the view is reconstructed.
    const rock = iceMaterial(noise, { light: 0x8d867d, deep: 0x3a3837, glow: 0, rough: 0.6, snow: 0.95, geology: rockSurface }), basalt = iceMaterial(noise, { light: 0x96918b, deep: 0x4b4a4d, glow: 0, rough: 0.69, snow: 0.92, geology: basaltSurface, bands: 0.1 });
    const plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
    const show = (g: BufferGeometry, m: Material, to = this.root) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const spread = (g: BufferGeometry, m: Material, list: Matrix4[]) => { if (!list.length) return; const o = new InstancedMesh(g, m, list.length); list.forEach((q, n) => o.setMatrixAt(n, q)); o.castShadow = o.receiveShadow = true; this.root.add(o); };
    const up = v(0, 1, 0), turned = (x: number, y: number, z: number, a: number, w: number, h = w, d = w) => new Matrix4().compose(v(x, y, z), new Quaternion().setFromAxisAngle(up, a), v(w, h, d));

    // The village: houses in two loose rows with their fronts to the water.
    const rest: BufferGeometry[] = [], put = (list: BufferGeometry[], from: BufferGeometry[], m: Matrix4) => from.forEach((g) => { const f = g.index ? g.toNonIndexed() : g; f.applyMatrix4(m); list.push(f); });
    const face = (p: { tx: number; tz: number }) => Math.atan2(p.tz * -1, p.tx) + Math.PI; // The back (-z) towards the middle of the channel, seen from the left bank.
    const plots = VILLAGERS.map(([part, off, what], n): Plot => { const p = place(part * LENGTH, -1, off + 2); return { what, x: p.x, z: p.z, turn: face(p) + Math.PI + (random() - 0.5) * 0.5, n }; });
    // Racks to dry fish, crates, upturned boats and a landing stage.
    for (const [part, off] of [[0.0965, 6], [0.1475, 5.5], [0.133, 12]] as const) { const p = place(part * LENGTH, -1, off), m = turned(p.x, ground(p.x, p.z), p.z, face(p), 1), g: BufferGeometry[] = []; for (const x of [-2, 0, 2]) g.push(pole(0.06, v(x, -0.3, -0.9), v(x, 2.5, 0.08), WOOD), pole(0.06, v(x, -0.3, 0.9), v(x, 2.5, -0.08), WOOD)); for (const [y, z] of [[2.35, 0], [1.5, 0.42], [1.5, -0.42]] as const) { g.push(pole(0.045, v(-2.4, y, z), v(2.4, y, z), WOOD)); for (let k = 0; k < 13; k++) g.push(box(0.1, 0.42, 0.05, -2.1 + k * 0.35, y - 0.25, z, k % 3 ? 0xa89a84 : 0x8d7d68)); } put(rest, g, m); }
    for (let n = 0; n < 16; n++) { const p = place((0.114 + random() * 0.01) * LENGTH, -1, 1.6 + random() * 3.5), y = ground(p.x, p.z); put(rest, n % 2 ? [box(0.7, 0.6, 0.6, 0, 0.25, 0, n % 4 === 1 ? 0x3e6f8e : 0x9a7b52)] : [paint(new CylinderGeometry(0.3, 0.3, 0.85, 12).translate(0, 0.4, 0), n % 4 ? 0x2d5f7d : 0xb0432b)], turned(p.x, y, p.z, random() * 6, 1)); }
    { const p = place(0.118 * LENGTH, -1, 1.7), g: BufferGeometry[] = []; for (let k = 0; k < 22; k++) g.push(box(2.1, 0.09, 0.3, 0, 0.98 + (k % 3) * 0.008, -5.4 + k * 0.34, k % 2 ? 0x7a664e : 0x6b5843)); for (const x of [-0.95, 0.95]) for (const z of [-3.4, -1, 1.5]) {
      g.push(pole(0.11, v(x, -2, z), v(x, 1.45, z), 0x54452f), box(0.28, 0.08, 0.28, x, 1.43, z, 0x74634f));
      if (z !== -1) g.push(pole(0.075, v(x * 0.82, 1.06, z + 0.27), v(x * 0.82, 1.36, z + 0.27), 0x363b3e, 0.11));
    }
    // Weathered longitudinal beams below the deck, and cross bracing above water.
    for (const x of [-0.88, 0.88]) g.push(box(0.18, 0.23, 7.3, x, 0.81, -1.85, 0x51483b), pole(0.055, v(x, -0.1, -3.4), v(x, 0.77, -1), 0x6a5947), pole(0.055, v(x, 0.77, -1), v(x, -0.1, 1.5), 0x6a5947));
    put(rest, g, turned(p.x, 0, p.z, face(p), 1)); }
    for (const part of [0.1035, 0.1245, 0.1555]) { const p = place(part * LENGTH, -1, 4), g = new IcosahedronGeometry(1, 3), q = g.attributes.position!; for (let n = 0; n < q.count; n++) q.setXYZ(n, q.getX(n) * 0.75 * (1 - (q.getZ(n) * 0.55) ** 2 * 0.6), Math.max(0, q.getY(n)) * 0.55, q.getZ(n) * 2); g.computeVertexNormals(); put(rest, [paint(g, part < 0.11 ? 0xd8d3c4 : 0x8f3a28), box(0.08, 0.08, 3.8, 0, 0.54, 0, WOOD)], turned(p.x, ground(p.x, p.z), p.z, random() * 6, 1)); }
    // Fixed fishing gear on land, independent of the scenery RNG and clear of the race channel.
    for (const [part, offset] of [[0.109, 3.4], [0.127, 3.9], [0.145, 3.8]] as const) {
      const p = place(part * LENGTH, -1, offset); if (!bankClear(p.x, p.z, 1.4)) continue;
      const gear: BufferGeometry[] = [];
      for (const x of [-0.8, 0.8]) gear.push(pole(0.085, v(x, 0, 0), v(x, 1.05, 0), WOOD));
      gear.push(pole(0.055, v(-0.95, 0.95, 0), v(0.95, 0.95, 0), WOOD));
      // Sagging lines and bundled net floats; fixed segments, not a physics simulation.
      for (let i = 0; i < 8; i++) {
        const x = -0.75 + i * 0.2, y = 0.78 - 0.24 * Math.sin(i / 8 * Math.PI);
        gear.push(pole(0.026, v(x, y, 0.06), v(x + 0.19, 0.78 - 0.24 * Math.sin((i + 1) / 8 * Math.PI), 0.06), 0x91816a));
        if (i % 2 === 0) gear.push(paint(new IcosahedronGeometry(0.095, 0).translate(x, y - 0.09, 0.06), 0xc39754));
      }
      put(rest, gear, turned(p.x, ground(p.x, p.z), p.z, face(p), 1));
    }
    rest.forEach((g) => g.deleteAttribute('uv')); show(mergeGeometries(rest)!, plain);

    // Boulders and outcrops along the stony shores, larger further inland.
    const stones = [bedded(2), bedded(9), small(15)], lists: Matrix4[][] = [[], [], []];
    for (let s = 0; s < LENGTH; s += 0.8) for (const side of [1, -1]) {
      const much = stony(s, side); if (much < 0.2 || isOpen(s, side) || Math.abs(between(LIGHT.s, s)) < 3) continue; const houses = level(s, side) > 0.1;
      for (const [chance, from, deep, least, most] of [[0.85, 0.7, 2.6, 0.25, 0.8], [0.4, 1.8, 4, 0.6, 1.5], [houses ? 0 : 0.13, 7, 24, 1.2, 3.6]] as const) if (random() < chance * much) {
        const off = from + random() * deep, size = least + random() ** 2 * (most - least), list = lists[kindOf(size, random())]!, turn = random() * 6, wide = size * (0.9 + random() * 0.5), tall = size * (0.55 + random() * 0.4);
        // On a bank that is too steep a stone would have rolled away, so it lies a little further inland, or not at all.
        for (let k = 0; k < 6; k++) { const p = place(s, side, off + k * 0.6); if (!bankClear(p.x, p.z, size)) continue; const y = seated(ground, p.x, p.z, wide, tall); if (y === null) continue; list.push(turned(p.x, y, p.z, turn, wide, tall, size)); break; }
      }
    }
    stones.forEach((g, n) => spread(g, rock, lists[n]!)); show(rockyShore(PACK_ICE, stony, ground), iceMaterial(noise, BANK));

    // Basalt columns: a few masses, steep towards the water, with broken terraces in front. The flow cracked around points that lie almost in a honeycomb,
    // so a column has four to seven sides, no two are as wide, and neighbours share their sides.
    const flow: Column[] = [], mid = place(COLUMNS.s, COLUMNS.side, 9), shore = ground(mid.x, mid.z), PITCH = 0.74, ROW = PITCH * 0.87;
    const heart = (i: number, j: number) => [(i + (j % 2 ? 0.5 : 0) + (chance(i, j, 1) - 0.5) * 0.62) * PITCH, (j + (chance(i, j, 2) - 0.5) * 0.62) * ROW] as const;
    /** A slow swell over the flow, between 0 and 1: columns next to each other broke off at about the same joint. */
    const swell = (x: number, z: number, s: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, w = z - j, a = u * u * (3 - 2 * u), b = w * w * (3 - 2 * w); return (chance(i, j, s) * (1 - a) + chance(i + 1, j, s) * a) * (1 - b) + (chance(i, j + 1, s) * (1 - a) + chance(i + 1, j + 1, s) * a) * b; };
    for (let i = Math.floor(-20.4 / PITCH); i <= 20.4 / PITCH; i++) for (let j = Math.floor(-7.3 / ROW); j <= 7.3 / ROW; j++) {
      const [x, z] = heart(i, j), ragged = (swell(x * 0.7, z * 0.7, 3) - 0.5) * 0.3 + (chance(i, j, 4) - 0.5) * 0.1, snapped = chance(i, j, 5), jitter = chance(i, j, 6);
      let high = 0, edge = 9; for (const [mx, mz, rx, rz, tall] of MASSES) { const far = Math.hypot((x - mx) / rx, (z - mz) / rz) + ragged; edge = Math.min(edge, far); if (far < 1) high = Math.max(high, tall * (1 - 0.14 * far * far) + (x - mx) * 0.09); }
      const wx = mid.x + mid.tx * x - mid.tz * z, wz = mid.z + mid.tz * x + mid.tx * z; if (edge > 1.22 || !bankClear(wx, wz, 0.4)) continue;
      // Whole groups have lost their upper part at a cross joint, and single ones more; at the edge only stumps are left.
      if (!high) high = 0.2 + jitter * 0.8; else { const fallen = swell(x * 0.45 + 9, z * 0.6, 7), step = Math.floor(fallen * 5) / 5; high = high * (0.66 + step * 0.42) * (snapped < 0.1 ? 0.5 + snapped * 4 : 1) + (jitter - 0.5) * 0.34; }
      const foot = ground(wx, wz) - 0.5;
      // What lies closer to this point than to any around it, a little less: the sides stand apart.
      let ring: (readonly [number, number])[] = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
      for (let l = -2; l <= 2; l++) for (let k = -2; k <= 2; k++) {
        if (!k && !l) continue; const [ox, oz] = heart(i + k, j + l), dx = ox - x, dz = oz - z, far = Math.hypot(dx, dz), d = far / 2 - 0.012, next: (readonly [number, number])[] = [];
        ring.forEach((p, n) => { const q = ring[(n + 1) % ring.length]!, a = (p[0] * dx + p[1] * dz) / far - d, b = (q[0] * dx + q[1] * dz) / far - d; if (a <= 0) next.push(p); if ((a < 0 && b > 0) || (a > 0 && b < 0)) { const t = a / (a - b); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
        ring = next;
      }
      ring = ring.filter((p, n) => { const q = ring[(n + 1) % ring.length]!; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; }); if (ring.length < 3) continue;
      const corners = ring.map(([px, pz]) => [mid.tx * px - mid.tz * pz, mid.tz * px + mid.tx * pz] as const), lean = chance(i, j, 8) * 6.3, broken = chance(i, j, 9) < 0.3 ? 0.5 : 0.16;
      // They stand like a fan that opens upwards, as the flow cooled from a hollow in the ground.
      const fan = x * 0.011, back = z * 0.008 + 0.02; flow.push({ corners, x: wx, z: wz, from: foot, to: Math.max(foot + 0.6, shore + high), sx: Math.cos(lean) * broken * 0.6, sz: Math.sin(lean) * broken * 0.6, lx: mid.tx * fan - mid.tz * back, lz: mid.tz * fan + mid.tx * back });
    }
    show(columns(flow), basalt);

    // The ship, leaning over with its bow towards those who come from the tunnel.
    const s = ship(), hold = new Group(), at = place(SHIP.s, SHIP.side, SHIP.off), rust = wreckSteel(noise), worn = weathered(noise, 'painted-steel', { age: 1, snow: 0.7 });
    rust.side = DoubleSide; show(s.hull, rust, hold); show(s.pale, worn, hold); show(s.funnel, worn, hold); show(s.dark, new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide }), hold);
    hold.position.set(at.x, ground(at.x, at.z) - 1.9, at.z); hold.rotation.set(-0.07, Math.atan2(-at.tx, -at.tz) - 0.42, 0.2, 'YXZ'); this.root.add(hold);

    // The lighthouse on its rock.
    const l = place(LIGHT.s, LIGHT.side, LIGHT.off), foot = ground(l.x, l.z), base = show(skerry((x, z) => ground(l.x + x, l.z + z) - foot), rock); base.position.set(l.x, foot, l.z);
    const tower = new Group(); tower.position.set(l.x, foot + 1.6, l.z); show(lighthouse(), plain, tower); const lamp = show(new CylinderGeometry(0.62, 0.62, 1.4, 16).translate(0, 11.8, 0), this.lamp, tower); lamp.castShadow = false;
this.root.add(tower);
    // All houses, with the hut of the keeper. Smoke from two out of three chimneys.
    const by = place(LIGHT.s + 8, -1, 13), built = settlement(noise, [...plots, { what: HUT, x: by.x, z: by.z, turn: face(by) + Math.PI, n: 11 }], ground); this.root.add(joined(built.root));
    this.smoke(built.smoke.filter((_, n) => n % 3 !== 1).flatMap((s, n) => Array.from({ length: 14 }, (_, k) => [s.x, s.y, s.z, k / 14 + n * 0.13]).flat()));
  }

  /** Smoke from the chimneys: puffs that rise with the wind and thin out. */
  private smoke(at: number[]) {
    const chimney = attribute<'vec3'>('chimney', 'vec3'), phase = attribute<'float'>('phase', 'float'), t = fract(phase.add(this.time.mul(0.085)));
    const drift = vec3(t.mul(t).mul(5).add(sin(t.mul(9).add(phase.mul(40))).mul(0.25).mul(t)), t.mul(6.5), t.mul(t).mul(3)), view = cameraViewMatrix.mul(vec4(chimney.add(drift), 1));
    const thin = float(1).sub(t), seen = whole(smoothstep(0, 0.06, t).mul(0.3).mul(thin).mul(thin)), r = length(inPoint.sub(0.5)).mul(2);
    this.root.add(cloud({ chimney: new InstancedBufferAttribute(new Float32Array(at.filter((_, n) => n % 4 < 3)), 3), phase: new InstancedBufferAttribute(new Float32Array(at.filter((_, n) => n % 4 === 3)), 1) }, 3, {
      view, size: min(200, t.mul(3.2).add(0.6).mul(this.height).div(max(float(1), view.z.negate()))), colour: vec3(0.78, 0.8, 0.83), alpha: seen.mul(float(1).sub(smoothstep(0, 1, r))),
    }));
  }
  private readonly height = shared(800);

  update(time: number, height: number) { this.time.value = time; this.height.value = height; this.lamp.emissiveIntensity = 0.5 + 5 * Math.max(0, Math.sin(time * 1.5)) ** 16; }
}
/** Whether a stone of this size stays out of the channel, also of another part of the lap. */
const bankClear = (x: number, z: number, size: number) => { const p = nearest(x, z); return p.far - bank(p.s, p.side < 0 ? -1 : 1).edge > 0.3 + size * 0.9; };
