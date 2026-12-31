/** The shapes of the ground: the whole land, a finer piece that goes along with the camera, and the frozen sea around them. */
import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { CELL, LAND, type Snow } from '../../sim/snow-course.ts';

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const made = (at: Float32Array, normal: Float32Array | null, index: Uint32Array) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); if (normal) g.setAttribute('normal', new BufferAttribute(normal, 3)); g.setIndex(new BufferAttribute(index, 1)); return g; };

/** All land with a point for each point of the grid. */
export function landShape(snow: Snow) {
  const { width: W, height: H } = snow.grid, at = new Float32Array(W * H * 3), normal = new Float32Array(at.length), index = new Uint32Array((W - 1) * (H - 1) * 6);
  for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n += 3) { const x = LAND.x + i * CELL, z = LAND.z + j * CELL, g = snow.at(x, z), l = Math.hypot(g.dx, 1, g.dz); at[n] = x; at[n + 1] = g.y; at[n + 2] = z; normal[n] = -g.dx / l; normal[n + 1] = 1 / l; normal[n + 2] = -g.dz / l; }
  for (let j = 0, n = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++, n += 6) { const a = j * W + i, c = a + W; index[n] = a; index[n + 1] = index[n + 4] = c; index[n + 2] = index[n + 3] = a + 1; index[n + 5] = c + 1; }
  return made(at, normal, index);
}

/** Rings of squares around the camera, from fine to coarse: metres between points, and how far the ring reaches. All sizes fit the grid of the land, so the last ring ends exactly on its lines. */
export const RINGS = [[CELL / 8, 9], [CELL / 4, 18], [CELL / 2, 36]] as const;
/** The fine ground: x and z from its middle, and in y the metres between the points of its ring. The graphics card gives it its heights. */
export function nearShape() {
  const at: number[] = [], index: number[] = [];
  RINGS.forEach(([step, reach], k) => {
    const n = Math.round(reach / step), hole = k ? Math.round(RINGS[k - 1]![1] / step) : 0, from = at.length / 3, side = 2 * n + 1;
    // Points inside the hole are left over; nothing uses them.
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) at.push(i * step, step, j * step);
    for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) { if (i >= -hole && i < hole && j >= -hole && j < hole) continue; const a = from + (j + n) * side + i + n, c = a + side; index.push(a, c, a + 1, a + 1, c, c + 1); }
  });
  const g = made(new Float32Array(at), new Float32Array(at.length).map((_, n) => (n % 3 === 1 ? 1 : 0)), new Uint32Array(index)); g.boundingSphere = new Sphere(new Vector3(), 1e4); return g;
}

/** The sea: it begins at the height of the land at its border, runs flat within a few metres, and far out lies in long low swells of pressed ice. */
export function seaShape(snow: Snow) {
  const { width: W, height: H } = snow.grid, x1 = LAND.x + (W - 1) * CELL, z1 = LAND.z + (H - 1) * CELL, off = [1.5, 4, 8, 14, 22, 32, 46, 64, 88, 118, 156, 204, 262, 334, 424, 570];
  const lines = (a: number, b: number, n: number) => [...off.map((d) => a - d).reverse(), ...Array.from({ length: n }, (_, i) => a + i * CELL), ...off.map((d) => b + d)], xs = lines(LAND.x, x1, W), zs = lines(LAND.z, z1, H), o = off.length;
  const high = (x: number, z: number) => {
    const cx = Math.max(LAND.x, Math.min(x1, x)), cz = Math.max(LAND.z, Math.min(z1, z)), d = Math.hypot(x - cx, z - cz), wave = Math.sin(x * 0.021 + Math.sin(z * 0.013) * 2) * Math.sin(z * 0.017 + Math.sin(x * 0.011) * 2);
    return snow.height(cx, cz) * (1 - smooth(0, 30, d)) + (0.5 + 0.5 * wave) * 0.7 * smooth(40, 160, d);
  };
  const at = new Float32Array(xs.length * zs.length * 3), normal = new Float32Array(at.length), index: number[] = [], w = xs.length, up = new Vector3();
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const inI = i > o && i < o + W - 1, inJ = j > o && j < o + H - 1; if (inI && inJ) return;
    const n = (j * w + i) * 3, e = 0.4; at[n] = x; at[n + 1] = high(x, z); at[n + 2] = z; up.set(high(x - e, z) - high(x + e, z), 2 * e, high(x, z - e) - high(x, z + e)).normalize().toArray(normal, n);
  }));
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < w - 1; i++) { if (i >= o && i < o + W - 1 && j >= o && j < o + H - 1) continue; const a = j * w + i, c = a + w; index.push(a, c, a + 1, a + 1, c, c + 1); }
  return made(at, normal, new Uint32Array(index));
}
