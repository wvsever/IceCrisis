/** The race boat in parts: everything that does not move is joined per material and shared by all boats. */
import { FLOOR } from './driver.ts';
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, CylinderGeometry, DataArrayTexture, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial,
  PlaneGeometry, RepeatWrapping, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, Euler, Quaternion,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { badge, cloth, gelcoat, lacquer, line, matting, plastic, screen, steel as rails, tins, vinyl } from './boat-skin.ts';

type P = [number, number, number];
export { FLOOR };
export const STERN = -2.35, BOW = 2.65;
const PIT = [-1.75, 0.95] as const;

// ---- Lines of the hull ----
/** The shape of the hull at a distance from the stern: half width, height of the edge, keel and chine. */
function section(z: number) {
  const t = (z - STERN) / (BOW - STERN), nose = Math.max(0, (t - 0.45) / 0.55);
  const width = 1.02 * (0.9 + 0.1 * Math.min(1, t * 3)) * Math.sqrt(Math.max(0, 1 - nose ** 2.3));
  const edge = 0.52 + 0.1 * t + 0.2 * nose ** 2, keel = -0.42 + (edge + 0.36) * nose ** 3.2;
  return { width, edge, keel, chine: keel + (edge - keel) * (0.3 + 0.15 * nose) };
}
const inner = (z: number) => Math.max(0, section(z).width - 0.2);
/** Between the chine (0) and the edge (1), with a fold where the paint begins. */
const side = (z: number, u: number): P => {
  const s = section(z), fold = 0.56, x = u < fold ? 0.84 + (0.95 - 0.84) * (u / fold) : 0.95 + 0.05 * ((u - fold) / (1 - fold));
  return [s.width * x, s.chine + (s.edge - s.chine) * u, z];
};
const deckY = (x: number, z: number) => { const s = section(z), w = Math.max(0.05, inner(z)); return s.edge + 0.03 + 0.17 * Math.min(1, s.width) * (1 - Math.min(1, Math.abs(x) / w) ** 2); };

// ---- Tools ----
/** A smooth sheet from a formula along the boat (z) and across (u, 0 to 1), on both sides unless told otherwise. */
function loft(from: number, to: number, at: (z: number, u: number) => P, n = 32, m = 1, sides: readonly number[] = [1, -1]) {
  const list = sides.map((k) => {
    const p: number[] = [], uv: number[] = [], index: number[] = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const z = from + ((to - from) * i) / n, q = at(z, j / m); p.push(q[0] * k, q[1], q[2]); uv.push(k > 0 ? 1 - i / n : i / n, j / m); }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; index.push(...(k > 0 ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
    return g;
  });
  return join(list);
}
function join(list: BufferGeometry[]) {
  const same = list.map((g) => { const o = g.index ? g.toNonIndexed() : g; for (const name of Object.keys(o.attributes)) if (!['position', 'normal', 'uv'].includes(name)) o.deleteAttribute(name); o.morphAttributes = {}; return o; });
  return mergeGeometries(same)!;
}
const put = (g: BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1)));
const pipe = (points: readonly P[], r: number, steps = 24, round = 8) => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), steps, r, round);
const both = (make: (k: 1 | -1) => BufferGeometry) => [make(1), make(-1)];
/** A box with rounded edges. */
function pad(w: number, h: number, d: number, r: number, cut = 3) {
  const g = new BoxGeometry(w, h, d, cut * 2, cut * 2, cut * 2), p = g.attributes.position!, v = new Vector3(), c = new Vector3(), half = new Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  const n = g.attributes.normal!;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // The cuts of the box are moved to the corners, where they are needed.
    for (const [axis, size, at] of [['x', w / 2, half.x], ['y', h / 2, half.y], ['z', d / 2, half.z]] as const) { const t = v[axis] / size; v[axis] = Math.sign(t) * (Math.abs(t) < 0.4 ? at * (Math.abs(t) / 0.4) : at + (r * (Math.abs(t) - 0.4)) / 0.6); }
    c.copy(v).clamp(half.clone().negate(), half); v.sub(c).normalize(); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

// ---- Pictures ----
function picture(w: number, h: number, paint: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')!);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
/** The number of a boat: dark on a white disc. */
const numbered = (n: number) => (x: CanvasRenderingContext2D) => {
  // On the right half its registration, a plate for the stern that is twice as wide as high, so everything in it is drawn half as wide.
  x.save(); x.translate(384, 0); x.scale(0.5, 1); x.fillStyle = '#161c20'; x.fillRect(-250, 4, 500, 248); x.fillStyle = '#eef2f3'; x.fillRect(-240, 14, 480, 228); x.fillStyle = '#161c20'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '800 128px "Segoe UI", system-ui, sans-serif'; x.fillText(`IR 10${n}`, 0, 94, 440); x.font = '700 60px "Segoe UI", system-ui, sans-serif'; x.fillText('ARCTIC CUP', 0, 196, 440); x.restore();
  x.fillStyle = '#f4f7f8'; x.beginPath(); x.arc(128, 128, 120, 0, 7); x.fill(); x.lineWidth = 9; x.strokeStyle = '#161c20'; x.beginPath(); x.arc(128, 128, 108, 0, 7); x.stroke();
  x.fillStyle = '#161c20'; x.font = 'italic 900 168px "Segoe UI", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 122, 136);
};
/** The pictures of all eight boats, number 1 first, from the top down. */
const numbers = () => {
  const c = document.createElement('canvas'), W = c.width = 512, H = c.height = 256, N = 8, x = c.getContext('2d', { willReadFrequently: true })!, all = new Uint8Array(W * H * 4 * N);
  for (let n = 0; n < N; n++) { x.clearRect(0, 0, W, H); x.save(); numbered(n + 1)(x); x.restore(); all.set(x.getImageData(0, 0, W, H).data, n * W * H * 4); }
  const t = new DataArrayTexture(all, W, H, N); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
};
/** What is written on the cover of the engine. */
const decal = () => picture(512, 160, (x) => { x.fillStyle = '#eef3f5'; x.font = 'italic 900 104px "Segoe UI", system-ui, sans-serif'; x.textBaseline = 'middle'; x.fillText('ARCTIC', 14, 62, 350); x.fillStyle = '#12181c'; x.fillRect(372, 14, 132, 96); x.fillStyle = '#eef3f5'; x.font = 'italic 900 84px "Segoe UI", system-ui, sans-serif'; x.fillText('90', 386, 64, 108); for (let k = 0; k < 3; k++) x.fillRect(14 + k * 30, 122 + k * 12, 490 - k * 60, 6); });
const gauges = () => picture(512, 160, (x) => {
  x.fillStyle = '#11171b'; x.fillRect(0, 0, 512, 160);
  for (const [cx, r, sweep, red] of [[92, 62, 0.62, 0.8], [256, 70, 0.72, 0.85], [420, 62, 0.45, 0.78]] as const) {
    x.fillStyle = '#05080a'; x.beginPath(); x.arc(cx, 80, r, 0, 7); x.fill(); x.lineWidth = 6; x.strokeStyle = '#aab4ba'; x.stroke();
    for (let k = 0; k <= 10; k++) { const a = 2.36 + (k / 10) * 4.71; x.strokeStyle = k / 10 >= red ? '#ff5038' : '#e8f1f4'; x.lineWidth = k % 5 ? 3 : 5; x.beginPath(); x.moveTo(cx + Math.cos(a) * (r - 9), 80 + Math.sin(a) * (r - 9)); x.lineTo(cx + Math.cos(a) * (r - 21), 80 + Math.sin(a) * (r - 21)); x.stroke(); }
    const a = 2.36 + sweep * 4.71; x.strokeStyle = '#ff7a30'; x.lineWidth = 6; x.beginPath(); x.moveTo(cx, 80); x.lineTo(cx + Math.cos(a) * (r - 18), 80 + Math.sin(a) * (r - 18)); x.stroke(); x.fillStyle = '#cfd8dc'; x.beginPath(); x.arc(cx, 80, 8, 0, 7); x.fill();
  }
});
/** Grooved foam on the floor, so paws do not slip. */
const grooves = () => { const t = picture(128, 128, (x) => { x.fillStyle = '#5d6a71'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#30393e'; for (let k = 0; k < 4; k++) x.fillRect(k * 32, 0, 6, 128); x.fillStyle = 'rgba(255,255,255,.05)'; for (let k = 0; k < 500; k++) x.fillRect((k * 71) % 128, (k * 37) % 128, 2, 2); }); t.wrapS = t.wrapT = RepeatWrapping; return t; };

// ---- Materials ----
export const MATERIALS = {
  white: gelcoat(), paint: lacquer(), cloth: cloth(), dark: plastic(), pad: vinyl(), steel: rails(), red: tins(), rope: line(), mat: matting(grooves()), glass: screen(), badge: badge(numbers()),
  gauges: new MeshStandardMaterial({ map: gauges(), roughness: 0.25, emissive: 0xffffff, emissiveMap: gauges(), emissiveIntensity: 0.35, side: DoubleSide }), decal: new MeshStandardMaterial({ map: decal(), roughness: 0.4, alphaTest: 0.5, side: DoubleSide }),
  portLight: new MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2010, emissiveIntensity: 0.35, roughness: 0.2 }), starboardLight: new MeshStandardMaterial({ color: 0x12d86a, emissive: 0x08d050, emissiveIntensity: 0.3, roughness: 0.2 }),
};

// ---- Hull and deck ----
const transom = () => {
  const s = section(STERN), shape = new Shape([[0, s.keel], [s.width * 0.84, s.chine], [s.width * 0.95, s.chine + (s.edge - s.chine) * 0.56], [s.width, s.edge], [inner(STERN), s.edge + 0.03], [0, deckY(0, STERN)], [-inner(STERN), s.edge + 0.03], [-s.width, s.edge], [-s.width * 0.95, s.chine + (s.edge - s.chine) * 0.56], [-s.width * 0.84, s.chine]].map(([x, y]) => new Vector2(x, y)));
  return put(new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false }), 0, 0, STERN - 0.01);
};
/** The wall between the deck and the floor at an end of the pit. */
const bulkhead = (z: number) => loft(-inner(z), inner(z), (x, u) => [x, FLOOR + (deckY(x, z) - FLOOR) * u, z], 16, 1, [1]);
const bottom = (z: number, u: number): P => { const s = section(z); return [s.width * 0.84 * u, s.keel + (s.chine - s.keel) * u ** 1.25, z]; };
/** Rails under the hull that throw the water aside. */
const strake = (u: number, to: number) => loft(STERN, to, (z, v) => { const p = bottom(z, u), out = Math.min(1, (to - z) * 2); return [p[0] + [0, 0.045, 0.05][Math.round(v * 2)]! * out, p[1] + [-0.004, -0.03, 0.012][Math.round(v * 2)]! * out, z]; }, 24, 2);
/** A band of paint on the side that narrows towards the stern. */
const flash = (low: (t: number) => number, high: (t: number) => number, from: number, to: number) => loft(from, to, (z, u) => { const t = (z - from) / (to - from), p = side(z, low(t) + (high(t) - low(t)) * u); return [p[0] + 0.007, p[1], z]; }, 30, 2);
const ribbon = (x0: number, x1: number, from: number, to: number) => loft(from, to, (z, u) => { const k = Math.min(1, inner(z) / 0.75), x = (x0 + (x1 - x0) * u) * k; return [x, deckY(x, z) + 0.006, z]; }, 20, 3);

const white = join([
  loft(STERN, BOW, bottom, 36, 5), loft(STERN, BOW, (z, u) => side(z, u * 0.56), 36, 2), transom(), strake(0.45, 1.5), strake(0.75, 1.9),
  flash((t) => 0.7 + 0.1 * t, (t) => 0.7 + 0.1 * t + 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.7, STERN + 0.3, 2.1),
]);
const paint = join([
  loft(STERN, BOW, (z, u) => side(z, 0.56 + 0.44 * u), 36, 2),
  loft(STERN, BOW, (z, u) => { const s = section(z); return [s.width - (s.width - inner(z)) * u, s.edge + 0.03 * Math.sin((u * Math.PI) / 2), z]; }, 36, 3),
  loft(PIT[1], BOW, (z, u) => { const x = inner(z) * (1 - u); return [x, deckY(x, z), z]; }, 26, 7), loft(STERN, PIT[0], (z, u) => { const x = inner(z) * (1 - u); return [x, deckY(x, z), z]; }, 6, 7),
  // A thin line just above the water.
  flash(() => 0.12, () => 0.24, STERN + 0.02, 2.35),
]);
/** Stripes over the bow. */
export const STRIPES = join([ribbon(0.08, 0.24, PIT[1] + 0.02, 2.5), ribbon(0.3, 0.34, PIT[1] + 0.02, 2.4)]);

// ---- On deck ----
const glassAt = (n: number, high: boolean): P => { const a = (n - 0.5) * 2.3, x = Math.sin(a) * 0.82, z = 0.62 + Math.cos(a) * 0.55; return high ? [x * 0.86, 1.14, z - 0.32] : [x, Math.max(0.6, deckY(x, z) + 0.01), z]; };
const glass = loft(0, 1, (n, u) => { const a = glassAt(n, false), b = glassAt(n, true); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; }, 20, 1, [1]);
const along = (high: boolean) => Array.from({ length: 13 }, (_, n) => glassAt(n / 12, high));
const rubRail = both((k) => pipe(Array.from({ length: 33 }, (_, n) => { const z = BOW - (BOW - STERN - 0.01) * (1 - n / 32) ** 2, s = section(z); return [k * (s.width + 0.008), s.edge - 0.012, z] as P; }), 0.032, 72));
const coaming = both((k) => pipe(Array.from({ length: 11 }, (_, n) => { const z = PIT[0] + ((PIT[1] - PIT[0]) * n) / 10; return [k * (inner(z) - 0.01), section(z).edge + 0.045, z] as P; }), 0.05, 30, 10));
const cleat = (x: number, z: number) => { const y = deckY(x, z); return [put(new CylinderGeometry(0.012, 0.016, 0.05, 8), x, y + 0.02, z - 0.04), put(new CylinderGeometry(0.012, 0.016, 0.05, 8), x, y + 0.02, z + 0.04), pipe([[x, y + 0.05, z - 0.12], [x, y + 0.058, z], [x, y + 0.05, z + 0.12]], 0.013, 8, 6)]; };
const onEdge = (x: number, z: number) => section(z).edge + 0.035 + (Math.abs(x) < inner(z) ? deckY(x, z) - section(z).edge - 0.03 : 0);

/** The console seen from the side, as wide as the bear needs. */
const console_ = () => {
  const s = new Shape([[0.52, FLOOR], [0.47, 0.6], [0.5, 0.78], [0.62, 1.0], [0.72, 1.03], [0.9, 0.9], [0.95, FLOOR]].map(([z, y]) => new Vector2(z, y)));
  return put(new ExtrudeGeometry(s, { depth: 0.84, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }), 0.42, 0, 0, 0, -Math.PI / 2);
};
const dark = join([
  ...rubRail, console_(), pipe(along(true), 0.013, 30, 6), pipe(along(false), 0.017, 30, 6), ...[0, 0.3, 0.7, 1].map((n) => pipe([glassAt(n, false), glassAt(n, true)], 0.012, 2, 6)),
  // Air for the bilge, behind slats on both sides of the bow deck.
  ...both((k) => join([0, 1, 2, 3].map((n) => { const z = 1.3 + n * 0.085, x = k * 0.52 * Math.min(1, inner(z) / 0.75); return put(new BoxGeometry(0.17, 0.018, 0.05), x, deckY(x, z) + 0.012, z, 0.5); }))),
  // Throttle, fire extinguisher top, legs under the rest and the bracket of the engine.
  put(pad(0.13, 0.1, 0.24, 0.03, 2), -0.6, 0.66, 0.28), put(new SphereGeometry(0.035, 12, 8), -0.6, 0.86, 0.34),
  put(new CylinderGeometry(0.03, 0.03, 0.07, 10), -0.62, 0.56, -1.5), put(pad(0.4, 0.3, 0.14, 0.03, 2), 0, 0.42, STERN - 0.06),
  // The hose, the grip and the strap of the extinguisher, the cap of the petrol tank with its pipe to the engine, and buttons beside the wheel.
  pipe([[-0.62, 0.58, -1.5], [-0.55, 0.6, -1.47], [-0.535, 0.5, -1.45], [-0.55, 0.32, -1.46]], 0.011, 16, 6), put(new BoxGeometry(0.025, 0.02, 0.13), -0.62, 0.6, -1.46, -0.25), put(new CylinderGeometry(0.063, 0.063, 0.025, 14), -0.62, 0.34, -1.5), put(new CylinderGeometry(0.035, 0.035, 0.035, 12), 0.45, FLOOR + 0.285, -1.4),
  pipe([[0.55, FLOOR + 0.27, -1.55], [0.5, FLOOR + 0.42, -1.68], [0.34, 0.66, -1.86], [0.2, 0.72, -2.1], [0.1, 0.72, STERN - 0.12]], 0.012, 26, 6), ...[-0.3, -0.24, -0.18].map((x) => put(new CylinderGeometry(0.012, 0.012, 0.02, 8), x, 0.985, 0.575, 0.6)),
  // Along the top of the stern, where the engine is lifted over, and the holes through which the pit drains.
  pipe([[-0.8, section(STERN).edge + 0.012, STERN - 0.012], [0, section(STERN).edge + 0.012, STERN - 0.02], [0.8, section(STERN).edge + 0.012, STERN - 0.012]], 0.02, 10, 6), ...both((k) => put(new CylinderGeometry(0.032, 0.032, 0.01, 14), k * 0.34, 0.1, STERN - 0.012, Math.PI / 2)),
  pipe([[0.16, 0.6, STERN + 0.08], [0.26, 0.86, STERN - 0.02], [0.14, 0.74, STERN - 0.18]], 0.02, 14, 6), pipe([[-0.16, 0.6, STERN + 0.08], [-0.25, 0.8, STERN], [-0.14, 0.72, STERN - 0.18]], 0.016, 14, 6),
  ...both((k) => put(new BoxGeometry(0.26, 0.02, 0.24), k * 0.55, -0.12, STERN - 0.12, 0.12)),
]);
const padding = join([
  ...coaming,
  // The rest behind the bear, with three cushions.
  ...[-0.23, 0, 0.23].map((x) => put(pad(0.225, 0.26, 0.13, 0.045), x, 0.66, -1.2, 0.12)), put(pad(0.7, 0.1, 0.2, 0.04), 0, 0.48, -1.22),
  ...both((k) => put(pad(0.05, 0.2, 1.3, 0.022, 2), k * 0.745, 0.4, -0.75)),
]);
const steel = join([
  ...both((k) => { const at = (z: number, up: number): P => { const x = k * (inner(z) - 0.03); return [x, onEdge(x, z) + up, z]; }; return pipe([at(1.12, 0), at(1.18, 0.1), at(1.4, 0.13), at(1.75, 0.13), at(1.95, 0.1), at(2.0, 0)], 0.014, 30, 8); }),
  // A rail around the stern, posts under the cushions, trim rams and the towing eye.
  ...both((k) => pipe([[k * 0.72, 0.56, -1.98], [k * 0.72, 0.74, -2.0], [k * 0.7, 0.8, -2.14], [k * 0.52, 0.8, -2.24], [k * 0.4, 0.74, -2.26], [k * 0.4, 0.58, -2.26]], 0.016, 28, 8)),
  ...both((k) => put(new CylinderGeometry(0.02, 0.02, 0.4, 10), k * 0.27, 0.3, -1.22)), ...both((k) => put(new CylinderGeometry(0.015, 0.015, 0.2, 8), k * 0.55, 0, STERN - 0.08, 0.7)),
  put(new TorusGeometry(0.045, 0.012, 8, 16), 0, section(2.4).keel - 0.01, 2.42, 0, Math.PI / 2), ...cleat(0, 2.2), ...cleat(0.36, -1.95), ...cleat(-0.36, -1.95),
  put(new CylinderGeometry(0.011, 0.011, 0.2, 8), -0.6, 0.77, 0.31, 0.3), put(new CylinderGeometry(0.03, 0.03, 0.34, 12), 0, 0.98, 0.5, -0.5 + Math.PI / 2),
  put(new TorusGeometry(0.15, 0.013, 8, 28), 0, deckY(0, 1.62) + 0.008, 1.62, Math.PI / 2), put(new CylinderGeometry(0.03, 0.03, 0.02, 12), 0.62, 0.6, -1.88),
  // Rings around the drains, and plates that carry the engine.
  ...both((k) => put(new TorusGeometry(0.036, 0.008, 6, 16), k * 0.34, 0.1, STERN - 0.016)), ...both((k) => put(new BoxGeometry(0.05, 0.34, 0.012), k * 0.235, 0.4, STERN - 0.018)), ...both((k) => put(new TorusGeometry(0.034, 0.009, 6, 14, Math.PI), k * 0.7, 0.42, STERN - 0.02, 0, 0, Math.PI)),
  // The staff of the pennant.
  put(new CylinderGeometry(0.007, 0.012, 1.25, 8), -0.78, 1.18, -2.02, -0.08),
]);
const hatch = put(new CircleGeometry(0.145, 28), 0, deckY(0, 1.62) + 0.012, 1.62, -Math.PI / 2);
const red = join([put(new CylinderGeometry(0.06, 0.06, 0.3, 14), -0.62, 0.38, -1.5), put(new SphereGeometry(0.06, 14, 8), -0.62, 0.53, -1.5), put(pad(0.3, 0.26, 0.4, 0.05), 0.5, FLOOR + 0.14, -1.46)]);
const rope = join([...[0, 1, 2, 3].map((n) => put(new TorusGeometry(0.15 - n * 0.013, 0.02, 8, 30), -0.3 + (n % 2) * 0.012, FLOOR + 0.025 + n * 0.033, -1.5, Math.PI / 2 + (n % 2) * 0.06)), pipe([[-0.2, FLOOR + 0.13, -1.42], [-0.32, FLOOR + 0.2, -1.58], [-0.42, 0.5, -1.74], [-0.4, 0.68, -1.84], [-0.36, deckY(-0.36, -1.95) + 0.06, -1.93]], 0.016, 22, 7)]);
const mat = (() => { const g = loft(PIT[0], PIT[1], (z, u) => [inner(z) * (1 - u), FLOOR, z], 12, 1), p = g.attributes.position!; for (let n = 0; n < p.count; n++) g.attributes.uv!.setXY(n, p.getX(n) * 3.2, p.getZ(n)); return g; })();
const walls = join([loft(PIT[0], PIT[1], (z, u) => [inner(z), FLOOR + (section(z).edge + 0.03 - FLOOR) * u, z], 16, 1), bulkhead(PIT[0]), bulkhead(PIT[1])]);
/** The panel leans towards the bear. Its picture faces the stern. */
const panel = (() => { const g = new PlaneGeometry(0.78, 0.235); put(g, 0, 0, 0, 0, Math.PI); return put(g, 0, 0.912, 0.522, 0.5); })();
const lamp = (k: number) => { const z = 2.05, x = k * 0.2; return put(new SphereGeometry(0.035, 14, 10), x, deckY(x, z) + 0.02, z); };

/** What is the same on every boat, by material. */
export const FIXED: readonly (readonly [keyof typeof MATERIALS, BufferGeometry])[] = [
  ['white', join([white, walls])], ['paint', paint], ['dark', join([dark, hatch])], ['pad', padding], ['steel', steel], ['red', red], ['rope', rope], ['mat', mat], ['gauges', panel], ['portLight', lamp(1)], ['starboardLight', lamp(-1)], ['glass', glass],
];
/** The flag at the stern. Its zero is at the staff; the wind of the ride moves it, see `cloth`. */
export const FLAG = (() => { const g = new PlaneGeometry(1, 1, 16, 4), p = g.attributes.position!; for (let n = 0; n < p.count; n++) { const u = p.getX(n) + 0.5, v = p.getY(n); p.setXYZ(n, 0, v * 0.28 * (1 - 0.35 * u), -0.52 * u * (1 - 0.15 * (1 - Math.min(1, Math.abs(v) * 2)) * u)); } return g; })();
export const FLAG_AT = [-0.78, 1.68, -2.07] as const;
/** The number on both sides. */
export const NUMBERS = loft(-1.28, -0.7, (z, u) => { const p = side(z, 0.05 + 0.9 * u); return [p[0] + 0.012, p[1], z]; }, 6, 8);
/** The number takes the left half of its picture, the registration the right. */
const half = (g: BufferGeometry, right = 0) => { const t = g.attributes.uv!; for (let n = 0; n < t.count; n++) t.setX(n, (t.getX(n) + right) / 2); return g; };
half(NUMBERS);
export const REGISTRATION = join(both((k) => half(put(new PlaneGeometry(0.36, 0.18), k * 0.56, 0.36, STERN - 0.016, 0, Math.PI), 1)));

// ---- Engine and wheel ----
/** Turned with the wheel; its origin is where it hangs on the stern. */
const cowl = (() => {
  const g = pad(0.44, 0.46, 0.66, 0.14, 5), p = g.attributes.position!;
  // Lower and narrower towards the back, like a helmet.
  for (let n = 0; n < p.count; n++) { const t = Math.max(0, -p.getZ(n) / 0.33), y = p.getY(n); p.setXYZ(n, p.getX(n) * (1 - 0.14 * t), y > 0 ? y * (1 - 0.2 * t * t) : y, p.getZ(n)); }
  g.computeVertexNormals(); return put(g, 0, 0.42, -0.14);
})();
export const COWL = join([cowl, put(pad(0.2, 0.09, 0.34, 0.035), 0, 0.655, -0.02)]);
export const COWL_NUMBER = half(put(new CircleGeometry(0.115, 28), 0, 0.42, -0.476, 0, Math.PI));
/** The writing on both sides of the cover, which narrows to the back. */
export const COWL_DECAL = join(both((k) => { const g = put(new PlaneGeometry(0.4, 0.125, 8, 1), 0, 0.395, -0.12, 0, (k * Math.PI) / 2), p = g.attributes.position!; for (let n = 0; n < p.count; n++) p.setX(n, k * (0.2235 * (1 - 0.14 * Math.max(0, -(p.getZ(n) + 0.14) / 0.33)))); return g; }));
const foil = (w: number, h: number, d: number, taper: number) => { const g = new CylinderGeometry(1, 1, h, 18, 3), p = g.attributes.position!; for (let n = 0; n < p.count; n++) { const k = 1 - taper * (0.5 - p.getY(n) / h); p.setX(n, p.getX(n) * w * k); p.setZ(n, p.getZ(n) * d * k); } g.computeVertexNormals(); return g; };
export const ENGINE_DARK = join([
  put(pad(0.46, 0.1, 0.66, 0.045), 0, 0.2, -0.13), put(foil(0.09, 0.62, 0.2, 0.3), 0, -0.13, -0.1), put(new BoxGeometry(0.3, 0.015, 0.46), 0, -0.36, -0.16), put(new SphereGeometry(1, 16, 10).scale(0.075, 0.075, 0.3), 0, -0.62, -0.12), put(foil(0.05, 0.3, 0.15, 0.2), 0, -0.48, -0.1), put(foil(0.018, 0.2, 0.13, 0.4), 0, -0.76, -0.1),
  // Air intakes at the back of the cover, the seam where it comes off, and its latch.
  ...both((k) => join([0, 1, 2].map((n) => put(new BoxGeometry(0.012, 0.016, 0.12), k * 0.2, 0.535 - n * 0.03, -0.24, 0.25)))), put(pad(0.447, 0.012, 0.668, 0.006, 5), 0, 0.29, -0.14), put(pad(0.07, 0.05, 0.03, 0.01, 2), 0, 0.27, -0.475),
]);
export const ENGINE_WHITE = join(both((k) => put(new BoxGeometry(0.008, 0.035, 0.42), k * 0.219, 0.3, -0.12, 0.05)));
export const PROPELLER = join([put(new LatheGeometry([[0, -0.08], [0.03, -0.06], [0.045, 0], [0.045, 0.06]].map(([r, y]) => new Vector2(r, y)), 14), 0, 0, 0, Math.PI / 2), ...[0, 1, 2].map((n) => { const g = new CircleGeometry(0.09, 14); put(g, 0, 0.11, 0, 0, 0.6); return put(g, 0, 0, 0, 0, 0, (n * Math.PI * 2) / 3); })]);
export const WHEEL_RIM = new TorusGeometry(0.23, 0.027, 10, 32);
export const WHEEL_SPOKES = join([...[0, 1, 2].map((n) => put(put(new BoxGeometry(0.03, 0.21, 0.012), 0, 0.11, 0), 0, 0, 0, 0, 0, (n * Math.PI * 2) / 3 + Math.PI)), put(new CylinderGeometry(0.045, 0.045, 0.03, 16), 0, 0, 0, Math.PI / 2)]);
