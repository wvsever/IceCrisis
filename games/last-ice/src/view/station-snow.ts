import { BufferAttribute, BufferGeometry, CatmullRomCurve3, ConeGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { NodeMaterial } from 'three/webgpu';
import type { V3 } from '../sim/solid';
import { SHARE } from './light-shade';
import type { Kit, Parts } from './station-steel';
import { icicle } from './terrain';
import { attribute, cameraProjectionMatrix, clamp, color, Discard, dot, float, Fn, fract, max, mod, modelViewMatrix, positionGeometry, step, uv, varying, vec2, vec3, vec4 } from './tsl';

/** A number from 0 to 1 that is always the same for the same place. */
export const chance = (n: number) => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
/** Soft hills along a line, 0 to 1. */
const hills = (t: number, seed: number) => 0.5 + 0.28 * Math.sin(t * 1.9 + seed) + 0.17 * Math.sin(t * 4.7 + seed * 2.3) + 0.1 * Math.sin(t * 11.3 + seed * 1.7);

interface Edge { x: number; z: number; nx: number; nz: number; /** Metres along the edge. */ t: number }
/** Walks round a rectangle with rounded corners. */
function around(a: number, b: number, r: number, step: number): Edge[] {
  const out: Edge[] = []; let t = 0; const push = (x: number, z: number, nx: number, nz: number) => { const last = out.at(-1); if (last) t += Math.max(0.02, Math.hypot(x - last.x, z - last.z)); out.push({ x, z, nx, nz, t }); };
  const sides = [[1, 0, b], [0, 1, a], [-1, 0, b], [0, -1, a]] as const;
  sides.forEach(([nx, nz, half], s) => {
    const n = Math.max(1, Math.round((half - r) * 2 / step));
    // Along +Z on the east side, and so on round to the start.
    const dx = -nz, dz = nx, reach = nx ? a : b; for (let k = 0; k <= n; k++) { const v = (half - r) * (k / n * 2 - 1); push(nx * reach + dx * v, nz * reach + dz * v, nx, nz); }
    const [mx, mz] = sides[(s + 1) % 4]!; for (let k = 1; k < 4; k++) { const w = k * Math.PI / 8, c = Math.cos(w), d = Math.sin(w), ex = nx * c + mx * d, ez = nz * c + mz * d; push((nx + mx) * (a - r) + ex * r, (nz + mz) * (b - r) + ez * r, ex, ez); }
  });
  return out;
}
/** Joins closed rings of points into a smooth skin that looks up and out. */
function skin(rings: V3[][]): BufferGeometry {
  const n = rings[0]!.length, index: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + (k + 1) % n; index.push(a, b, a + n, b, b + n, a + n); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(rings.flat(2), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

export interface Cap { /** How far the snow may creep over the edge and hang down. */ lip?: number; thick?: number; ice?: number }
/** Settled snow on a flat top around the origin: thick and round, creeping over the edges, with icicles where it melts from below. It stays under 0.06 m, because she may walk there. */
export function cap(kit: Kit, parts: Parts, wide: number, long: number, at: V3, seed: number, look: Cap = {}) {
  const { lip = 0.2, thick = 0.035, ice = 1 } = look, a = wide / 2, b = long / 2, edge = around(a, b, Math.min(0.09, a * 0.4), 0.085), least = Math.min(a, b), spine = (e: Edge): [number, number] => [Math.sign(e.x) * Math.min(Math.abs(e.x), a - least), Math.sign(e.z) * Math.min(Math.abs(e.z), b - least)];
  const wave = (x: number, z: number) => thick * (0.9 + 0.45 * Math.sin(x * 1.7 + z * 0.6 + seed) * Math.sin(z * 1.3 - x * 0.4 + seed * 2) + 0.2 * Math.sin(x * 5.1 + z * 3.7 + seed));
  const total = edge.at(-1)!.t, hang = edge.map((e) => { const t = e.t * 2 * Math.PI / total, n = Math.max(1, Math.round(total / 3.2)), q = 0.5 + 0.3 * Math.sin(t * n + seed) + 0.16 * Math.sin(t * n * 3 + seed * 2.3) + 0.06 * Math.sin(t * n * 7 + seed * 1.7); return lip * Math.min(1, Math.max(0, q - 0.3) * 1.5) ** 1.15; }), rings: V3[][] = [];
  // Here and there a piece has broken off.
  for (const t of [1, 0.8, 0.6, 0.42, 0.28, 0.17]) rings.push(edge.map((e) => { const [sx, sz] = spine(e), x = e.x + (sx - e.x) * t, z = e.z + (sz - e.z) * t; return [x, wave(x, z), z]; }));
  for (const [out, down, share] of [[-0.06, 0.002, 0], [-0.02, 0.01, 0.02], [0.025, 0.026, 0.08], [0.06, 0.05, 0.24], [0.078, 0.07, 0.5], [0.078, 0.085, 0.76], [0.06, 0.098, 0.96], [0.03, 0.1, 1.02], [0.002, 0.088, 0.9]] as const) rings.push(edge.map((e, n) => { const h = hang[n]!, o = out > 0 ? out * (0.55 + h * 4) : out; return [e.x + e.nx * o, Math.max(-0.4, wave(e.x, e.z) - (out > 0 ? down * (0.4 + Math.min(1, h * 9)) : down) - h * share), e.z + e.nz * o]; }));
  const place = new Matrix4().makeTranslation(...at); parts.put(kit.snow, skin(rings), place);
  edge.forEach((e, n) => { const h = hang[n]!, c = chance(n * 3.1 + seed * 7); if (ice && h > 0.035 && c < 0.55 * ice) spike(kit, parts, [at[0] + e.x + e.nx * 0.026, at[1] - 0.055 - h * 0.95, at[2] + e.z + e.nz * 0.026], 0.05 + h * (0.5 + chance(n + seed) * 1.5), n); });
}
const shapes: BufferGeometry[] = [];
/** One icicle that hangs from a point. */
export function spike(kit: Kit, parts: Parts, at: V3, long: number, seed: number, fat = 1) {
  if (!shapes.length) shapes.push(icicle(6, 5), icicle(7, 7)); const r = (0.055 + long * 0.32) * fat;
  parts.put(kit.clear, shapes[long > 0.25 ? 1 : 0]!, new Matrix4().compose(new Vector3(at[0], at[1] + 0.012, at[2]), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), seed * 2.4), new Vector3(r, long, r)));
}
/** A row of icicles under an edge or a pipe. */
export function icicles(kit: Kit, parts: Parts, from: V3, to: V3, every: number, long: number, seed: number) {
  const a = new Vector3(...from), b = new Vector3(...to), n = Math.max(1, Math.round(a.distanceTo(b) / every));
  for (let k = 0; k < n; k++) { const c = chance(k * 5.3 + seed), t = (k + 0.2 + 0.6 * chance(k + seed * 3)) / n, group = 0.35 + 0.65 * hills(t * a.distanceTo(b) * 1.4, seed); if (c > 0.82) continue; const p = a.clone().lerp(b, t); spike(kit, parts, p.toArray() as V3, long * group * (0.25 + c * c * 1.2), k + seed); }
}

/** Snow blown against something that stands on the ground: steep at its foot, thin where she walks. */
export function drift(kit: Kit, x0: number, x1: number, z0: number, z1: number, y: number, high = 0.3, seed = x0 + z0) {
  const edge = around((x1 - x0) / 2, (z1 - z0) / 2, 0.03, 0.22), total = edge.at(-1)!.t, x = (x0 + x1) / 2, z = (z0 + z1) / 2, rings: V3[][] = [], air: number[] = [];
  const height = edge.map((e) => { const lee = 0.62 + 0.38 * Math.max(-1, Math.min(1, e.nx * 0.75 + e.nz * 0.6)), t = e.t * 2 * Math.PI / total, m = Math.max(1, Math.round(total / 5)), q = 0.5 + 0.3 * Math.sin(t * m + seed) + 0.17 * Math.sin(t * m * 2 + seed * 2.3) + 0.07 * Math.sin(t * m * 5 + seed * 1.7); return high * (0.16 + 0.84 * q) * lee; });
  for (const d of [-0.06, 0, 0.05, 0.11, 0.18, 0.28, 0.42, 0.62, 0.9, 1.3]) rings.push(edge.map((e, n) => {
    const h = height[n]!, far = 0.75 + 0.5 * hills(e.t * 0.9, seed + 4), k = d <= 0 ? 1 - d * 0.6 : Math.exp(-((d / (0.2 * far)) ** 0.95)) + 0.05 * Math.max(0, 1 - d), o = d * (d > 0.3 ? far : 1);
    air.push(kit.stage.first ? 0.2 * Math.min(1, Math.max(0, (Math.abs(x + e.x) - 14) / 6)) : 0, 0, 0.95 * Math.max(0.35, 1 - d * 0.5)); return [x + e.x + e.nx * o, y + h * k - 0.018 - 0.05 * Math.min(1, d) ** 2, z + e.z + e.nz * o];
  }));
  const g = skin(rings); g.setAttribute('air', new BufferAttribute(new Float32Array(air), 3)); kit.drifts.push(g);
}

/** A stain on the snow, flat. `kind`: 0 meltwater, 1 oil and dirt, 3 rust. */
export function stain(kit: Kit, kind: 0 | 1 | 3, x: number, z: number, wide: number, long: number, turn = 0, y = 2.035) {
  const g = new PlaneGeometry(wide, long).rotateX(-Math.PI / 2), at = g.attributes.uv!;
  for (let n = 0; n < at.count; n++) at.setX(n, kind + 0.001 + at.getX(n) * 0.998);
  g.setAttribute('fade', new Float32BufferAttribute(new Array(at.count).fill(1), 1));
  kit.flat.put(kit.stain, g, new Matrix4().makeRotationY(turn).setPosition(x, y + kind * 0.003, z));
}
const WIDE = { 2: 2.6, 4: 0.62, 5: 1.9 } as const; let layer = 0;
/** Prints along a path; they fade at both ends: 2 the belts of the snow vehicle, 4 the boots of one person, 5 a path that many have trodden. */
export function prints(kit: Kit, kind: 2 | 4 | 5, points: [number, number][], y = 2, wide: number = WIDE[kind]) {
  const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal'), long = curve.getLength(), n = Math.max(2, Math.round(long / 0.3)), p: number[] = [], across: number[] = [], normal: number[] = [], fades: number[] = [], index: number[] = [], high = y + 0.022 + (layer++ % 9) * 0.0016;
  for (let k = 0; k <= n; k++) {
    const at = curve.getPointAt(k / n), d = curve.getTangentAt(k / n), v = (k / n) * long, fade = Math.min(1, v / 1.1, (long - v) / 1.1) * 0.95 + 0.05;
    for (const s of [0, 1]) { p.push(at.x + d.z * (s - 0.5) * wide, high, at.z - d.x * (s - 0.5) * wide); across.push(kind + 0.001 + s * 0.998, v); normal.push(0, 1, 0); fades.push(fade); }
    if (k) { const b = k * 2; index.push(b - 2, b, b - 1, b - 1, b, b + 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(across, 2)); g.setAttribute('normal', new Float32BufferAttribute(normal, 3)); g.setAttribute('fade', new Float32BufferAttribute(fades, 1)); g.setIndex(index); kit.flat.put(kit.stain, g);
}

/** Drops that fall from icicles while there is heat. Each source: where from, and how far down. */
export function drips(kit: Kit, sources: [V3, number][]) {
  const g = new InstancedBufferGeometry(), p: number[] = [], look: number[] = []; for (const [at, fall] of sources) for (let n = 0; n < 2; n++) { p.push(...at); look.push(fall, chance(at[0] * 3 + at[2] + n * 0.37) * 7); }
  const card = new PlaneGeometry(1, 1); g.index = card.index; g.attributes = { ...card.attributes }; g.setAttribute('root', new InstancedBufferAttribute(new Float32Array(p), 3)); g.setAttribute('look', new InstancedBufferAttribute(new Float32Array(look), 2)); g.instanceCount = p.length / 3;
  // Each drop is a card that faces the camera, 1.5 to 14 points wide.
  const from = attribute('look', 'vec2'), t = mod(kit.time.add(from.y), fract(from.y).mul(2).add(2.6)), down = t.mul(t).mul(4.9), eye = modelViewMatrix.mul(vec4(attribute('root', 'vec3').sub(vec3(0, down, 0)), 1)), there = varying(step(down, from.x).mul(step(0.5, kit.power)));
  const m = Object.assign(new NodeMaterial(), { name: 'station blown snow', transparent: true, depthWrite: false, fog: false });
  m.vertexNode = Fn(() => { const e = eye.toVar(), c = cameraProjectionMatrix.mul(e).toVar(), wide = clamp(float(26).div(max(0.3, e.z.negate())), 1.5, 14); return vec4(c.xy.add(positionGeometry.xy.mul(wide).mul(2).div(SHARE.size).mul(c.w)), c.zw); })();
  m.fragmentNode = Fn(() => { const q = uv().sub(0.5).mul(vec2(3.2, 1.5)), r = dot(q, q).toVar(); Discard(there.lessThan(0.5).or(r.greaterThan(0.5))); return vec4(color(0xd8ecf4).mul(r.oneMinus()), 0.8); })();
  const drops = new Mesh(g, m); drops.frustumCulled = false; kit.stage.scene.add(drops);
}
export const cone = (r: number, h: number, sides = 12) => new ConeGeometry(r, h, sides);
/** Snow that lies along the top of a pipe, a tank or a cable tray: thickest in the middle, broken where it has slid off. */
export function saddle(kit: Kit, parts: Parts, from: V3, to: V3, r: number, seed = 0, thick = 0.035, share = 0.75) {
  const a = new Vector3(...from), d = new Vector3(...to).sub(a), long = d.length(), n = Math.max(3, Math.round(long / Math.max(0.09, r * 0.35))), m = 8, p: number[] = [], index: number[] = []; d.normalize();
  const side = new Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(side), limit = 1 - share;
  for (let k = 0; k <= n; k++) {
    const v = (k / n) * long, q = Math.max(0, Math.min(1, (hills(v * 1.3, seed) - limit * 0.75) * 5)) * Math.min(1, v * 6, (long - v) * 6), wide = (0.35 + 0.75 * q) * (0.85 + 0.25 * hills(v * 3, seed + 2));
    for (let j = 0; j <= m; j++) { const t = (j / m) * 2 - 1, w = t * wide, h = q * thick * (1 - t * t) ** 0.6 * (0.8 + 0.4 * hills(v * 2.2 + t, seed)) - 0.006 - (q <= 0.02 ? 0.02 : 0), o = r + h, e = a.clone().addScaledVector(d, v).addScaledVector(side, Math.sin(w) * o).addScaledVector(up, Math.cos(w) * o); p.push(e.x, e.y, e.z); if (k && j) { const i = k * (m + 1) + j; index.push(i, i - 1, i - m - 1, i - 1, i - m - 2, i - m - 1); } }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals(); parts.put(kit.snow, g);
}
