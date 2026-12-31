/** What makes the parts of the lap differ: a stony shore with a village, basalt columns, a ship in the ice, a lighthouse. Nothing here can be hit. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping, SRGBColorSpace, Vector2, Vector3, type Material, type Texture,
} from 'three';
import { attribute, cameraViewMatrix, float, fract, length, max, min, sin, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bank, between, LENGTH, nearest, pointAt } from '../sim/pack-ice.ts';
import { rough } from './calving.ts';
import { surface } from './land.ts';
import { iceMaterial } from './ice.ts';
import { wreckSteel } from './wreck-steel.ts';
import { cloud, inPoint, whole } from './particles.ts';

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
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

const flat = (g: BufferGeometry) => { const f = g.toNonIndexed(); f.computeVertexNormals(); return f; };
let seed = 29; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const paint = (g: BufferGeometry, colour: number) => { const flat = g.index ? g.toNonIndexed() : g, c = new Color(colour), n = flat.attributes.position!.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); flat.setAttribute('color', new BufferAttribute(a, 3)); return flat; };
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: number) => { const g = new BoxGeometry(w, h, d); g.translate(x, y, z); return paint(g, colour); };
export const pole = (r: number, a: Vector3, b: Vector3, colour: number, r2 = r) => { const d = b.clone().sub(a), g = new CylinderGeometry(r2, r, d.length(), 7); g.translate(0, d.length() / 2, 0); g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); return paint(g, colour); };
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

const TRIM = 0xd8d6ca, WOOD = 0x6d5a45, SNOW = 0xe4ecf2;
/** A wooden house with its long side along x and its front towards +z. Returns the walls, and what is not made of boards. */
export function house(w: number, d: number, h: number, colour: number) {
  const top = h + d * 0.48, walls: BufferGeometry[] = [], rest: BufferGeometry[] = [], shell = new BoxGeometry(w, h, d); shell.translate(0, h / 2, 0);
  // Boards run level: one repeat of the picture is a metre.
  const uv = (g: BufferGeometry) => { const f = g.index ? g.toNonIndexed() : g, p = f.attributes.position!, n = f.attributes.normal!, a = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) a.set([Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i), p.getY(i)], i * 2); f.setAttribute('uv', new BufferAttribute(a, 2)); return paint(f, colour); };
  walls.push(uv(shell));
  for (const k of [1, -1]) {
    const x = (w / 2) * k, g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(k > 0 ? [x, h, d / 2, x, h, -d / 2, x, top, 0] : [x, h, -d / 2, x, h, d / 2, x, top, 0]), 3)); g.computeVertexNormals(); g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2)); walls.push(uv(g));
    // Roof with snow on it, and boards along the gable.
    const run = Math.hypot(d / 2, top - h) + 0.45, slope = Math.atan2(top - h, d / 2), side = (thick: number, long: number, lift: number, colour: number) => { const r = new BoxGeometry(long, thick, run); r.translate(0, lift, run / 2 - 0.02); r.rotateX(slope); if (k < 0) r.rotateY(Math.PI); r.translate(0, top, 0); return paint(r, colour); };
    rest.push(side(0.12, w + 0.7, 0.02, 0x3b3a3c), side(0.15, w + 0.25, 0.14, SNOW));
    // Visible eaves, snow lips and irregular wind-scoured patches, all following the roof slope.
    for (let i = 0; i < 5; i++) {
      const x = ((i + 0.5) / 5 - 0.5) * w, length = 0.48 + 0.32 * Math.sin(i * 2.7 + w);
      const lip = new BoxGeometry(w / 5 * 0.94, 0.12 + 0.06 * (i % 3), length);
      lip.translate(x, 0.19, run - length / 2 - 0.15); lip.rotateX(slope); if (k < 0) lip.rotateY(Math.PI); lip.translate(0, top, 0);
      rest.push(paint(lip, i % 2 ? 0xd5e1e9 : SNOW));
    }
    rest.push(box(w + 0.52, 0.14, 0.12, 0, h - 0.05, k * (d / 2 + 0.18), 0x45464a));
    for (const e of [1, -1]) rest.push(box(0.14, h, 0.14, (w / 2) * k, h / 2, (d / 2) * e, TRIM));
  }
  rest.push(box(w + 0.15, 2.2, d + 0.15, 0, -1.05, 0, 0x5b5a58));
  // Timber sill and individually coloured foundation stones break up the concrete-looking plinth.
  for (const k of [-1, 1]) {
    rest.push(box(w + 0.18, 0.18, 0.11, 0, 0.08, k * (d / 2 + 0.05), WOOD));
    for (let i = 0; i < Math.ceil(w / 0.65); i++) {
      const n = Math.ceil(w / 0.65), x = ((i + 0.5) / n - 0.5) * w;
      rest.push(box(w / n * 0.91, 0.29, 0.13, x, -0.15 - (i % 2) * 0.12, k * (d / 2 + 0.08), [0x585a59, 0x686660, 0x44494a][i % 3]!));
    }
  }
  const glass: BufferGeometry[] = [], window = (x: number, y: number, z: number, turned: boolean) => { const a = turned ? [0.08, 0.95, 0.85] : [0.85, 0.95, 0.08], b = turned ? [0.12, 0.72, 0.62] : [0.62, 0.72, 0.12]; rest.push(box(a[0]!, a[1]!, a[2]!, x, y, z, TRIM)); glass.push(box(b[0]!, b[1]!, b[2]!, x, y, z, 0xffffff)); rest.push(box(turned ? 0.14 : 0.05, 0.72, turned ? 0.05 : 0.14, x, y, z, TRIM), box(turned ? 0.15 : 0.72, 0.045, turned ? 0.72 : 0.15, x, y + 0.12, z, TRIM), box(turned ? 0.22 : 0.98, 0.09, turned ? 0.98 : 0.22, x, y - 0.48, z, TRIM)); };
  const many = Math.max(2, Math.floor(w / 1.7)); for (let n = 0; n < many; n++) { const x = ((n + 0.5) / many - 0.5) * w; if (n === 1) rest.push(box(0.95, 1.95, 0.1, x, 1, d / 2, TRIM), box(0.75, 1.8, 0.14, x, 0.95, d / 2, 0x3f4a4d), box(1.5, 0.3, 1, x, -0.1, d / 2 + 0.5, WOOD)); else window(x, 1.45, d / 2, false); window(x, 1.45, -d / 2, false); }
  for (const k of [1, -1]) { window((w / 2) * k, 1.45, 0, true); if (top > 4) window((w / 2) * k, h + 0.55, 0, true); }
  rest.push(box(0.55, 1.5, 0.55, w * 0.24, top + 0.15, -0.3, 0x6e4a3f), box(0.65, 0.12, 0.65, w * 0.24, top + 0.92, -0.3, SNOW));
  return { walls, rest, glass, smoke: v(w * 0.24, top + 1.1, -0.3) };
}

/** An old steamer: 32 metres long, bow towards +z, keel at the bottom. */
export function ship() {
  const N = 36, M = 9, H = 5.4, at: number[] = [], deck: number[] = [], beam = (t: number) => 3.7 * Math.min(1, Math.pow(Math.max(0, t) * 5, 0.45) * 0.93 + t * 0.07) * Math.pow(Math.max(0, 1 - Math.max(0, (t - 0.6) / 0.4) ** 2.2), 0.75) + 0.04, sheer = (t: number) => 1.5 * Math.max(0, (t - 0.45) / 0.55) ** 2 + 0.5 * Math.max(0, (0.25 - t) / 0.25) ** 2;
  for (let i = 0; i <= N; i++) for (let j = -M; j <= M; j++) { const t = i / N, a = (Math.abs(j) / M) * Math.PI * 0.5, y = (H + sheer(t)) * (1 - Math.cos(a)) ** 0.8, fine = 0.55 + 0.45 * smooth(0, 0.6, y / H) * 1, x = Math.sign(j) * beam(t) * Math.sin(a) ** 0.55 * (t > 0.7 || t < 0.15 ? fine : 1), rake = t > 0.8 ? ((t - 0.8) / 0.2) * (y / H) * 2.2 : t < 0.12 ? -((0.12 - t) / 0.12) * (y / H) * 1.4 : 0; at.push(x, y, (t - 0.5) * 32 + rake); }
  for (let i = 0; i <= N; i++) for (let j = -1; j <= 1; j++) { const t = i / N, rake = t > 0.8 ? ((t - 0.8) / 0.2) * 2.1 : t < 0.12 ? -((0.12 - t) / 0.12) * 1.3 : 0; deck.push(j * beam(t) * 0.985, H + sheer(t) - 0.75 + (j ? 0 : 0.12), (t - 0.5) * 32 + rake); }
  const hull = mergeGeometries([surface(at, M * 2, N, false), surface(deck, 2, N, false, true)])!, upper = (list: BufferGeometry[]) => mergeGeometries(list.map((g) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv'); return f; }))!;
  const plain = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new BoxGeometry(w, h, d); g.translate(x, y, z); return g; }, tube = (r: number, h: number, x: number, y: number, z: number, lean = 0) => { const g = new CylinderGeometry(r * 0.94, r, h, 16); g.translate(0, h / 2, 0); g.rotateX(lean); g.translate(x, y, z); return g; };
  const pale = upper([plain(5, 2.4, 9, 0, H + 0.6, -6.5), plain(5.8, 0.16, 10, 0, H + 1.88, -6.5), plain(3.8, 2.1, 3.6, 0, H + 3, -3.9), plain(4.5, 0.16, 4.4, 0, H + 4.12, -3.9), plain(2.2, 0.9, 2.6, 0, H, 6)]);
  const dark: BufferGeometry[] = [];
  // Follow the actual hull mesh for the rubbing strakes and accommodation portholes.
  const hullPoint = (row: number, column: number) => { const i = (row * (M * 2 + 1) + column + M) * 3; return v(at[i]!, at[i + 1]!, at[i + 2]!); };
  for (const k of [-1, 1]) {
    for (let i = 3; i < N - 2; i++) {
      const a = hullPoint(i, k * M), b = hullPoint(i + 1, k * M);
      a.x += k * 0.035; b.x += k * 0.035;
      dark.push(pole(0.055, a, b, 0x392c25));
    }
    for (const i of [6, 8, 10, 12, 14]) {
      const a = hullPoint(i, k * (M - 1)); a.x += k * 0.035;
      const b = a.clone().add(v(k * 0.055, 0, 0));
      dark.push(pole(0.14, a, b, 0x5d493b), pole(0.095, b, b.clone().add(v(k * 0.025, 0, 0)), 0x161b1c));
    }
    // Empty lifeboat davits and a short ladder on the accommodation block.
    for (const z of [-8.7, -5.8]) dark.push(pole(0.075, v(k * 2.8, H + 0.1, z), v(k * 2.8, H + 2.2, z), 0x58463a), pole(0.055, v(k * 2.8, H + 2.2, z), v(k * 3.4, H + 2.6, z), 0x58463a));
    for (const z of [-10.2, -9.65]) dark.push(pole(0.035, v(k * 2.59, H - 0.25, z), v(k * 2.59, H + 1.65, z), 0x51483e));
    for (let i = 0; i < 7; i++) dark.push(pole(0.026, v(k * 2.64, H - 0.12 + i * 0.26, -10.2), v(k * 2.64, H - 0.12 + i * 0.26, -9.65), 0x51483e));
  }
  // Deck fittings, cargo hatches, paired bollards and weathered rail stanchions.
  for (const z of [1.5, 4.1, 10.4]) {
    dark.push(box(2.2, 0.24, 1.45, 0, H - 0.45, z, 0x4d4136), box(2.05, 0.08, 1.28, 0, H - 0.28, z, 0x746657));
    for (const k of [-1, 1]) dark.push(pole(0.11, v(k * 1.6, H - 0.65, z), v(k * 1.6, H - 0.08, z), 0x302a25, 0.15));
  }
  for (const k of [1, -1]) { for (let n = 0; n < 6; n++) dark.push(box(0.1, 0.62, 0.62, 2.5 * k, H + 0.95, -10 + n * 1.45, 0x11161a)); for (let n = 0; n < 2; n++) dark.push(box(0.1, 0.8, 1.1, 1.9 * k, H + 3.3, -4.7 + n * 1.6, 0x11161a)); for (let n = 0; n < 11; n++) dark.push(pole(0.035, v(3.45 * k, H - 0.1, -9 + n * 1.7), v(3.45 * k, H + 0.75, -9 + n * 1.7), 0x3c2a22)); dark.push(pole(0.035, v(3.45 * k, H + 0.75, -9), v(3.45 * k, H + 0.75, 8), 0x3c2a22), pole(0.02, v(3.3 * k, H, 5), v(0, H + 9, 7.5), 0x22201f), pole(0.02, v(3.3 * k, H, 9), v(0, H + 9, 7.5), 0x22201f)); }
  for (let n = 0; n < 3; n++) dark.push(box(0.95, 0.8, 0.1, -1.2 + n * 1.2, H + 3.3, -2.08, 0x11161a));
  dark.push(pole(0.19, v(0, H - 0.7, 7.5), v(0, H + 10, 7.5), 0x4a3a2e, 0.09), pole(0.16, v(0, H + 1.5, -12.2), v(0, H + 8, -12.2), 0x4a3a2e, 0.08), pole(0.1, v(0, H + 1.2, 7.4), v(1.4, H + 5.5, 1.5), 0x4a3a2e, 0.07), pole(0.02, v(0, H + 9.6, 7.5), v(0, H + 7.8, -12.2), 0x22201f), pole(0.02, v(0, H + 9.6, 7.5), v(0, H + 1.4, 17.5), 0x22201f));
  return { hull, pale, funnel: upper([tube(0.85, 4, 0, H + 1.9, -7.4, -0.1), tube(0.95, 0.35, 0, H + 5.1, -7.75, -0.1)]), dark: mergeGeometries(dark)! };
}

/** A tower of 13 metres with red and white bands, a gallery and a lantern. */
export function lighthouse() {
  const parts: BufferGeometry[] = [], round = (points: [number, number][], colour: number) => paint(new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), 28), colour), wide = (y: number) => 2.15 - y * 0.085;
  for (let n = 0; n < 5; n++) parts.push(round([[wide(n * 2.1), n * 2.1], [wide(n * 2.1 + 2.1), n * 2.1 + 2.1]], n % 2 ? 0xd2cec4 : 0x8a2620));
  parts.push(round([[1.2, 10.5], [2, 10.7], [2, 10.95], [0, 10.95]], 0x2c2f33), round([[1.35, 12.75], [1.3, 13], [0.7, 13.7], [0.12, 14], [0.1, 14.6], [0, 14.7]], 0x6f1d18));
  for (let n = 0; n < 12; n++) { const a = (n / 12) * 6.283, b = ((n + 1) / 12) * 6.283; parts.push(pole(0.03, v(Math.cos(a) * 1.9, 10.9, Math.sin(a) * 1.9), v(Math.cos(a) * 1.9, 11.8, Math.sin(a) * 1.9), 0x2c2f33), pole(0.025, v(Math.cos(a) * 1.9, 11.8, Math.sin(a) * 1.9), v(Math.cos(b) * 1.9, 11.8, Math.sin(b) * 1.9), 0x2c2f33)); if (n % 2) parts.push(pole(0.04, v(Math.cos(a) * 1.12, 10.9, Math.sin(a) * 1.12), v(Math.cos(a) * 1.12, 12.8, Math.sin(a) * 1.12), 0x2c2f33)); }
  for (let n = 0; n < 3; n++) { const a = 0.4 + n * 2.1, y = 2.6 + n * 3; const g = new BoxGeometry(0.5, 0.8, 0.14); g.translate(0, y, wide(y) - 0.02); g.rotateY(a); parts.push(paint(g, 0x1a2024)); }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g; }))!;
}

/** Level boards with a gap between them. */
export function boards(noise: Texture) {
  const { data, width: size } = noise.image as { data: Uint8Array; width: number }, c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!, p = x.createImageData(256, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const row = Math.floor(j / 51.2), part = (j / 51.2) % 1, grain = data[(((j * 5) % size) * size + ((i + row * 71) % size)) * 4]! / 255, k = (part < 0.07 ? 0.42 : part < 0.14 ? 0.8 : 1) * (0.78 + grain * 0.3 + ((row * 37) % 5) * 0.02); p.data.set([255 * Math.min(1, k), 255 * Math.min(1, k), 255 * Math.min(1, k), 255], (j * 256 + i) * 4); }
  x.putImageData(p, 0, 0); const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Coast {
  readonly root = new Group();
  private readonly time = uniform(0);
  private readonly lamp = new MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffd98a, emissiveIntensity: 1 });

  constructor(noise: Texture, ground: (x: number, z: number) => number) {
    seed = 29; // Identical scenery when the view is reconstructed.
    const rock = iceMaterial(noise, { light: 0x6b6762, deep: 0x26292b, glow: 0, rough: 0.6, snow: 0.95, geology: 'rock' }), basalt = iceMaterial(noise, { light: 0x535250, deep: 0x222528, glow: 0, rough: 0.69, snow: 0.92, geology: 'rock' });
    const plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), wood = new MeshStandardMaterial({ vertexColors: true, map: boards(noise), roughness: 0.85 }), glass = new MeshStandardMaterial({ color: 0x3a2f22, emissive: 0xffb75e, emissiveIntensity: 0.75, roughness: 0.2 });
    const show = (g: BufferGeometry, m: Material, to = this.root) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const spread = (g: BufferGeometry, m: Material, list: Matrix4[]) => { if (!list.length) return; const o = new InstancedMesh(g, m, list.length); list.forEach((q, n) => o.setMatrixAt(n, q)); o.castShadow = o.receiveShadow = true; this.root.add(o); };
    const up = v(0, 1, 0), turned = (x: number, y: number, z: number, a: number, w: number, h = w, d = w) => new Matrix4().compose(v(x, y, z), new Quaternion().setFromAxisAngle(up, a), v(w, h, d));

    // The village: houses in two loose rows with their fronts to the water.
    const walls: BufferGeometry[] = [], rest: BufferGeometry[] = [], panes: BufferGeometry[] = [], smoke: number[] = [], put = (list: BufferGeometry[], from: BufferGeometry[], m: Matrix4) => from.forEach((g) => { const f = g.index ? g.toNonIndexed() : g; f.applyMatrix4(m); list.push(f); });
    const face = (p: { tx: number; tz: number }) => Math.atan2(p.tz * -1, p.tx) + Math.PI; // Front (+z) towards the middle of the channel, seen from the left bank.
    ([[0.091, 9, 0x7c231c, 6.4], [0.1, 15, 0xa87630, 5.4], [0.107, 7.5, 0x35566e, 5.6], [0.128, 8.5, 0x7c231c, 7.6], [0.121, 19, 0x3f5a47, 5.6], [0.138, 16, 0xe0ddd2, 6], [0.142, 7.5, 0xa87630, 5.2], [0.152, 10, 0x35566e, 6.2], [0.113, 27, 0x7c231c, 5.6], [0.133, 29, 0x7d4a2c, 5.4], [0.158, 21, 0x7c231c, 5.6]] as const).forEach(([part, off, colour, wide], n) => {
      const p = place(part * LENGTH, -1, off + 2), h = house(wide, 4.4 + (n % 3) * 0.4, 2.5 + (n % 4 === 3 ? 1.4 : 0), colour), m = turned(p.x, ground(p.x, p.z) + 0.25, p.z, face(p) + (random() - 0.5) * 0.5, 1);
      put(walls, h.walls, m); put(rest, h.rest, m); put(panes, h.glass, m); if (n % 3 !== 1) { const s = h.smoke.applyMatrix4(m); for (let k = 0; k < 14; k++) smoke.push(s.x, s.y, s.z, k / 14 + n * 0.13); }
    });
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
    for (const list of [rest, panes]) list.forEach((g) => g.deleteAttribute('uv'));
    show(mergeGeometries(walls)!, wood); show(mergeGeometries(rest)!, plain); show(mergeGeometries(panes)!, glass);
    this.smoke(smoke);

    // Boulders and outcrops along the stony shores, larger further inland.
    const stones = [2, 9, 15].map((n) => rough(new IcosahedronGeometry(1, 1), 0.2, n)), lists: Matrix4[][] = [[], [], []];
    for (let s = 0; s < LENGTH; s += 0.8) for (const side of [1, -1]) {
      const much = stony(s, side); if (much < 0.2 || isOpen(s, side) || Math.abs(between(LIGHT.s, s)) < 3) continue; const houses = level(s, side) > 0.1;
      for (const [chance, from, deep, least, most] of [[0.85, 0.7, 2.6, 0.25, 0.8], [0.4, 1.8, 4, 0.6, 1.5], [houses ? 0 : 0.13, 7, 24, 1.2, 3.6]] as const) if (random() < chance * much) { const p = place(s, side, from + random() * deep), size = least + random() ** 2 * (most - least); if (bankClear(p.x, p.z, size)) lists[Math.floor(random() * 3)]!.push(turned(p.x, ground(p.x, p.z) + size * 0.12, p.z, random() * 6, size * (0.9 + random() * 0.5), size * (0.55 + random() * 0.4), size)); }
    }
    stones.forEach((g, n) => spread(g, rock, lists[n]!));

    // Basalt columns: six-sided, in steps, highest in the middle.
    const columns: Matrix4[][] = [[], [], []], mid = place(COLUMNS.s, COLUMNS.side, 9);
    for (let i = -17; i <= 17; i++) for (let j = -7; j <= 7; j++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * 1.2, z = j * 1.04, far = Math.hypot(x / 19, z / 7.4) + (random() - 0.5) * 0.16; if (far > 1) continue;
      const wx = mid.x + mid.tx * x - mid.tz * z, wz = mid.z + mid.tz * x + mid.tx * z; if (!bankClear(wx, wz, 0.4)) continue; const high = Math.max(0.6, Math.round((1 - far ** 1.7) * 9.5 * (0.72 + 0.28 * Math.sin(x * 0.23 + z * 0.3 + 2.4)) * 2.2) / 2.2 + random() * 0.55);
      const width = 0.64 + random() * 0.085, variant = Math.floor(random() * 3);
      columns[variant]!.push(turned(wx, ground(wx, wz) - 0.5, wz, -Math.atan2(mid.tz, mid.tx) + Math.PI / 6 + (random() - 0.5) * 0.11, width, high + 0.5, width));
    }
    // Three shared irregular column profiles retain instancing while breaking identical silhouettes.
    for (let n = 0; n < columns.length; n++) {
      const g = new CylinderGeometry(0.94 + n * 0.018, 1, 1, 6, 3).translate(0, 0.5, 0), p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), radial = 1 + 0.035 * Math.cos(a * 2 + n * 2.1 + y * 5);
        p.setXYZ(i, x * radial, y + (y > 0.98 ? 0.025 * Math.sin(a * 2 + n) * Math.min(1, Math.hypot(x, z)) : 0), z * radial);
      }
      spread(flat(g), basalt, columns[n]!);
    }

    // The ship, leaning over with its bow towards those who come from the tunnel.
    const s = ship(), hold = new Group(), at = place(SHIP.s, SHIP.side, SHIP.off), rust = wreckSteel(noise), white = iceMaterial(noise, { light: 0xc9c4b6, deep: 0x7b5139, glow: 0, rough: 0.7, snow: 1 }), black = iceMaterial(noise, { light: 0x7a3426, deep: 0x1d1918, glow: 0, rough: 0.6, snow: 0.8 });
    rust.side = DoubleSide; show(s.hull, rust, hold); show(s.pale, white, hold); show(s.funnel, black, hold); s.dark.deleteAttribute('uv'); show(s.dark, plain, hold);
    hold.position.set(at.x, ground(at.x, at.z) - 1.9, at.z); hold.rotation.set(-0.07, Math.atan2(-at.tx, -at.tz) - 0.42, 0.2, 'YXZ'); this.root.add(hold);

    // The lighthouse on its rock.
    const l = place(LIGHT.s, LIGHT.side, LIGHT.off), foot = ground(l.x, l.z), base = show(rough(new IcosahedronGeometry(1, 2), 0.13, 5), rock); base.position.set(l.x, foot, l.z); base.scale.set(6, 2.3, 5.4);
    const tower = new Group(); tower.position.set(l.x, foot + 1.6, l.z); show(lighthouse(), plain, tower); const lamp = show(new CylinderGeometry(0.62, 0.62, 1.4, 16).translate(0, 11.8, 0), this.lamp, tower); lamp.castShadow = false;
    const hut = house(4.2, 3.6, 2.3, 0xe0ddd2), by = place(LIGHT.s + 8, -1, 13), m = turned(by.x, ground(by.x, by.z) + 0.3, by.z, face(by), 1), a: BufferGeometry[] = [], b: BufferGeometry[] = []; put(a, hut.walls, m); put(b, hut.rest, m); b.forEach((g) => g.deleteAttribute('uv')); show(mergeGeometries(a)!, wood); show(mergeGeometries(b)!, plain); this.root.add(tower);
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
  private readonly height = uniform(800);

  update(time: number, height: number) { this.time.value = time; this.height.value = height; this.lamp.emissiveIntensity = 0.5 + 5 * Math.max(0, Math.sin(time * 1.5)) ** 16; }
}
/** Whether a stone of this size stays out of the channel, also of another part of the lap. */
const bankClear = (x: number, z: number, size: number) => { const p = nearest(x, z); return p.far - bank(p.s, p.side < 0 ? -1 : 1).edge > 0.3 + size * 0.9; };
