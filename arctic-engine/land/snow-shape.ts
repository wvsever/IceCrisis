/** The shapes of the ground: the whole land, a finer piece that goes along with the camera, and the frozen sea around them. */
import { Box3, BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { smooth } from '../core/rolling.ts';
import type { Ground } from '../sim/ground.ts';

const made = (at: Float32Array, normal: Float32Array | null, index: Uint32Array) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); if (normal) g.setAttribute('normal', new BufferAttribute(normal, 3)); g.setIndex(new BufferAttribute(index, 1)); return g; };

/** Squares of the grid along the side of one piece of the land. */
const PIECE = 56;
/** How far a point moves for the shadow, in squares of the grid: enough for the next point of any line across the grid. */
const MOST = 0.9;
/**
 * Where the land stands highest against the sun near a point of the grid: metres from that point towards the sun, and the height there.
 * The edge of a shadow is this line. A mesh with points only on the grid cuts it off between them, and the low sun draws that out to teeth.
 */
function brow(snow: Ground, x: number, z: number, sx: number, sz: number, climb: number) {
  let t = 0; const e = snow.cell / 2, rise = (d: number) => { const g = snow.at(x + sx * d, z + sz * d); return g.dx * sx + g.dz * sz - climb; };
  for (let k = 0; k < 3; k++) { const bend = (rise(t + e) - rise(t - e)) / (2 * e); if (bend > -0.02) return 0; t -= rise(t) / bend; if (Math.abs(t) > 2 * MOST * snow.cell) return 0; }
  return Math.abs(t) <= MOST * snow.cell ? t : 0;
}
/** A piece of the land, drawn from some distance on with fewer points; `parts` are the finer pieces that lie in its place nearer by. */
export interface LandPiece { readonly shape: BufferGeometry; /** Metres from the eye from which it will do. */ readonly from: number; readonly parts: readonly LandPiece[] }
/** Every so many points of the grid, and metres from which that is seen as the whole: there the squares are about five points of a picture of 1080 lines. */
const COARSE = [[2, 380], [4, 850]] as const;
/** All land with a point for each point of the grid, in pieces that share their points, so what nobody sees is not drawn. `brow` is where each point goes for the shadow of this sun: how far towards it, and how high. */
export const landShapes = (snow: Ground, sun: { readonly x: number; readonly y: number; readonly z: number }): BufferGeometry[] => { const all: BufferGeometry[] = [], add = (p: LandPiece) => { if (p.parts.length) p.parts.forEach(add); else all.push(p.shape); }; landPieces(snow, sun).forEach(add); return all; };
/** The same land as a tree: each piece in coarser form, with four finer ones for when the eye is near. */
export function landPieces(snow: Ground, sun: { readonly x: number; readonly y: number; readonly z: number }): LandPiece[] {
  const { area: LAND, cell: CELL } = snow, { width: W, height: H } = snow.grid, at = new Float32Array(W * H * 3), normal = new Float32Array(at.length);
  for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n += 3) { const x = LAND.x + i * CELL, z = LAND.z + j * CELL, g = snow.at(x, z), l = Math.hypot(g.dx, 1, g.dz); at[n] = x; at[n + 1] = g.y; at[n + 2] = z; normal[n] = -g.dx / l; normal[n + 1] = 1 / l; normal[n + 2] = -g.dz / l; }
  // Only where the land bends enough to be a brow, and the sun is about as low as it slopes.
  const level = Math.hypot(sun.x, sun.z) || 1, sx = sun.x / level, sz = sun.z / level, climb = sun.y / level, cast = new Float32Array(W * H * 2);
  for (let n = 0; n < W * H; n++) cast[n * 2 + 1] = at[n * 3 + 1]!;
  const slope = (n: number) => -(normal[n * 3]! * sx + normal[n * 3 + 2]! * sz) / normal[n * 3 + 1]! - climb;
  const di = Math.sign(sx), dj = Math.sign(sz) * W;
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const n = j * W + i, here = slope(n), up = here > 0, way = up ? 1 : -1, a = n + way * di, b = n + way * dj, c = a + way * dj; if (slope(c) > 0 === up && slope(a) > 0 === up && slope(b) > 0 === up) continue;
    const x = at[n * 3]!, z = at[n * 3 + 2]!, t = brow(snow, x, z, sx, sz, climb); if (t) { cast[n * 2] = t; cast[n * 2 + 1] = snow.height(x + sx * t, z + sz * t); }
  }
  const places = new BufferAttribute(at, 3), casts = new BufferAttribute(cast, 2), normals = new BufferAttribute(normal, 3);
  const finished = (index: Uint32Array, x0: number, z0: number, x1: number, z1: number) => {
    const box = new Box3(), p = new Vector3(); for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) box.expandByPoint(p.fromArray(at, (j * W + i) * 3));
    // Under the fine ground the land gives way by three metres.
    box.min.y -= 3; const g = new BufferGeometry(); g.setAttribute('position', places); g.setAttribute('normal', normals); g.setAttribute('brow', casts); g.setIndex(new BufferAttribute(index, 1)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new Sphere()); return g;
  };
  const whole = (x0: number, z0: number): LandPiece => {
    const x1 = Math.min(W - 1, x0 + PIECE), z1 = Math.min(H - 1, z0 + PIECE), index = new Uint32Array((x1 - x0) * (z1 - z0) * 6);
    for (let j = z0, n = 0; j < z1; j++) for (let i = x0; i < x1; i++, n += 6) {
      // Each square is cut along the diagonal that lies closer to the ground, so that a ridge across the grid stays whole; where two corners stand on a brow, along that.
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1, along = cast[b * 2]! && cast[c * 2]!, cross = cast[a * 2]! && cast[d * 2]!, one = (at[b * 3 + 1]! + at[c * 3 + 1]!) / 2, two = (at[a * 3 + 1]! + at[d * 3 + 1]!) / 2, high = Math.abs(one - two) < 0.01 ? one : snow.height(at[a * 3]! + CELL / 2, at[a * 3 + 2]! + CELL / 2);
      if (!along === !cross ? Math.abs(one - high) <= Math.abs(two - high) : along) { index[n] = a; index[n + 1] = index[n + 4] = c; index[n + 2] = index[n + 3] = b; index[n + 5] = d; } else { index[n] = index[n + 3] = a; index[n + 1] = c; index[n + 2] = index[n + 4] = d; index[n + 5] = b; }
    }
    return { shape: finished(index, x0, z0, x1, z1), from: 0, parts: [] };
  };
  /** With every `step`th point. Its border keeps all of them, so it fits its neighbours, whatever those are. */
  const coarse = (step: number, x0: number, z0: number, x1: number, z1: number) => {
    // The last square takes what is left over.
    const lines = (a: number, b: number) => { const all: number[] = []; for (let v = a; b - v >= step; v += step) all.push(v); all.push(b); return all; }, xs = lines(x0, x1), zs = lines(z0, z1), index: number[] = [], id = (i: number, j: number) => j * W + i;
    for (let v = 0; v + 1 < zs.length; v++) for (let u = 0; u + 1 < xs.length; u++) {
      const i0 = xs[u]!, i1 = xs[u + 1]!, j0 = zs[v]!, j1 = zs[v + 1]!, a = id(i0, j0), b = id(i1, j0), c = id(i0, j1), d = id(i1, j1), m = id((i0 + i1) >> 1, (j0 + j1) >> 1);
      if (i0 > x0 && i1 < x1 && j0 > z0 && j1 < z1) { const high = at[m * 3 + 1]!; if (Math.abs((at[b * 3 + 1]! + at[c * 3 + 1]!) / 2 - high) <= Math.abs((at[a * 3 + 1]! + at[d * 3 + 1]!) / 2 - high)) index.push(a, c, b, b, c, d); else index.push(a, c, d, a, d, b); continue; }
      const round = [a]; for (let j = j0 + 1; i0 === x0 && j < j1; j++) round.push(id(i0, j)); round.push(c); for (let i = i0 + 1; j1 === z1 && i < i1; i++) round.push(id(i, j1)); round.push(d); for (let j = j1 - 1; i1 === x1 && j > j0; j--) round.push(id(i1, j)); round.push(b); for (let i = i1 - 1; j0 === z0 && i > i0; i--) round.push(id(i, j0));
      round.forEach((p, n) => index.push(m, p, round[(n + 1) % round.length]!));
    }
    return finished(new Uint32Array(index), x0, z0, x1, z1);
  };
  const piece = (level: number, x0: number, z0: number): LandPiece[] => {
    if (!level) return [whole(x0, z0)];
    const size = PIECE * 2 ** level, half = size / 2, x1 = Math.min(W - 1, x0 + size), z1 = Math.min(H - 1, z0 + size), [step, from] = COARSE[level - 1]!, parts = [0, half].flatMap((z) => [0, half].flatMap((x) => (x0 + x < W - 1 && z0 + z < H - 1 ? piece(level - 1, x0 + x, z0 + z) : [])));
    return Math.min(x1 - x0, z1 - z0) < step * 2 ? parts : [{ shape: coarse(step, x0, z0, x1, z1), from: from * CELL, parts }];
  };
  const all: LandPiece[] = [], size = PIECE * 2 ** COARSE.length; for (let z0 = 0; z0 < H - 1; z0 += size) for (let x0 = 0; x0 < W - 1; x0 += size) all.push(...piece(COARSE.length, x0, z0)); return all;
}

/** Rings of squares around the camera, from fine to coarse: metres between points, and how far the ring reaches. All sizes fit the grid of the land, so the last ring ends exactly on its lines. */
export const rings = (cell: number) => [[cell / 8, 12 * cell], [cell / 4, 24 * cell], [cell / 2, 48 * cell]] as const;
/** The fine ground: x and z from its middle, and in y the metres between the points of its ring. The graphics card gives it its heights. */
export function nearShape(cell: number) {
  const RINGS = rings(cell), at: number[] = [], index: number[] = [];
  RINGS.forEach(([step, reach], k) => {
    const n = Math.round(reach / step), hole = k ? Math.round(RINGS[k - 1]![1] / step) : 0, from = at.length / 3, side = 2 * n + 1;
    // Points inside the hole are left over; nothing uses them.
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) at.push(i * step, step, j * step);
    for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) { if (i >= -hole && i < hole && j >= -hole && j < hole) continue; const a = from + (j + n) * side + i + n, c = a + side; index.push(a, c, a + 1, a + 1, c, c + 1); }
  });
  const g = made(new Float32Array(at), new Float32Array(at.length).map((_, n) => (n % 3 === 1 ? 1 : 0)), new Uint32Array(index)); g.boundingSphere = new Sphere(new Vector3(), 1e4); return g;
}

/** The sea: it begins at the height of the land at its border, runs flat within a few metres, and far out lies in long low swells of pressed ice. */
export function seaShape(snow: Ground, reach = 570) {
  const { area: LAND, cell: CELL } = snow, { width: W, height: H } = snow.grid, x1 = LAND.x + (W - 1) * CELL, z1 = LAND.z + (H - 1) * CELL, off = [1.5, 4, 8, 14, 22, 32, 46, 64, 88, 118, 156, 204, 262, 334, 424, 570]; while (off.at(-1)! < reach) off.push(Math.min(reach, off.at(-1)! * 1.3));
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
