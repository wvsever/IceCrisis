import { BoxGeometry, BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Path, Shape, type Group } from 'three';
import type { V3 } from '../sim/solid';
import { cap, chance, drift, spike } from './station-snow';
import { PAINT, place, sign, thing, Tone, type Kit, type Parts, type Sign } from './station-steel';

const COLORS = [new Tone(0x8f3826, 0.56, 0.05, 0.22), new Tone(0x335a72, 0.54, 0.05, 0.21), new Tone(0xa9aea6, 0.6, 0.04, 0.2), new Tone(0x56705f, 0.6, 0.04, 0.22), new Tone(0xb08238, 0.58, 0.05, 0.23), new Tone(0x6a4c40, 0.62, 0.05, 0.26)];
/** In the station every container has its own place and colour. */
const ORDER = [0, 1, 4, 0, 3, 1, 5];
const DEEP = 0.038;

interface Dent { y: number; z: number; r: number; deep: number }
/** Where something has run into the wall. */
const dents = (long: number, high: number, seed: number): Dent[] => Array.from({ length: 2 + Math.floor(long / 1.6) }, (_, n) => { const c = (k: number) => chance(seed * 3.7 + n * 11.3 + k); return { y: (c(1) - 0.62) * high * 0.8, z: (c(2) - 0.5) * long * 0.92, r: 0.2 + c(3) * 0.45, deep: 0.02 + c(4) * 0.045 }; });
interface Print { name: Sign; at: number; y: number; width: number; height: number }
/** Pressed steel sheet that looks along +X, `long` metres along Z. It lies at x = 0 and its ribs go inwards. With `print` only that sign, painted over the ribs. */
export function sheet(long: number, high: number, seed: number, print?: Print): BufferGeometry {
  const ribs = Math.max(2, Math.round(long / 0.28)), step = long / ribs, cuts: [number, number, number][] = [[-long / 2, 0, 1]], p: number[] = [], uv: number[] = [], wear: number[] = [], more: number[] = [], shade: number[] = [], index: number[] = [], hits = dents(long, high, seed);
  for (let n = 0; n < ribs; n++) for (const [k, d, light] of [[0.02, 0, 1], [0.25, 0, 1], [0.5, DEEP, 0.84], [0.77, DEEP, 0.84]] as const) cuts.push([-long / 2 + (n + k) * step, d, light]);
  cuts.push([long / 2, 0, 1]);
  const from = print ? print.at - print.width / 2 : -long / 2, to = print ? print.at + print.width / 2 : long / 2, low = print ? print.y - print.height / 2 : -high / 2, top = print ? low + print.height : high / 2;
  const all = [0, 0.03, 0.09, 0.2, 0.36].map((v) => -high / 2 + v), mid = Math.max(2, Math.round((high - 0.7) / 0.24)); for (let n = 1; n < mid; n++) all.push(-high / 2 + 0.36 + (n / mid) * (high - 0.66)); all.push(high / 2 - 0.3, high / 2 - 0.14, high / 2 - 0.05, high / 2);
  const rows = print ? [low, ...all.filter((y) => y > low + 0.01 && y < top - 0.01), top] : all;
  const dented = (y: number, z: number) => { let d = 0; for (const h of hits) d = Math.max(d, h.deep * Math.exp(-(((y - h.y) / h.r) ** 2) * 2.2 - (((z - h.z) / (h.r * 0.8)) ** 2) * 2.2)); return d * Math.min(1, (high / 2 - Math.abs(y)) * 5, (long / 2 - Math.abs(z)) * 4); };
  for (let n = 0; n + 1 < cuts.length; n++) {
    const [a, da, la] = cuts[n]!, [b, db, lb] = cuts[n + 1]!, lo = Math.max(a, from), hi = Math.min(b, to); if (hi - lo < 1e-4) continue;
    const first = p.length / 3;
    for (const y of rows) for (const z of [lo, hi]) {
      const t = (z - a) / (b - a), up = y + high / 2, down = high / 2 - y, side = long / 2 - Math.abs(z), dent = dented(y, z), drip = chance(Math.round(z / step) * 1.7 + seed);
      p.push((print ? 0.006 : 0) - da - (db - da) * t - dent, y, z); uv.push((to - z) / (to - from), (y - low) / (top - low));
      wear.push(0.34 * Math.exp(-up / 0.07) + 0.12 * Math.exp(-up / 0.4) + 0.26 * Math.exp(-down / 0.05) + 0.2 * Math.exp(-side / 0.05) + dent * 4.6 + (t < 0.01 && da === 0 || t > 0.99 && db === 0 ? 0.035 : 0));
      more.push(Math.min(1, 0.7 * drip * Math.exp(-down / (0.3 + drip * 1.1)) + 0.05)); shade.push((la + (lb - la) * t) * (0.94 + 0.14 * (up / high)) * (1 - 0.2 * Math.exp(-down / 0.08)));
    }
    for (let r = 0; r + 1 < rows.length; r++) { const v = first + r * 2; index.push(v, v + 3, v + 1, v, v + 2, v + 3); }
  }
  const g = new BufferGeometry(); for (const [name, list, size] of [['position', p, 3], ['uv', uv, 2], ['wear', wear, 1], ['more', more, 1], ['shade', shade, 1]] as const) g.setAttribute(name, new Float32BufferAttribute(list, size)); g.setIndex(index); g.computeVertexNormals();
  if (print) place(g, print.name);
  return g;
}
/** A flat leaf that looks along -Z, worn at its edges, with dirt that runs down. */
function leaf(wide: number, high: number, seed: number): BufferGeometry {
  const split = (s: number) => { const n = Math.max(1, Math.round((s - 0.3) / 0.22)); return [0, 0.03, 0.12, ...Array.from({ length: n - 1 }, (_, k) => 0.12 + (s - 0.24) * (k + 1) / n), s - 0.12, s - 0.03, s]; }, X = split(wide), Y = split(high), p: number[] = [], wear: number[] = [], more: number[] = [], index: number[] = [];
  for (const y of Y) for (const x of X) { const e = Math.min(x, wide - x, y, high - y); p.push(x - wide / 2, y - high / 2, -0.012 * Math.max(0, Math.sin(x * 3 + seed) * Math.sin(y * 2.3 + seed * 2)) * Math.min(1, e * 5)); wear.push(0.22 * Math.exp(-e / 0.04) + 0.3 * Math.exp(-y / 0.1)); more.push(0.75 * chance(Math.round(x * 6) + seed) * Math.exp(-(high - y) / 0.9) + 0.1); }
  for (let r = 0; r + 1 < Y.length; r++) for (let k = 0; k + 1 < X.length; k++) { const v = r * X.length + k, w = v + X.length; index.push(v, w, v + 1, v + 1, w, w + 1); }
  const g = new BufferGeometry(); for (const [name, list, size] of [['position', p, 3], ['wear', wear, 1], ['more', more, 1]] as const) g.setAttribute(name, new Float32BufferAttribute(list, size)); g.setIndex(index); g.computeVertexNormals(); return g;
}
/** One face of a corner casting: a thick plate with the oval hole for the twist lock. Looks along +Z. */
const face = (w: number, h: number, a: number, b: number): BufferGeometry => {
  const s = new Shape().moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath(), hole = new Path(); hole.absellipse(0, 0, a, b, 0, Math.PI * 2, true); s.holes.push(hole);
  const g = new ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelOffset: -0.006, bevelSegments: 1, curveSegments: 7 }).translate(0, 0, -0.03), n = g.attributes.position!.count; g.setAttribute('wear', new Float32BufferAttribute(Array(n).fill(0.14) as number[], 1)); return g;
};
let castings: [BufferGeometry, BufferGeometry, BufferGeometry] | undefined;

export interface Freight { /** In the open: snow on the roof. */ open?: boolean; /** Paint by number; the default depends on the seed. */ color?: number; station?: boolean; /** No large lettering on the sides. */ blank?: boolean; /** Seen from below: beams under the floor. */ hangs?: boolean }
/** Adds a freight container around the frame's origin. It fills `size` exactly. `solid` gets the body, `fine` small parts, `flat` the lettering. */
export function freight(kit: Kit, solid: Parts, fine: Parts, flat: Parts, size: V3, seed: number, look: Freight = {}) {
  const stack = Math.max(1, Math.round(size[1] / 2.7)), base = [solid, fine, flat].map((p) => p.frame.clone()), sideways = size[0] > size[2];
  const wide = sideways ? size[2] : size[0], long = sideways ? size[0] : size[2], high = size[1] / stack;
  for (let level = 0; level < stack; level++) {
    const pick = Math.abs(Math.round(seed)) + level * 2, flip = (pick >> 1) % 2 ? Math.PI : 0;
    const local = new Matrix4().makeRotationY((sideways ? Math.PI / 2 : 0) + flip).setPosition(0, -size[1] / 2 + high * (level + 0.5), 0);
    [solid, fine, flat].forEach((p, n) => p.frame.multiplyMatrices(base[n]!, local));
    one(kit, solid, fine, flat, wide, high, long, pick, COLORS[(look.color ?? (kit.stage.first ? ORDER[pick % ORDER.length]! : Math.floor(Math.abs(Math.sin(seed * 1.37 + level * 2.1)) * 97))) % COLORS.length]!, look.station ?? kit.stage.first, look.open === true && level === stack - 1, look.blank === true, look.hangs === true);
  }
  if (look.hangs) for (let n = 0; n < Math.floor(long / 0.4); n++) solid.box(PAINT.dark, sideways ? [0.06, 0.1, wide - 0.1] : [wide - 0.1, 0.1, 0.06], sideways ? [-long / 2 + 0.3 + n * 0.4, -size[1] / 2 + 0.055, 0] : [0, -size[1] / 2 + 0.055, -long / 2 + 0.3 + n * 0.4]);
  [solid, fine, flat].forEach((p, n) => p.frame.copy(base[n]!));
}
/** The snow that has gathered at the feet of a container. */
export const settled = (kit: Kit, min: V3, max: V3, high = 0.42) => drift(kit, min[0], max[0], min[2], max[2], min[1], high);

function one(kit: Kit, solid: Parts, fine: Parts, flat: Parts, w: number, h: number, l: number, seed: number, body: Tone, station: boolean, open: boolean, blank: boolean, hangs: boolean) {
  const pale = body === COLORS[2], ink = (name: 'station' | 'drilling' | 'code' | 'data'): Sign => (pale ? `${name}2` : name), dirty = new Tone(body.paint, body.rough, body.metal, body.wear, 0, 0.3), raw = PAINT.zinc.worn(0.36);
  const x = w / 2, y = h / 2, z = l / 2, post = 0.15, rail = 0.13, sill = 0.17, dress = open ? body.under(1) : body, inner = l - post * 2, tall = h - rail - sill, mid = (sill - rail) / 2, low = open ? 0.02 : 0.004, turned = new Matrix4();
  castings ??= [face(0.178, 0.118, 0.046, 0.032), face(0.162, 0.118, 0.04, 0.03), face(0.178, 0.162, 0.05, 0.034)];
  // Frame, with the castings that cranes and twist locks hold.
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      solid.box(dirty, [post, h - 0.22, post], [a * (x - post / 2 - 0.004), 0, b * (z - post / 2 - 0.004)]);
      for (const c of [-1, 1]) {
        const cx = a * (x - 0.081), top = open && c > 0 ? 0.022 : 0, cy = c * (y - 0.059) - top, cz = b * (z - 0.089), T = body.worn(0.38); solid.box(PAINT.black, [0.11, 0.07, 0.13], [cx, cy, cz]);
        solid.put(T, castings[0], turned.makeRotationY(a * Math.PI / 2).setPosition(a * x, cy, cz)).put(T, castings[1], turned.makeRotationY(b > 0 ? 0 : Math.PI).setPosition(cx, cy, b * z)).put(T, castings[2], new Matrix4().makeRotationX(c > 0 ? -Math.PI / 2 : Math.PI / 2).multiply(new Matrix4().makeRotationZ(Math.PI / 2)).setPosition(cx, c * y - top, cz));
      }
    }
    solid.box(dress, [0.09, rail, inner], [a * (x - 0.047), y - rail / 2 - low, 0]).box(dirty.worn(body.wear + 0.06), [0.09, sill, inner], [a * (x - 0.047), -y + sill / 2, 0]);
    solid.box(dress, [w - post * 2, rail, 0.09], [0, y - rail / 2 - low, a * (z - 0.047)]).box(dirty.worn(body.wear + 0.08), [w - post * 2, sill, 0.09], [0, -y + sill / 2, a * (z - 0.047)]);
    fine.box(body.worn(0.4), [0.014, 0.012, inner], [a * (x - 0.012), y - rail - 0.006, 0]).box(body.worn(0.44), [0.014, 0.012, inner], [a * (x - 0.012), -y + sill + 0.006, 0]);
    if (l > 3.5) for (const b of [-1, 1]) { const at = b * Math.min(1, l * 0.17); fine.box(PAINT.black, [0.014, 0.1, 0.34], [a * (x - 0.004), -y + 0.075, at]).box(body.worn(0.42), [0.02, 0.014, 0.38], [a * (x - 0.004), -y + 0.132, at]); }
    // Long sides, set back from the frame.
    turned.makeRotationY(a > 0 ? 0 : Math.PI).setPosition(a * (x - 0.028), mid, 0);
    const own = seed + (a > 0 ? 0 : 5); solid.put(body, sheet(inner, tall, own), turned);
    const big = l > 5, print = (name: Sign, at: number, py: number, width: number, height: number) => flat.put(kit.signs, sheet(inner, tall, own, { name, at, y: py, width, height }), turned);
    if (blank) { /* the owner of the box draws his own */ } else if (station) { if (big) { print(ink('station'), 0.75, 0.32, 3.3, 0.66); print(ink('drilling'), 0.75, -0.2, 3.3, 0.31); } else print('nine', 0, 0.1, 1, 1.18); }
    else if (l > 3 && !pale) print('irontide', big ? 0.6 : 0.1, 0.25, Math.min(3.4, l * 0.62), Math.min(3.4, l * 0.62) * 0.234);
    if (l > 2.5) { print(ink('code'), -inner / 2 + 0.62, tall / 2 - 0.2, 0.95, 0.19); print(ink('data'), -inner / 2 + 0.42, -0.25, 0.42, 0.51); }
    // Air vents under the top rail.
    for (const b of [-1, 1]) fine.box(PAINT.dark, [0.05, 0.09, 0.2], [a * (x - 0.03), mid + tall / 2 - 0.1, b * (inner / 2 - 0.2)]);
  }
  // The roof: pressed across, snow in the open.
  solid.box(dress, [w - 0.12, 0.03, l - 0.12], [0, y - (open ? 0.05 : 0.016), 0]);
  if (open) cap(kit, solid, w - 0.015, l - 0.015, [0, y, 0], seed, { lip: hangs ? 0.1 : 0.17 });
  else for (let n = 0; n < Math.floor(l / 0.5); n++) fine.box(body, [w - 0.3, 0.006, 0.16], [0, y - 0.003, -z + 0.4 + n * 0.5]);
  solid.box(PAINT.wood, [w - 0.2, 0.04, l - 0.2], [0, -y + 0.1, 0]);
  // The closed end.
  turned.makeRotationY(-Math.PI / 2).setPosition(0, mid, z - 0.028); solid.put(body, sheet(w - post * 2, tall, seed + 3), turned);
  // The door end, set back between the posts: two leaves with pressed panels, seals, four locking bars.
  const deep = -z + 0.088, half = (w - post * 2) / 2;
  for (const a of [-1, 1]) {
    solid.put(dirty, leaf(half - 0.03, tall - 0.03, seed + a), new Matrix4().makeTranslation(a * half / 2, mid, deep)).box(body, [half - 0.02, tall - 0.02, 0.03], [a * half / 2, mid, deep + 0.022]);
    for (const k of [-1, 1]) { fine.box(PAINT.rubber, [half - 0.005, 0.026, 0.045], [a * half / 2, mid + k * (tall / 2 - 0.008), deep - 0.004]).box(PAINT.rubber, [0.026, tall, 0.045], [a * (half / 2 + k * (half / 2 - 0.008)), mid, deep - 0.004]); }
    const five = tall > 1.6 ? 5 : 3; for (let n = 0; n < five; n++) { const py = mid - tall / 2 + (n + 0.5) * tall / five; solid.box(body, [half - 0.13, tall / five * 0.52, 0.026], [a * half / 2, py, deep - 0.008]); }
    for (const [n, k] of [0.24, 0.72].entries()) {
      const bx = a * half * k, bz = -z + 0.034; solid.rod(raw, [bx, -y + 0.07, bz], [bx, y - 0.05, bz], 0.0175, 9);
      for (const c of [-1, 1]) { solid.box(body.worn(0.45), [0.12, 0.09, 0.035], [bx, c * (y - 0.075), -z + 0.022]); fine.box(raw, [0.075, 0.034, 0.05], [bx + 0.02 * a, c * (y - 0.125), bz]).box(raw, [0.03, 0.06, 0.03], [bx - 0.03, c * (y - 0.125), bz - 0.008]); }
      for (const c of [0.24, 0.5, 0.8]) { fine.box(raw, [0.105, 0.05, 0.02], [bx, -y + h * c, deep - 0.02]).box(raw, [0.03, 0.05, 0.05], [bx - 0.032, -y + h * c, bz + 0.012]).box(raw, [0.03, 0.05, 0.05], [bx + 0.032, -y + h * c, bz + 0.012]); fine.bolts(PAINT.steel, [bx - 0.04, -y + h * c, deep - 0.03], [bx + 0.04, -y + h * c, deep - 0.03], 2, [0, 0, -1], 0.009); }
      // Handle: a flat lever on the bar, its end in a catch with a seal.
      const hy = -y + h * (n ? 0.45 : 0.4), dir = (n ? -1 : 1) * a, end = bx + dir * 0.44; fine.box(raw, [0.05, 0.09, 0.045], [bx, hy, bz - 0.002]).beam(raw, [bx, hy, bz - 0.014], [end, hy - 0.03, bz - 0.01], 0.012, 0.036).box(raw, [0.05, 0.1, 0.03], [end - dir * 0.05, hy - 0.02, bz + 0.012]).rod(PAINT.red, [end - dir * 0.05, hy - 0.07, bz - 0.012], [end - dir * 0.05, hy - 0.12, bz - 0.012], 0.008, 6);
    }
    const hinges = tall > 1.6 ? 4 : 2; for (let n = 0; n < hinges; n++) { const hy = mid - tall / 2 + (n + 0.55) * tall / (hinges + 0.1), hx = a * (x - post + 0.004); fine.rod(raw, [hx, hy - 0.075, -z + 0.032], [hx, hy + 0.075, -z + 0.032], 0.017, 8).box(body.worn(0.5), [0.075, 0.1, 0.022], [hx - a * 0.05, hy, deep - 0.022]).box(body.worn(0.5), [0.03, 0.1, 0.04], [hx + a * 0.012, hy, -z + 0.05]); }
  }
  const back: V3 = [0, 0, -1];
  if (h > 1.8) { const high = tall / 5; sign(kit, flat, ink('code'), [-half * 0.49, mid + tall / 2 - high * 0.5, deep - 0.0225], back, Math.min(0.8, half * 0.7), Math.min(0.16, high * 0.45)); sign(kit, flat, ink('data'), [-half * 0.49, mid + high, deep - 0.0225], back, 0.21, 0.25); sign(kit, flat, 'mark', [half * 0.49, mid - high, deep - 0.0225], back, 0.2, 0.24); }
  if (open) for (let n = 0; n < 6; n++) if (chance(seed + n * 2.1) > 0.4) spike(kit, fine, [(chance(n + seed * 2) - 0.5) * (w - 0.5), y - rail - 0.002, -z + 0.05], 0.06 + chance(n * 3 + seed) * 0.16, n);
}

/** A freight container as a thing of its own, for loads and crates that move. */
export function container(kit: Kit, size: V3, seed: number, look: Freight = {}): Group { return thing(kit, (p) => freight(kit, p, p, p, size, seed, look)); }
/** A plain block of steel, for boxes that another part dresses. */
export const plate = (kit: Kit, size: V3, tone: Tone): Group => thing(kit, (p) => { p.put(tone, new BoxGeometry(...size)); });
