import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Mesh, Path, Shape, ShapeGeometry, TorusGeometry, CylinderGeometry, Vector2, type Material } from 'three';
import type { V3 } from '../sim/solid';
import type { Batch } from './kit';
import { frame, rounded, Spot } from './ship-outside-parts';
import type { Paint } from './ship-outside-paint';
import type { Stage } from './stage';
import { rough } from './terrain';

/** A point of the starboard outline: where it is, which way is out, and how far along her skin it lies. */
interface Rim { x: number; z: number; nx: number; nz: number; s: number }
const bend = (a: [number, number], c: [number, number], b: [number, number], n: number) => Array.from({ length: n }, (_, k): [number, number] => { const t = k / n; return [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1]]; });
/** Half of her outline at the deck, from the stem round the shoulder to the middle of the stern. It covers the steps that she collides with and rounds their corners off. */
const RIM: Rim[] = (() => {
  const p = [...bend([0, -9.15], [1.18, -9.15], [2.8, -7.374], 40), ...bend([2.8, -7.374], [5.12, -4.82], [7.45, -2.26], 30), ...bend([7.45, -2.26], [9.03, -0.52], [9.03, 1.6], 40), ...bend([9.03, 1.6], [9.03, 40], [9.03, 75.1], 4), ...bend([9.03, 75.1], [9.03, 76.03], [8.1, 76.03], 16), [8.1, 76.03], [0, 76.03]] as [number, number][];
  let s = 0; const line = p.map(([x, z], n) => { if (n) s += Math.hypot(x - p[n - 1]![0], z - p[n - 1]![1]); return { x, z, nx: 0, nz: 0, s }; }), zero = line.find((q) => q.z >= 1.6)!.s - 1.6;
  line.forEach((q, n) => { const a = line[Math.max(0, n - 1)]!, b = line[Math.min(line.length - 1, n + 1)]!, dx = n ? b.x - a.x : 1, dz = n ? b.z - a.z : 0, l = Math.hypot(dx, dz); q.nx = dz / l; q.nz = -dx / l; q.s -= zero; });
  const end = line.at(-1)!; end.nx = 0; end.nz = 1; return line;
})();
/** The way along her skin: S0 at the stem, equal to Z along her straight side, S1 at the middle of the stern. */
export const S0 = RIM[0]!.s, S1 = RIM.at(-1)!.s;
const { max, min, sin, PI, exp } = Math, smooth = (a: number, b: number, v: number) => { const t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function rim(s: number): Rim { let a = 0, b = RIM.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (RIM[m]!.s <= s) a = m; else b = m; } const p = RIM[a]!, q = RIM[b]!, t = min(1, max(0, (s - p.s) / (q.s - p.s))), mix = (u: number, v: number) => u + (v - u) * t; return { x: mix(p.x, q.x), z: mix(p.z, q.z), nx: mix(p.nx, q.nx), nz: mix(p.nz, q.nz), s }; }

/** Blows that she has taken: s, height, width, depth. */
const DENTS = Array.from({ length: 90 }, (_, n) => { const h = (k: number) => { const v = sin(n * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }, bow = n < 26; return [bow ? -10.5 + h(1) * 12 : h(1) * 80, bow ? 0.8 + h(2) * 5 : 0.6 + h(2) ** 2 * 6.5, 0.35 + h(3) * 0.8, 0.02 + h(4) * 0.05, h(5) < 0.5 ? 1 : -1] as const; });
/** How far the plating lies inside the smooth shape: sunk between the frames, lapped at every strake, dented. Never outside it. */
function worn(s: number, y: number, side: number): number {
  const u = s + side * 20.7, soft = rough(u * 0.9, y * 0.8, 3), row = Math.floor(y / 1.9 + 1e-4); let d = (0.006 + 0.03 * soft * soft) * sin((s * PI) / 0.7) ** 2 * (0.35 + 0.65 * Math.abs(sin(((y - row * 1.9) * PI) / 1.9)));
  if (row % 2) d += 0.014;
  for (const [a, h, w, deep, on] of DENTS) if (on === side || a < -9) { const q = ((s - a) ** 2 + (y - h) ** 2 * 1.7) / (w * w); if (q < 6) d += deep * exp(-q); }
  return d;
}
/** How her sides lean: back towards the ice, out towards the deck at the bow. */
const lean = (s: number, y: number) => (0.3 * max(0, 1 - y / 9) ** 1.4 - 0.07 * smooth(5.5, 9, y) * smooth(S0, S0 + 3, s)) * smooth(0.4, -3.4, s);
/** The stem is a casting that stands out between the plates: a rounded bar, thicker towards the ice. */
const nose = (s: number, y: number) => 0.12 * (1 - y / 10) * exp(-(((s - S0) / 0.16) ** 4));
/** A point on her side, `out` metres off the plating. `side`: 1 starboard, -1 port. */
export function skin(s: number, y: number, side = 1, out = 0, flat = false): V3 { const r = rim(s), d = out - lean(s, y) - (flat ? 0 : worn(s, y, side)) + nose(s, y); return [side * (r.x + r.nx * d), y, r.z + r.nz * d]; }
/** The way out of her side there, about Y: a `Spot` turned by it looks away from her. */
export const turnAt = (s: number, side = 1) => { const r = rim(s); return Math.atan2(side * r.nx, r.nz); };
export const spotAt = (b: Batch, paint: Paint, s: number, y: number, side = 1, out = 0) => new Spot(b, paint, skin(s, y, side, out, true), turnAt(s, side));
/** Free room between her plating and what she collides with near the ice, where things may be heaped up; more at the bow, which leans back. */
export const room0 = (s: number, y: number) => 0.13 + max(0, lean(s, y)) * 0.9 + (s < 0.6 && s > -3 ? 0.12 : 0);

/** A shape swept along her side: the profile is given as [out, height] pairs, from above to below. */
export function sweep(b: Batch, m: Material, profile: readonly (readonly [number, number])[], from: number, to: number, side: number, step = 0.35, shake = 0) {
  const n = max(1, Math.ceil((to - from) / step)), p: number[] = [], index: number[] = [], w = profile.length;
  for (let k = 0; k <= n; k++) { const s = from + ((to - from) * k) / n; for (const [o, y] of profile) p.push(...skin(s, y - (shake ? shake * rough(s * 1.7 + side * 9, y, 5) : 0), side, o - (shake ? shake * rough(s * 2.3, y, side + 8) : 0), true)); }
  for (let k = 0; k < n; k++) for (let j = 0; j + 1 < w; j++) { const a = k * w + j, c = a + w; if (side > 0) index.push(a, c, a + 1, a + 1, c, c + 1); else index.push(a, a + 1, c, a + 1, c + 1, c); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals(); b.put(m, g);
}

/** Where the anchors hang: middle and half size of the pocket. */
const POCKET = { s: -5.3, y: 6.05, w: 1.12, h: 1.28 };

/** Her plating from the stem to the stern, and the plates of the deck. */
export function plating(stage: Stage, paint: Paint) {
  for (const side of [1, -1]) {
    const columns: number[] = [], rows: number[] = []; const { s: ps, y: py, w: pw, h: ph } = POCKET;
    for (let s = S0; s < S1; s += s < S0 + 0.35 ? 0.035 : s < 2 ? 0.14 : s > 75.2 && s < 76.8 ? 0.08 : s > 77 ? 0.35 : 0.14) if (Math.min(Math.abs(s - ps + pw), Math.abs(s - ps - pw)) > 0.06) columns.push(s); columns.push(S1, ps - pw, ps + pw); columns.sort((a, c) => a - c);
    for (let k = -0.5; k < 4.74; k += 1) { const y0 = max(-1, (k < 0 ? -1 : Math.floor(k)) * 1.9); for (let j = 0; j < 7; j++) rows.push(j === 0 ? y0 + 0.008 : y0 + (j * 1.9) / 6 - (j === 6 ? 0.008 : 0)); }
    const y = [...rows.filter((v) => v > -1 && v < 8.99 && min(Math.abs(v - py - ph), Math.abs(v - py + ph)) > 0.05), -1, 9.005, py - ph, py + ph].sort((a, c) => a - c);
    const p: number[] = [], t: number[] = [], index: number[] = [], w = y.length;
    for (const s of columns) { const r = rim(s); for (const h of y) { p.push(...skin(s, h, side)); t.push(side * -r.nz, 0, r.nx, s); } }
    for (let n = 0; n + 1 < columns.length; n++) for (let k = 0; k + 1 < w; k++) {
      const s = (columns[n]! + columns[n + 1]!) / 2, h = (y[k]! + y[k + 1]!) / 2; if (Math.abs(s - ps) < pw && Math.abs(h - py) < ph) continue;
      const a = n * w + k, c = a + w; if (side < 0) index.push(a, c, a + 1, a + 1, c, c + 1); else index.push(a, a + 1, c, a + 1, c + 1, c);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('skin', new Float32BufferAttribute(t, 4)); g.setIndex(index); g.computeVertexNormals(); stage.add(new Mesh(g, paint.hull));
  }
  const top = new Shape(), line = RIM.filter((_, n) => n % 2 === 0 || n > RIM.length - 4); line.forEach((q, n) => (n ? top.lineTo(q.x, -q.z) : top.moveTo(q.x, -q.z))); for (const q of [...line].reverse()) if (q.x > 0) top.lineTo(-q.x, -q.z);
  const hatch = new Path(); hatch.moveTo(-4, -22); hatch.lineTo(-4, -32); hatch.lineTo(4, -32); hatch.lineTo(4, -22); hatch.closePath(); top.holes.push(hatch);
  // Nor any inside the bridge building: the shaft to the bridge goes up through this height, and snow would lie in it.
  const house = new Path(); house.moveTo(-6.95, -46.05); house.lineTo(-6.95, -69.95); house.lineTo(6.95, -69.95); house.lineTo(6.95, -46.05); house.closePath(); top.holes.push(house);
  stage.add(new Mesh(new ShapeGeometry(top).rotateX(-PI / 2).translate(0, 9.004, 0), paint.deck));
}

/** Anchors, stem, and the bars that take the rubbing. */
export function trimHull(paint: Paint, b: Batch) {
  const { red, dark } = paint;
  // Half-round rubbing strakes with end caps, a sheer strake, and the waterway bar on the deck's edge.
  const bar = (y: number, o: number, h: number): [number, number][] => Array.from({ length: 7 }, (_, n) => { const a = (n / 6) * PI; return [-0.03 + sin(a) * o, y + Math.cos(a) * h]; });
  for (const side of [1, -1]) {
    sweep(b, red, [[-0.02, 9.02], [0.05, 9.02], [0.075, 8.99], [0.075, 8.68], [0.05, 8.65], [-0.04, 8.65]], S0, S1, side, 0.35, 0.012);
    sweep(b, dark, [[-0.16, 9.0], [-0.155, 9.05], [-0.03, 9.05], [-0.02, 9.0]], S0, S1, side);
    sweep(b, red, bar(3.95, 0.12, 0.1), 0.6, 75, side, 0.3, 0.03); sweep(b, red, bar(6.55, 0.09, 0.07), 1.4, 74.8, side, 0.3, 0.02);
    anchor(spotAt(b, paint, POCKET.s, POCKET.y, side));
  }
  // The seam in the middle of the stern has a strap over it.
  b.box(red, [0.3, 9.4, 0.03], [0, 4.2, 76.03]);
}

const PLATE = { bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 2, curveSegments: 6 };
/** A stockless anchor hauled up into a deep pocket in the plating, its chain going up through the hawse pipe. */
function anchor(o: Spot) {
  const { red, dark, crust } = o.paint, iron = o.paint.part(0x4c5154), { w, h } = POCKET, deep = 0.72;
  // The pocket: a rounded rim welded on, walls that close in towards the back, a back plate.
  const cover = new Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new Vector2(x! * (w + 0.08), y! * (h + 0.08)))); cover.holes.push(rounded(new Path(), w * 2 - 0.16, h * 2 - 0.16, 0.5) as Path);
  o.put(red, new ShapeGeometry(cover, 8), [0, 0, 0.012]).put(red, frame(w * 2 - 0.16, h * 2 - 0.16, 0.13, 0.1, 0.5), [0, 0, -0.02]).put(red, frame(w * 2 - 0.2, h * 2 - 0.2, 0.05, 0.13, 0.5), [0, 0, -0.02]);
  const a = (rounded(new Shape(), w * 2 - 0.16, h * 2 - 0.16, 0.5) as Shape).getPoints(8), c = a.map((q) => ({ x: q.x * 0.74, y: q.y * 0.74 })), p: number[] = [], index: number[] = [], n = a.length;
  for (let q = 0; q < n; q++) p.push(a[q]!.x, a[q]!.y, 0.02, c[q]!.x, c[q]!.y + 0.1, -deep); for (let q = 0; q + 1 < n; q++) { const i = q * 2; index.push(i, i + 2, i + 1, i + 1, i + 2, i + 3); }
  const wall = new BufferGeometry(); wall.setAttribute('position', new Float32BufferAttribute(p, 3)); wall.setIndex(index); wall.computeVertexNormals(); o.put(red, wall).put(dark, frame((w * 2 - 0.16) * 0.76, (h * 2 - 0.16) * 0.76, 0, 0.02, 0.36), [0, 0.1, -deep - 0.01]);
  // Hawse pipe in the upper half.
  const lay = new Matrix4().makeRotationX(PI / 2 - 0.5); o.put(red, new TorusGeometry(0.33, 0.085, 10, 24), [0, 0.56, -deep + 0.1], new Matrix4().makeRotationX(-0.5)).put(dark, new CylinderGeometry(0.31, 0.31, 0.3, 20), [0, 0.6, -deep - 0.04], lay);
  // Shank, crown and two flukes, cast in one weight.
  const at = new Matrix4().makeTranslation(0, -0.02, 0.2).multiply(new Matrix4().makeRotationX(-0.2)).multiply(new Matrix4().makeScale(1.06, 1.06, 1.06)), put = (g: BufferGeometry, x: number, y: number, z: number, m = new Matrix4()) => o.put(iron, g, [0, 0, 0], at.clone().multiply(new Matrix4().makeTranslation(x, y, z)).multiply(m));
  const shank = new Shape(); shank.moveTo(-0.1, 0.72); shank.lineTo(-0.15, -0.6); shank.lineTo(0.15, -0.6); shank.lineTo(0.1, 0.72); shank.closePath(); put(new ExtrudeGeometry(shank, { ...PLATE, depth: 0.16 }), 0, 0, -0.3);
  const crown = new Shape(); crown.moveTo(-0.62, -0.98); crown.quadraticCurveTo(0, -1.12, 0.62, -0.98); crown.lineTo(0.68, -0.66); crown.quadraticCurveTo(0, -0.5, -0.68, -0.66); crown.closePath(); put(new ExtrudeGeometry(crown, { ...PLATE, depth: 0.32 }), 0, 0, -0.34);
  for (const s of [-1, 1]) {
    const fluke = new Shape(); fluke.moveTo(s * 0.24, -0.86); fluke.lineTo(s * 0.72, -0.9); fluke.quadraticCurveTo(s * 0.92, -0.3, s * 0.72, 0.48); fluke.quadraticCurveTo(s * 0.46, 0.1, s * 0.3, -0.3); fluke.closePath();
    put(new ExtrudeGeometry(fluke, { ...PLATE, depth: 0.09 }), 0, 0, -0.1, new Matrix4().makeRotationX(0.13)); put(new ExtrudeGeometry(new Shape([[0, 0], [0.07, 0.9], [-0.07, 0.9]].map(([x, y]) => new Vector2(x, y))), { depth: 0.05, bevelEnabled: false }), s * 0.58, -0.7, 0, new Matrix4().makeRotationX(0.13));
  }
  put(new TorusGeometry(0.15, 0.05, 8, 18), 0, 0.74, -0.2, new Matrix4().makeRotationY(PI / 2));
  for (let k = 0; k < 5; k++) put(new TorusGeometry(0.115, 0.042, 7, 14).scale(0.72, 1.3, 1), 0, 0.95 + k * 0.05, -0.3 - k * 0.14, new Matrix4().makeRotationX(-1.2).multiply(new Matrix4().makeRotationY(k % 2 ? 0.3 : 1.87)));
  // Ice has gathered on the lower lip and on the crown.
  const lump = new BufferGeometry(), P: number[] = [], I: number[] = [], U = 26; for (let u = 0; u <= U; u++) for (let v = 0; v <= 6; v++) { const x = (u / U - 0.5) * (w * 2 - 0.55), b = (v / 6) * PI, r = 0.1 + 0.14 * rough(x * 3 + o.matrix.elements[12]!, v, 4); P.push(x, -h + 0.13 + sin(b) * r * (1 - (2 * u / U - 1) ** 4), -0.02 - Math.cos(b) * 0.3 * (0.6 + r)); }
  for (let u = 0; u < U; u++) for (let v = 0; v < 6; v++) { const i = u * 7 + v; I.push(i, i + 1, i + 7, i + 7, i + 1, i + 8); } lump.setAttribute('position', new Float32BufferAttribute(P, 3)); lump.setIndex(I); lump.computeVertexNormals(); o.put(crust, lump);
}
