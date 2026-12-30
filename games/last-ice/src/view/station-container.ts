import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Matrix4, PlaneGeometry, type Group } from 'three';
import type { V3 } from '../sim/solid';
import { PAINT, place, sign, thing, Tone, type Kit, type Parts, type Sign } from './station-steel';

const COLORS = [new Tone(0x7d3022, 0.55, 0.08, 0.42), new Tone(0x2b4b60, 0.52, 0.08, 0.38), new Tone(0xa3aaa9, 0.55, 0.06, 0.34), new Tone(0x4a5953, 0.58, 0.06, 0.42), new Tone(0x96682a, 0.56, 0.08, 0.44)];
const DEEP = 0.036;
const wave = (x: number, y: number) => Math.sin(x * 1.7 + y * 2.3) * Math.sin(x * 0.63 - y * 1.1 + 2) ;

/** Pressed steel sheet that looks along +X, `long` metres along Z. It lies at x = 0 and its ribs go inwards. With `print` only that sign, painted over the ribs. */
export function sheet(long: number, high: number, seed: number, print?: { name: Sign; at: number; y: number; width: number; height: number }): BufferGeometry {
  const ribs = Math.max(2, Math.round(long / 0.28)), step = long / ribs, cuts: [number, number][] = [], p: number[] = [], uv: number[] = [], wear: number[] = [], index: number[] = [];
  for (let n = 0; n < ribs; n++) for (const [k, d] of [[0, 0], [0.27, 0], [0.5, DEEP], [0.77, DEEP]] as const) cuts.push([-long / 2 + (n + k) * step, d]);
  cuts.push([long / 2, 0]);
  const from = print ? print.at - print.width / 2 : -long / 2, to = print ? print.at + print.width / 2 : long / 2, low = print ? print.y - print.height / 2 : -high / 2, top = print ? low + print.height : high / 2, rows = print ? 3 : 7;
  for (let n = 0; n + 1 < cuts.length; n++) {
    const [a, da] = cuts[n]!, [b, db] = cuts[n + 1]!, lo = Math.max(a, from), hi = Math.min(b, to); if (hi - lo < 1e-4) continue;
    const first = p.length / 3;
    for (let r = 0; r <= rows; r++) for (const z of [lo, hi]) {
      const y = low + ((top - low) * r) / rows, edge = Math.min(1, (high / 2 - Math.abs(y)) * 2.2, (long / 2 - Math.abs(z)) * 2), dent = Math.max(0, wave(z + seed, y + seed * 0.7) - 0.42) * 0.085 * Math.max(0, edge);
      p.push((print ? 0.009 : 0) - da - ((db - da) * (z - a)) / (b - a) - dent, y, z); uv.push((to - z) / (to - from), (y - low) / (top - low)); wear.push(0.2 * (1 - (y + high / 2) / high) ** 3 + dent * 3);
    }
    for (let r = 0; r < rows; r++) { const v = first + r * 2; index.push(v, v + 3, v + 1, v, v + 2, v + 3); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setAttribute('wear', new Float32BufferAttribute(wear, 1)); g.setIndex(index); g.computeVertexNormals();
  if (print) place(g, print.name);
  return g;
}

/** Snow that has settled on a roof: uneven, thin at its edges. The top stays at y = 0. */
export function snowCap(wide: number, long: number, seed: number, thick = 0.07): BufferGeometry {
  const nx = Math.max(4, Math.round(wide / 0.2)), nz = Math.max(4, Math.round(long / 0.2)), g = new PlaneGeometry(wide, long, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position!;
  for (let n = 0; n < p.count; n++) {
    const x = p.getX(n), z = p.getZ(n), fringe = 0.12 + 0.15 * Math.sin(z * 2.1 + x * 1.3 + seed) + 0.09 * Math.sin((z - x) * 5.3 + seed * 2), edge = Math.min(wide / 2 - Math.abs(x), long / 2 - Math.abs(z));
    p.setY(n, -thick * 1.4 * (1 - Math.min(1, Math.max(0, edge - Math.max(0, fringe)) / 0.2)) ** 2 - 0.012 - 0.012 * Math.sin(x * 3.1 + seed) * Math.sin(z * 2.3));
  }
  g.computeVertexNormals();
  return g;
}

export interface Freight { /** In the open: snow on the roof. */ open?: boolean; /** Paint by number; the default depends on the seed. */ color?: number; station?: boolean; /** No large lettering on the sides. */ blank?: boolean; /** Seen from below: beams under the floor. */ hangs?: boolean }
/** Adds a freight container around the frame's origin. It fills `size` exactly. `solid` gets the body, `fine` small parts, `flat` the lettering. */
export function freight(kit: Kit, solid: Parts, fine: Parts, flat: Parts, size: V3, seed: number, look: Freight = {}) {
  const stack = Math.max(1, Math.round(size[1] / 2.7)), base = [solid, fine, flat].map((p) => p.frame.clone()), sideways = size[0] > size[2];
  const wide = sideways ? size[2] : size[0], long = sideways ? size[0] : size[2], high = size[1] / stack;
  for (let level = 0; level < stack; level++) {
    const pick = Math.abs(Math.round(seed)) + level * 2, flip = (pick >> 1) % 2 ? Math.PI : 0;
    const local = new Matrix4().makeRotationY((sideways ? Math.PI / 2 : 0) + flip).setPosition(0, -size[1] / 2 + high * (level + 0.5), 0);
    [solid, fine, flat].forEach((p, n) => p.frame.multiplyMatrices(base[n]!, local));
    one(kit, solid, fine, flat, wide, high, long, pick, COLORS[(look.color ?? (kit.stage.first ? pick : Math.floor(Math.abs(Math.sin(seed * 1.37 + level * 2.1)) * 97))) % COLORS.length]!, look.station ?? kit.stage.first, look.open === true && level === stack - 1, look.blank === true);
  }
  if (look.hangs) for (let n = 0; n < Math.floor(long / 0.4); n++) solid.box(PAINT.dark, sideways ? [0.06, 0.1, wide - 0.1] : [wide - 0.1, 0.1, 0.06], sideways ? [-long / 2 + 0.3 + n * 0.4, -size[1] / 2 + 0.055, 0] : [0, -size[1] / 2 + 0.055, -long / 2 + 0.3 + n * 0.4]);
  [solid, fine, flat].forEach((p, n) => p.frame.copy(base[n]!));
}

function one(kit: Kit, solid: Parts, fine: Parts, flat: Parts, w: number, h: number, l: number, seed: number, body: Tone, station: boolean, open: boolean, blank: boolean) {
  const pale = body === COLORS[2], ink = (name: 'station' | 'drilling' | 'code' | 'data'): Sign => (pale ? `${name}2` : name);
  const x = w / 2, y = h / 2, z = l / 2, post = 0.15, rail = 0.13, sill = 0.17, dress = open ? body.under(1) : body, inner = l - post * 2, tall = h - rail - sill, mid = (sill - rail) / 2, turned = new Matrix4();
  // Frame, with the castings that cranes and twist locks hold.
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      solid.box(dress, [post, h - 0.24, post], [a * (x - post / 2 - 0.004), 0, b * (z - post / 2 - 0.004)]);
      for (const c of [-1, 1]) {
        solid.box(PAINT.steel.under(open ? 1 : 0), [0.18, 0.12, 0.18], [a * (x - 0.09), c * (y - 0.06), b * (z - 0.09)]);
        fine.box(PAINT.black, [0.012, 0.055, 0.085], [a * (x - 0.004), c * (y - 0.06), b * (z - 0.09)]).box(PAINT.black, [0.085, 0.055, 0.012], [a * (x - 0.09), c * (y - 0.06), b * (z - 0.004)]);
      }
    }
    solid.box(dress, [0.09, rail, inner], [a * (x - 0.05), y - rail / 2 - 0.004, 0]).box(body, [0.09, sill, inner], [a * (x - 0.05), -y + sill / 2, 0]);
    solid.box(dress, [w - post * 2, rail, 0.09], [0, y - rail / 2 - 0.004, a * (z - 0.05)]).box(body, [w - post * 2, sill, 0.09], [0, -y + sill / 2, a * (z - 0.05)]);
    if (l > 3.5) for (const b of [-1, 1]) fine.box(PAINT.black, [0.012, 0.1, 0.34], [a * (x - 0.004), -y + 0.075, b * Math.min(1, l * 0.17)]);
    // Long sides.
    turned.makeRotationY(a > 0 ? 0 : Math.PI).setPosition(a * (x - 0.02), mid, 0);
    solid.put(body, sheet(inner, tall, seed), turned);
    const big = l > 5, print = (name: Sign, at: number, py: number, width: number, height: number) => flat.put(kit.signs, sheet(inner, tall, seed, { name, at, y: py, width, height }), turned);
    if (blank) { /* the owner of the box draws his own */ } else if (station) { if (big) { print(ink('station'), 0.75, 0.32, 3.3, 0.66); print(ink('drilling'), 0.75, -0.2, 3.3, 0.31); } else print('nine', 0, 0.1, 1, 1.18); }
    else if (l > 3 && !pale) print('irontide', big ? 0.6 : 0.1, 0.25, Math.min(3.4, l * 0.62), Math.min(3.4, l * 0.62) * 0.234);
    if (l > 2.5) { print(ink('code'), -inner / 2 + 0.62, tall / 2 - 0.2, 0.95, 0.19); print(ink('data'), -inner / 2 + 0.42, -0.25, 0.42, 0.51); }
  }
  // The roof: pressed across, snow in the open.
  solid.box(dress, [w - 0.12, 0.03, l - 0.12], [0, y - (open ? 0.075 : 0.016), 0]);
  if (open) solid.put(kit.snow, snowCap(w - 0.02, l - 0.02, seed), new Matrix4().makeTranslation(0, y, 0));
  else for (let n = 0; n < Math.floor(l / 0.5); n++) fine.box(body, [w - 0.3, 0.006, 0.16], [0, y - 0.003, -z + 0.4 + n * 0.5]);
  solid.box(PAINT.wood, [w - 0.2, 0.04, l - 0.2], [0, -y + 0.1, 0]);
  // The closed end.
  turned.makeRotationY(-Math.PI / 2).setPosition(0, mid, z - 0.02); solid.put(body, sheet(w - post * 2, tall, seed + 3), turned);
  // The door end: two leaves, four locking bars.
  const face = -z + 0.045, leaf = (w - post * 2) / 2;
  for (const a of [-1, 1]) {
    solid.box(body, [leaf - 0.02, tall - 0.02, 0.04], [a * leaf / 2, mid, face]);
    for (const k of [-1, 1]) { fine.box(PAINT.rubber, [leaf - 0.005, 0.022, 0.05], [a * leaf / 2, mid + k * (tall / 2 - 0.006), face]).box(PAINT.rubber, [0.022, tall, 0.05], [a * (leaf / 2 + k * (leaf / 2 - 0.006)), mid, face]); }
    for (let n = 0; n < 5; n++) fine.box(body, [leaf - 0.12, 0.05, 0.022], [a * leaf / 2, mid - tall / 2 + (n + 0.5) * tall / 5, face - 0.016]);
    for (const k of [0.27, 0.74]) {
      const bx = a * leaf * k; fine.rod(PAINT.zinc, [bx, -y + 0.05, -z + 0.022], [bx, y - 0.05, -z + 0.022], 0.017, 7);
      for (const c of [-1, 1]) fine.box(PAINT.zinc, [0.1, 0.075, 0.03], [bx, c * (y - 0.075), -z + 0.018]);
      for (const c of [0.24, 0.46, 0.8]) fine.box(PAINT.steel, [0.09, 0.05, 0.028], [bx, -y + h * c, -z + 0.018]);
      fine.box(PAINT.zinc, [0.42, 0.035, 0.016], [bx + (k < 0.5 ? 0.2 : -0.2) * a, -y + h * 0.42 + (k < 0.5 ? 0 : 0.06), -z + 0.009]);
    }
    for (let n = 0; n < 4; n++) fine.box(PAINT.steel, [0.1, 0.09, 0.03], [a * (x - post - 0.02), mid - tall / 2 + (n + 0.6) * tall / 4.2, -z + 0.018]);
  }
  const back: V3 = [0, 0, -1];
  if (h > 1.8) { sign(kit, flat, ink('code'), [-leaf * 0.5, y - 0.36, -z + 0.012], back, Math.min(0.85, leaf * 0.8)); sign(kit, flat, ink('data'), [-leaf * 0.5, y - 0.8, -z + 0.012], back, 0.4); sign(kit, flat, 'mark', [leaf * 0.5, -y + 0.75, -z + 0.012], back, 0.3); }
}

/** A freight container as a thing of its own, for loads and crates that move. */
export function container(kit: Kit, size: V3, seed: number, look: Freight = {}): Group { return thing(kit, (p) => freight(kit, p, p, p, size, seed, look)); }
/** A plain block of steel, for boxes that another part dresses. */
export const plate = (kit: Kit, size: V3, tone: Tone): Group => thing(kit, (p) => { p.put(tone, new BoxGeometry(...size)); });
