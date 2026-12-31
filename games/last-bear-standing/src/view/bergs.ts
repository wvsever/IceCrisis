/** Icebergs. Each is made for the place where it stands, so no two are alike. All stand where no bear can swim to. */
import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3 } from 'three';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { creased, hash, smooth, value } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { NOISE } from '../../../../arctic-engine/tsl/noise.ts';
import { rimMaterial } from '../../../common/view/water.ts';
import { distant } from './air.ts';

/** `table`: broken off a shelf not long ago. `wedge`: tipped over, a cliff on one side and a ramp into the sea on the other. `dock`: two walls with a hollow worn between them. `peak`: a ruin with a few towers. `dome`: rolled over and washed smooth. */
type Kind = 'table' | 'wedge' | 'dock' | 'peak' | 'dome';
/** Direction and distance from the middle of the arena, half the length and the height in metres, and the look: 0 white, 1 old and blue. */
export interface Berg { kind: Kind; way: number; far: number; long: number; high: number; look: number }
const near = (kind: Kind, way: number, far: number, long: number, high: number, look = 0): Berg => ({ kind, way, far, long, high, look });
/** The ones that matter in the picture. They stand in loose groups with open water between, as they run aground on the same banks. */
const PLACED: readonly Berg[] = [
  near('table', -0.6, 268, 32, 14.5), near('peak', -0.95, 176, 15, 14.5, 1), near('dome', -0.83, 150, 6.5, 3.6, 1), near('wedge', -0.33, 330, 23, 15),
  near('dock', 0.62, 214, 21, 15), near('dome', 0.8, 158, 8, 4.4), near('peak', 0.5, 318, 16, 19, 0),
  near('wedge', 1.42, 192, 19, 12, 1), near('table', 1.62, 345, 52, 19), near('peak', 1.2, 300, 14, 13),
  near('table', 2.16, 372, 40, 15), near('peak', 2.62, 226, 17, 19), near('wedge', 2.78, 158, 8, 5.4, 1), near('dock', 2.95, 296, 19, 13),
  near('table', -2.72, 244, 33, 13.5), near('peak', -2.42, 372, 22, 23), near('wedge', -2.12, 186, 14, 9), near('dome', -1.98, 146, 6, 3, 1),
  near('dock', -1.48, 262, 24, 17, 1), near('table', -1.62, 352, 38, 14),
];
/** Smaller ones, far out and in front of the glacier that they came from. */
function scattered(): Berg[] {
  const list: Berg[] = [], kinds: readonly Kind[] = ['peak', 'wedge', 'table', 'dome', 'dock', 'peak', 'wedge'];
  for (let n = 0; list.length < 20; n++) {
    const calved = list.length < 7, way = calved ? 0.06 + (hash(n, 1, 71) - 0.5) * 0.5 : hash(n, 2, 71) * 6.283 - 3.1416, far = calved ? 285 + hash(n, 3, 71) * 80 : 300 + hash(n, 4, 71) ** 0.7 * 170, long = 6 + hash(n, 5, 71) ** 2 * 16;
    if ([...PLACED, ...list].some((b) => Math.hypot(Math.cos(way) * far - Math.cos(b.way) * b.far, Math.sin(way) * far - Math.sin(b.way) * b.far) < (b.long + long) * 1.1)) continue;
    const kind = kinds[n % kinds.length]!; list.push({ kind, way, far, long, high: long * (kind === 'table' ? 0.38 : kind === 'dome' ? 0.42 : 0.62) * (0.8 + 0.5 * hash(n, 6, 71)), look: hash(n, 7, 71) < 0.3 ? 1 : 0 });
  }
  return list;
}

/** Flat and hollow faces, as where pieces have come off a wall. */
function broken(s: number, y: number, seed: number) {
  const i = Math.floor(s), j = Math.floor(y); let most = -9;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const ds = s - a - 0.15 - 0.7 * hash(a, b, seed), dy = y - b - 0.15 - 0.7 * hash(a, b, seed + 1); most = Math.max(most, hash(a, b, seed + 2) * 0.6 + (hash(a, b, seed + 3) - 0.5) * 1.5 * ds + (hash(a, b, seed + 4) - 0.45) * 1.1 * dy - ds * ds * 0.6 - dy * dy * 0.5); }
  return most;
}

/** The part of a berg above the water, and the line along which it stands in it. */
function shape({ kind, long, high }: Berg, seed: number, sides: number) {
  const own = (n: number, salt: number) => hash(n, salt, seed), UP = Math.round(sides * (kind === 'dome' ? 0.06 : 0.13)), OVER = Math.round(sides * (kind === 'table' ? 0.12 : 0.24)), rows = UP + OVER, table = kind === 'table', soft = kind === 'dome';
  // Seen from above: straight breaks that meet in corners, and a bay or two.
  const slim = table ? 0.55 + 0.25 * own(0, 1) : 0.6 + 0.25 * own(0, 1), planes = Array.from({ length: table ? 6 : 8 }, (_, n) => ({ a: ((n + (own(n, 2) - 0.5) * 0.8) / (table ? 6 : 8)) * 6.283, d: 0.74 + 0.26 * own(n, 3) }));
  const bays = [0, 1].map((n) => ({ a: own(n, 4) * 6.283, w: 0.16 + 0.22 * own(n, 5), d: (table ? 0.13 : 0.28) * own(n, 6) }));
  const reach = (a: number) => {
    let r = 1.12; for (const p of planes) { const c = Math.cos(a - p.a); if (c > 0.1) { const d = p.d / c, h = Math.max(0, 0.06 - Math.abs(r - d)) / 0.06; r = Math.min(r, d) - h * h * 0.015; } }
    for (const b of bays) { const d = Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a)) / b.w; r -= b.d * Math.exp(-d * d); }
    return r + (value(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + 9, seed) - 0.5) * 0.12;
  };
  const lean = own(1, 7) * 6.283, lx = Math.cos(lean), lz = Math.sin(lean), towers = Array.from({ length: 4 }, (_, n) => { const a = own(n, 8) * 6.283, out = n ? 0.25 + 0.4 * own(n, 9) : 0.12; return { x: Math.cos(a) * out, z: Math.sin(a) * out * 0.8, h: n ? 0.42 + 0.45 * own(n, 10) : 1, w: 0.3 + 0.32 * own(n, 11), t: own(n, 12) * 6.283 }; });
  /** How high the top is here; x and z run from -1 to 1. */
  const roof = (x: number, z: number) => {
    const p = x * lx + z * lz, q = z * lx - x * lz, wide = (value(x * 2.3 + 9, z * 2.3 + 9, seed + 1) - 0.5), fine = value(x * 7 + 30, z * 7 + 30, seed + 2) - 0.5, rough = Math.abs(value(x * 4.4 + 50, z * 4.4 + 50, seed + 3) - 0.5) * 2;
    if (table) { const split = Math.abs(q + 0.35 * wide - (own(2, 13) - 0.5) * 0.9 + Math.sin(p * 5) * 0.03), step = own(3, 13) < 0.75 ? 0.28 * smooth(0, 0.03, p - 0.25 - 0.4 * own(4, 13) + wide * 0.3) : 0; return 0.86 + 0.15 * p * (0.4 + own(5, 13)) + wide * 0.2 + fine * 0.07 - 0.3 * smooth(0.12, 0, Math.abs(value(x * 1.9 + 70, z * 1.9 + 70, seed + 8) - 0.5)) * smooth(0.45, 0.8, Math.hypot(x, z)) - step - 0.22 * smooth(0.05, 0.012, split); }
    if (kind === 'wedge') return Math.max(0.05, 0.56 + 0.62 * p + wide * 0.16 + fine * 0.07 - 0.16 * smooth(0.35, 0.9, Math.abs(q)) - 0.12 * smooth(0.25, 0, rough));
    if (kind === 'dock') { const wall = smooth(0.12, 0.42, Math.abs(q + wide * 0.35 + 0.08)), side = q > 0 ? 1 : 0.62 + 0.2 * own(5, 13); return 0.07 + (0.93 * side) * wall * (0.72 + 0.5 * value(p * 2.6 + (q > 0 ? 20 : 5), 1, seed + 4)) * (1 - 0.25 * p * p) + fine * 0.13 - 0.1 * smooth(0.22, 0, rough) * wall; }
    if (soft) return Math.max(0.05, (1 - (x * x + z * z) * 0.95) * (0.92 + wide * 0.8) + p * 0.22 + fine * 0.05);
    let y = 0.1; for (const t of towers) { const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx * 1.05, dz) / t.w; y = Math.max(y, t.h * (1 - Math.max(0, d - 0.12) ** 0.8) + (dx * Math.cos(t.t) + dz * Math.sin(t.t)) * 0.5 * t.h); }
    return Math.max(0.06, y + wide * 0.22 + fine * 0.14 - 0.16 * smooth(0.3, 0, rough));
  };
  // Where the edge of the top lies, seen from the water line: the walls of a ruin lean back more than those of a table.
  const inset = table ? 0.035 : soft ? 0.12 : 0.1, block = Math.max(2.4, high * (table ? 0.3 : 0.36)), at: number[] = [], index: number[] = [], line: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * 6.283185, c = Math.cos(a), s = Math.sin(a), r = reach(a), edge = r * (1 - inset), top = Math.max(0.5, roof(c * edge, s * edge) * high), run = a * long * 0.8;
    for (let j = 0; j < rows; j++) {
      let rho: number, y: number, back = 0;
      if (j <= UP) {
        const u = j / UP; y = -1.4 + (top + 1.4) * u; rho = r * (1 - inset * u);
        // Blocks that fell out, upright runnels of melt water, and the groove that the waves have cut.
        const hold = soft ? 0.25 : 1; back = (broken(run / block, y / (block * 1.25) + 9, seed + 5) * block * 0.42 + broken(run / block * 2.7, y / block * 2.2 + 9, seed + 9) * block * 0.12) * hold + (value(run * 0.75, y * 0.06, seed + 6) - 0.5) * 0.9 * Math.min(1, high / 9) + (value(run * 1.6, y * 1.4, seed + 7) - 0.5) * 0.35;
        back += Math.min(1.5, high * 0.12) * Math.exp(-(((y - 0.75) / 0.75) ** 2)) + smooth(0.8, 1, u) * (table ? 0.35 : 0.8); back *= smooth(-1.4, 0.2, y);
      } else {
        const v = (j - UP) / OVER, f = v ** (table ? 1.7 : 1.15); rho = edge * (1 - f); y = roof(c * rho, s * rho) * high; const v0 = Math.max(0, 1 - v * 7), w = value(run * 0.75, top * 0.06, seed + 6); back = v0 * v0 * (0.8 + (w - 0.5) * 0.9 + block * 0.12);
        if (!table) y += (broken(c * rho * long / block + 40, s * rho * long * slim / block + 40, seed + 13) - 0.35) * high * 0.13 * smooth(0, 0.2, v) * (soft ? 0.25 : 1);
      }
      const px = Math.max(0, rho * long - back); at.push(c * px, j > UP ? Math.max(0.3, y) : y, s * px * slim); if (j === Math.round(UP * 1.6 / (top + 1.4))) line.push([c * px, s * px * slim]);
      if (j) { const l = (i + 1) % sides, p = i * rows + j, q = l * rows + j; index.push(p - 1, p, q - 1, p, q, q - 1); }
    }
  }
  const middle = at.length / 3; at.push(0, Math.max(0.4, roof(0, 0) * high), 0); for (let i = 0; i < sides; i++) index.push(i * rows + rows - 1, middle, ((i + 1) % sides) * rows + rows - 1);
  // A few great breaks go right through: what stuck out beyond them has gone.
  if (!table && !soft) { const v = new Vector3(), breaks = [0, 1, 2].map((n) => { const a = own(n, 14) * 6.283, up = 0.5 + 0.6 * own(n, 15); return { way: new Vector3(Math.cos(a), up, Math.sin(a)).normalize(), far: (0.46 + 0.22 * own(n, 16)) * Math.min(long * slim, high * 1.5) }; }); for (let n = 0; n < at.length; n += 3) if (at[n + 1]! > 0.6) { v.set(at[n]!, at[n + 1]!, at[n + 2]!); for (const b of breaks) { const out = v.dot(b.way) - b.far; if (out > 0) v.addScaledVector(b.way, -out * 0.92); } at[n] = v.x; at[n + 1] = Math.max(0.6, v.y); at[n + 2] = v.z; } }
  // Hollow or round: how a point lies against those around it. Hollows are blue, edges are white.
  const deep = new Float32Array(at.length / 3), size = (long * 6.283 / sides) * 1.4;
  for (let i = 0; i < sides; i++) for (let j = 1; j < rows - 1; j++) {
    const n = i * rows + j, near = [((i + 2) % sides) * rows + j, ((i + sides - 2) % sides) * rows + j, i * rows + Math.min(rows - 1, j + 2), i * rows + Math.max(0, j - 2)], x = at[n * 3]!, y = at[n * 3 + 1]!, z = at[n * 3 + 2]!; let mx = 0, my = 0, mz = 0; for (const k of near) { mx += at[k * 3]! / 4; my += at[k * 3 + 1]! / 4; mz += at[k * 3 + 2]! / 4; }
    const cx = x, cy = Math.max(0.5, y - high * 0.3), cz = z, l = Math.hypot(cx, cy, cz) || 1; deep[n] = Math.max(-1, Math.min(1, (((mx - x) * cx + (my - y) * cy + (mz - z) * cz) / l / size) * 1.5 - 0.3 + 0.7 * smooth(2.2, 0.4, y)));
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('deep', new BufferAttribute(deep, 1)); g.setIndex(index); return { g, line };
}

/** Shallow ice under the water around a berg, and foam where the swell breaks on it. */
function rim(list: readonly { line: [number, number][]; x: number; z: number; turn: number; wide: number }[]) {
  const at: number[] = [], edge: number[] = [], index: number[] = [];
  for (const { line, x, z, turn, wide } of list) {
    const from = at.length / 3, c = Math.cos(turn), s = Math.sin(turn);
    line.forEach(([px, pz], n) => { const l = Math.hypot(px, pz) || 1; for (const [out, k] of [[-1.5, 1], [wide * (0.6 + 0.8 * hash(n >> 2, from)), 0]] as const) { const qx = px + (px / l) * out, qz = pz + (pz / l) * out; at.push(x + qx * c + qz * s, 0.03, z - qx * s + qz * c); edge.push(k); } const p = from + n * 2, q = from + ((n + 1) % line.length) * 2; index.push(p, q, p + 1, q, q + 1, p + 1); });
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('rim', new BufferAttribute(new Float32Array(edge), 1)); g.setIndex(index); const m = new Mesh(g, rimMaterial(NOISE)); m.renderOrder = 1; return m;
}

export const BERGS: readonly Berg[] = [...PLACED, ...scattered()];
export async function bergs() {
  const root = new Group(), looks = [{ light: 0xdcecf1, deep: 0x3d82a6, glow: 0.05, snow: 1 }, { light: 0xa8d6e4, deep: 0x26749c, glow: 0.1, snow: 0.7 }].map((l) => distant(iceMaterial(NOISE, { ...l, geology: 'glacier', scale: 0.55 }))), rims: Parameters<typeof rim>[0][number][] = []; root.name = 'bergs';
  for (const [n, b] of BERGS.entries()) {
    // As fine as can be seen from the arena, and no finer.
    const sides = Math.max(72, Math.min(260, Math.round((b.long / (b.far - 45)) * 1150))), { g, line } = shape(b, 100 + n * 17, sides), berg = new Mesh(b.far < 260 ? creased(g, 0.7) : (g.computeVertexNormals(), g), looks[b.look]), x = Math.cos(b.way) * b.far, z = Math.sin(b.way) * b.far, turn = hash(n, 9, 72) * 6.283;
    berg.position.set(x, 0, z); berg.rotation.y = turn; root.add(berg); if (b.far < 360) rims.push({ line, x, z, turn, wide: 1.5 + b.long * 0.1 }); await breathe();
  }
  root.add(rim(rims)); return root;
}
