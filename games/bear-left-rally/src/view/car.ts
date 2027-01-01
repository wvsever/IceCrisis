/** The rally car: a small hatchback with wide arches, studded tyres, lamps on the bonnet and a wing. All of it is made here, in metres. Its nose points to +z, so its right side is at -x. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RingGeometry, SphereGeometry, SpotLight, SRGBColorSpace, TorusGeometry, Vector3, type Material } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { abs, attribute, Fn, float, max, length, mix, positionLocal, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import type { Contact } from '../../../../arctic-engine/land/tracks.ts';
import { RALLY_CAR, wheelAt, type Car } from '../../../../arctic-engine/sim/car.ts';
import { smooth } from '../../../../arctic-engine/core/rolling.ts';

type Vec3 = Node<'vec3'>; type Float = Node<'float'>;
const SPEC = RALLY_CAR, { radius: R } = SPEC.wheel, FRONT = SPEC.front, REAR = -SPEC.rear, ARCH = 0.415, NOSE = 1.98, TAIL = -1.93;
const WHITE = new Color(0xe8ecee), SIGNAL = new Color(0xd2380f), INK = new Color(0x0d3348);
const line = (at: readonly (readonly [number, number])[], x: number) => { let n = 1; while (n < at.length - 1 && x > at[n]![0]) n++; const [a, p] = at[n - 1]!, [b, q] = at[n]!; return p + (q - p) * smooth(a, b, x); };

/** A skin over rows of points, smooth all over. */
function skin(rows: readonly (readonly (readonly [number, number, number])[])[], flip = false) {
  const W = rows[0]!.length, at: number[] = [], index: number[] = [];
  for (const row of rows) for (const [x, y, z] of row) at.push(x, y, z);
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, c = a + W; if (flip) index.push(a, a + 1, c, a + 1, c + 1, c); else index.push(a, c, a + 1, a + 1, c, c + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
/** Parts of plain colour in one mesh. */
class Parts {
  private readonly list: BufferGeometry[] = [];
  add(g: BufferGeometry, colour: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const c = new Color(colour), n = g.attributes.position!.count, data = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.toArray(data, k * 3); g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z); g.setAttribute('color', new BufferAttribute(data, 3)); g.deleteAttribute('uv'); this.list.push(g.index ? g.toNonIndexed() : g); return this; }
  box(w: number, h: number, d: number, colour: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) { const least = Math.min(w, h, d); return this.add(least < 0.02 ? new BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(0.022, least * 0.4)), colour, x, y, z, rx, ry, rz); }
  rod(a: Vector3, b: Vector3, r: number, colour: number) { const g = new CylinderGeometry(r, r, a.distanceTo(b), 8), d = b.clone().sub(a).normalize(), m = a.clone().add(b).multiplyScalar(0.5); g.rotateX(Math.PI / 2); const o = new Group(); o.position.copy(m); o.lookAt(m.clone().add(d)); o.updateMatrix(); g.applyMatrix4(o.matrix); return this.add(g, colour); }
  mesh(m: Material) { const o = new Mesh(mergeGeometries(this.list)!, m); o.castShadow = o.receiveShadow = true; return o; }
}

/** Half the width, the lower edge, the shoulder and the middle of the top, along the car. Heights from the ground. */
const wideAt = (z: number) => line([[TAIL, 0.76], [-1.7, 0.86], [REAR, 0.91], [-0.7, 0.855], [0.6, 0.855], [FRONT, 0.905], [1.65, 0.84], [NOSE, 0.66]], z);
const arch = (z: number) => { let y = 0.235; for (const w of [FRONT, REAR]) { const d = Math.abs(z - w); if (d < ARCH) y = Math.max(y, R + 0.03 + Math.sqrt(ARCH * ARCH - d * d)); } return y; };
const shoulder = (z: number) => line([[TAIL, 0.86], [-1.6, 0.96], [-0.6, 0.95], [0.75, 0.9], [1.4, 0.8], [1.8, 0.7], [NOSE, 0.56]], z), crown = (z: number) => line([[TAIL, 0.9], [-1.6, 1.0], [0.75, 0.97], [1.4, 0.875], [1.8, 0.765], [NOSE, 0.6]], z);
function shell() {
  const zs = [...new Set([...Array.from({ length: 79 }, (_, n) => TAIL + ((NOSE - TAIL) * n) / 78), ...[FRONT, REAR].flatMap((w) => [-ARCH, -ARCH + 0.004, -ARCH + 0.02, ARCH - 0.02, ARCH - 0.004, ARCH].map((d) => w + d))])].sort((a, b) => a - b);
  const rows = zs.map((z) => {
    const w = wideAt(z), low = arch(z), high = Math.max(low + 0.05, shoulder(z)), top = crown(z), side: [number, number, number][] = [];
    const flare = Math.max(0, 1 - Math.abs(Math.min(Math.abs(z - FRONT), Math.abs(z - REAR)) - ARCH * 0.5) / 0.4) * 0.035;
    for (let k = 0; k <= 10; k++) { const t = k / 10, y = low + (high - low) * t; side.push([w - 0.05 * (1 - smooth(0, 0.35, t)) * (low > 0.3 ? 0 : 1) + flare * (1 - t) - 0.05 * t * t, y, z]); }
    const over: [number, number, number][] = []; for (let k = 1; k <= 9; k++) { const t = k / 9, a = t * Math.PI * 0.5; over.push([(w - 0.05) * (t < 0.34 ? 1 - 0.1 * (1 - Math.cos((t / 0.34) * Math.PI * 0.5)) : 0.9 * (1 - (t - 0.34) / 0.66)), high + (top - high) * Math.sin(a), z]); }
    const left = [...side, ...over]; return [...left, ...left.slice(0, -1).reverse().map(([x, y, q]) => [-x, y, q] as [number, number, number])];
  });
  const ends = [[zs[0]!, TAIL], [zs.at(-1)!, NOSE]] as const, caps = ends.map(([, z], n) => { const row = rows[n ? rows.length - 1 : 0]!; return skin([row, row.map(([, y]) => [0, y * 0.5 + 0.3, z + (n ? 0.03 : -0.02)] as const)], !n); });
  return [skin(rows), ...caps];
}
/** The cabin: its foot on the shoulders and its roof, from the front to the back. */
const CABIN = { front: 0.82, back: -1.68, roofFront: 0.16, roofBack: -1.3, roof: 1.4 };
function cabin() {
  const ring = (t: number) => { // t 0 at the foot, 1 at the roof
    const f = CABIN.front + (CABIN.roofFront - CABIN.front) * t, b = CABIN.back + (CABIN.roofBack - CABIN.back) * t, w = 0.755 - 0.16 * t, y = 0.93 + (CABIN.roof - 0.045 - 0.93) * t, r = 0.1, pts: [number, number, number][] = [];
    for (let k = 0; k <= 10; k++) { const x = w * (1 - k / 5); pts.push([x, y, f + 0.07 * (1 - (x / w) ** 2)]); } for (let k = 0; k <= 12; k++) { const u = k / 12; pts.push([-(w + 0.03 * Math.sin(u * Math.PI)), y, f - r * 0.1 + (b - f + r * 0.2) * u]); }
    for (let k = 0; k <= 10; k++) { const x = -w * (1 - k / 5); pts.push([x, y, b - 0.05 * (1 - (x / w) ** 2)]); } for (let k = 0; k <= 12; k++) { const u = k / 12; pts.push([w + 0.03 * Math.sin(u * Math.PI), y, b + (f - b) * u]); } return pts;
  };
  const rings = [0, 0.25, 0.5, 0.75, 1].map(ring), glass = skin(rings), edge = ring(1), roof = skin([edge, ...[0.96, 0.86, 0.6, 0.25, 0].map((k, n) => edge.map(([x, , z]) => [x * k, [1.375, 1.395, 1.415, 1.425, 1.428][n]!, (z + 0.57) * k - 0.57] as const))]); return { glass, roof };
}

/** A number on a round white field. */
function plate(text: string, ink: string, ground: string, w = 256, h = 256, round = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!; x.fillStyle = ground; if (round) { x.beginPath(); x.arc(w / 2, h / 2, w / 2 - 4, 0, 7); x.fill(); } else x.fillRect(0, 0, w, h);
  x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${h * 0.68}px "Arial Narrow", "Segoe UI", sans-serif`; x.fillText(text, w / 2, h * 0.54, w * 0.86); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Snow that sticks to the tail, the sills and behind the wheels. */
const dusty = (base: Vec3, much: number) => {
  const p = positionLocal, grain = texture(clouds(), vec2(p.x.add(p.z), p.y.add(p.x.mul(0.3))).mul(0.8)).z.mul(0.55).add(texture(clouds(), vec2(p.z.sub(p.x), p.y.sub(p.z.mul(0.4))).mul(2.9)).z.mul(0.45)) as unknown as Float, low = smoothstep(0.6, 0.2, p.y), tail = smoothstep(-1.5, -1.95, p.z), lies = low.mul(0.42).add(tail.mul(0.26)).mul(much);
  const snow = smoothstep(0.78, 0.5, grain.add(0.42).sub(lies.mul(0.62))) as unknown as Float; return { colour: mix(base, vec3(0.8, 0.85, 0.9), snow.mul(0.85)) as unknown as Vec3, snow };
};
/** The colours of the team: a dark sill, an orange sweep that rises to the tail, two stripes over the bonnet and one over the roof. */
const livery = Fn(() => {
  const p = positionLocal, x = abs(p.x), { y, z } = p, over = (v: Float, edge: number | Float) => smoothstep(float(edge as number).sub(0.003), float(edge as number).add(0.003), v) as unknown as Float, rgb = (c: Color) => vec3(c.r, c.g, c.b), rise = float(0.56).sub(z.mul(0.13)) as unknown as Float;
  const all = rgb(WHITE).toVar(), tail = over(z.negate() as unknown as Float, 1.925), high = over(y, 1.3), bonnet = over(z, 0.7).mul(over(y, 0.64));
  const sweep = over(y, rise.sub(0.17) as unknown as Float).mul(over(y, rise).oneMinus()).mul(bonnet.oneMinus()), under = over(y, rise.sub(0.15) as unknown as Float).oneMinus().mul(over(z, 0.4).oneMinus());
  all.assign(mix(all, rgb(INK), max(under, over(y, 0.34).oneMinus()))); all.assign(mix(all, rgb(SIGNAL), sweep)); all.assign(mix(all, rgb(SIGNAL), bonnet.mul(over(x, 0.15)).mul(over(x, 0.29).oneMinus())));
  all.assign(mix(all, mix(rgb(INK), rgb(WHITE), over(y, 0.5)), tail)); return mix(all, mix(mix(rgb(WHITE), rgb(INK), over(z, 0)), rgb(SIGNAL), over(x, 0.13).oneMinus()), high);
});
/** How brightly the lamps shine: by day one sees the reflector in them. */
const GLOW = uniform(1);
/** What one sees through the dark glass: a red strip against the sun, and from behind the cage and two seats. */
const inside = Fn(() => {
  const { x, y, z } = positionLocal, off = abs(x).toVar(), near = (v: Float, wide: number) => smoothstep(wide + 0.004, wide - 0.004, abs(v)) as unknown as Float, all = vec3(0.004, 0.008, 0.011).add(vec3(0.012, 0.018, 0.022).mul(smoothstep(1.3, 0.95, y))).toVar(), behind = smoothstep(-1.2, -1.3, z).toVar();
  const seat = smoothstep(1.05, 0.9, length(vec2(off.sub(0.34).div(0.17), max(y.sub(1.06), 0).div(0.16)))), bars = max(near(off.mul(0.55).sub(y.sub(0.97)) as unknown as Float, 0.013), near(y.sub(1.3) as unknown as Float, 0.016));
  all.assign(mix(all, vec3(0.035, 0.04, 0.045), seat.mul(behind))); all.assign(mix(all, vec3(0.16, 0.18, 0.19), bars.mul(behind)));
  return mix(all, vec3(SIGNAL.r, SIGNAL.g, SIGNAL.b), smoothstep(1.262, 1.268, y).mul(smoothstep(0.2, 0.24, z)));
});
/** The glass of a lamp: a bright bulb, and rings of the reflector that get darker to the rim. */
function lens(to: Parts, r: number, x: number, y: number, z: number) { for (const [a, b, grey] of [[0, 0.3, 0xffffff], [0.3, 0.52, 0xb4bcc2], [0.52, 0.56, 0x7c868c], [0.56, 0.8, 0xa6afb5], [0.8, 0.84, 0x6c767c], [0.84, 1, 0x8d979d]] as const) to.add(new RingGeometry(r * a, r * b, 28), grey, x, y, z - a * 0.006); }
let looks: { paint: Material; plain: Material; glass: Material; tyre: Material; lamp: Material; tail: MeshStandardMaterial } | null = null;
function materials() {
  if (looks) return looks;
  const own = attribute<'vec3'>('color', 'vec3') as unknown as Vec3, paint = new MeshPhysicalNodeMaterial({ metalness: 0, clearcoat: 1, clearcoatRoughness: 0.07, side: DoubleSide }), a = dusty(livery() as unknown as Vec3, 1); paint.colorNode = a.colour; paint.roughnessNode = mix(0.42, 0.95, a.snow); paint.clearcoatNode = a.snow.oneMinus(); paint.name = 'Car paint';
  const plain = new MeshStandardNodeMaterial({ metalness: 0, side: DoubleSide }), b = dusty(own, 0.75); plain.colorNode = b.colour; plain.roughnessNode = mix(0.62, 0.95, b.snow); plain.name = 'Car parts';
  const glass = new MeshPhysicalNodeMaterial({ roughness: 0.04, metalness: 0, ior: 2, side: DoubleSide }); glass.name = 'Car glass'; glass.colorNode = inside();
  const tyre = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide });
  const shining = new MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0.2 }); shining.name = 'Car lamps'; shining.colorNode = own.mul(0.8); shining.emissiveNode = own.mul(own).mul(vec3(1, 0.87, 0.68)).mul(GLOW);
  return looks = { paint, plain, glass, tyre, lamp: shining, tail: new MeshStandardMaterial({ color: 0x8c0c08, emissive: 0xff1a0a, emissiveIntensity: 0.25, roughness: 0.25 }) };
}

function wheel(m: ReturnType<typeof materials>) {
  const g = new Group(), p = new Parts(), wide = 0.2;
  // Tyre, tread blocks and rim, around the axle that lies along x.
  const tyre = new TorusGeometry(R - 0.062, 0.062, 10, 40); tyre.scale(1, 1, wide / 0.124); p.add(tyre, 0x17191a, 0, 0, 0, 0, Math.PI / 2); p.add(new CylinderGeometry(R - 0.012, R - 0.012, wide * 0.86, 40, 1, true), 0x141617, 0, 0, 0, 0, 0, Math.PI / 2);
  for (let n = 0; n < 34; n++) { const a = (n / 34) * Math.PI * 2, x = (n % 2 ? 1 : -1) * 0.047; const box = new BoxGeometry(0.085, 0.014, 0.04); box.rotateY((n % 2 ? 1 : -1) * 0.35).translate(x, R - 0.004, 0).rotateX(a); p.add(box, 0x1a1c1d); const stud = new BoxGeometry(0.01, 0.008, 0.01); stud.translate(x * 1.5, R + 0.005, 0).rotateX(a); p.add(stud, 0xc8ced2); }
  p.add(new CylinderGeometry(0.212, 0.212, wide * 0.9, 28, 1, true), 0xd9dde0, 0, 0, 0, 0, 0, Math.PI / 2); p.add(new CylinderGeometry(0.16, 0.16, 0.02, 24), 0x3c4246, 0, 0, 0, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) { p.add(new CylinderGeometry(0.05, 0.05, 0.03, 16), 0xd2380f, s * 0.075, 0, 0, 0, 0, Math.PI / 2); for (let n = 0; n < 7; n++) { const spoke = new BoxGeometry(0.024, 0.185, 0.042); spoke.translate(s * 0.066, 0.12, 0).rotateX((n / 7) * Math.PI * 2); p.add(spoke, 0xe3e6e8); } }
  const turns = p.mesh(m.tyre); g.add(turns); return { root: g, turns };
}

/** How the car lies now, smoothed between two steps of the rules. */
export type Shown = Pick<Car, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll' | 'steer'> & { press: readonly number[] };
export class CarView {
  readonly root = new Group(); private readonly body = new Group(); private readonly wheels: ReturnType<typeof wheel>[] = []; private readonly angle = [0, 0, 0, 0]; readonly lamps: SpotLight[] = [];
  /** What presses on the snow now. */ readonly contacts: Contact[] = [0, 1, 2, 3].map(() => ({ kind: 'track', x: 0, y: 0, z: 0, half: 0.1, press: 0 }));
  private readonly tail: MeshStandardMaterial; private pale: MeshStandardNodeMaterial | null = null;
  /** How clearly a ghost is seen, 0 to 1. */ set clear(v: number) { if (this.pale) { this.pale.opacity = 0.42 * v; this.root.visible = v > 0.02; } }
  /** `ghost`: one pale colour that can be seen through, without lamps or shadows. */
  constructor(ghost = false) {
    const m = materials(), { root, body } = this; this.tail = m.tail; root.add(body); root.rotation.order = 'YXZ'; body.position.y = -SPEC.high;
    const add = (g: BufferGeometry, by: Material) => { const o = new Mesh(g, by); o.castShadow = o.receiveShadow = true; body.add(o); return o; };
    for (const g of shell()) add(g, m.paint); const { glass, roof } = cabin(); add(glass, m.glass); add(roof, m.paint);
    const p = new Parts(), v = (x: number, y: number, z: number) => new Vector3(x, y, z);
    // Pillars, over the glass.
    for (const s of [-1, 1]) { for (const [a, b, r] of [[v(0.745, 0.94, 0.83), v(0.588, 1.36, 0.17), 0.027], [v(0.785, 0.94, -0.28), v(0.622, 1.36, -0.45), 0.03], [v(0.77, 0.94, -1.25), v(0.61, 1.36, -1.05), 0.045], [v(0.745, 0.94, -1.68), v(0.59, 1.36, -1.3), 0.04]] as const) p.rod(a.clone().setX(a.x * s), b.clone().setX(b.x * s), r, 0xe2e6e8);
      // Mirrors, mud flaps, door edges and handles.
      const pod = new SphereGeometry(1, 20, 14); pod.scale(0.1, 0.062, 0.075); p.add(pod, 0x0d3348, s * 0.94, 1.02, 0.63, 0, s * 0.2); p.add(new CylinderGeometry(1, 1, 0.004, 24).scale(0.084, 1, 0.048), 0x9fb2c0, s * 0.928, 1.02, 0.556, -Math.PI / 2, s * 0.2); p.box(0.1, 0.03, 0.03, 0x15181a, s * 0.83, 0.98, 0.62); for (const z of [FRONT - 0.5, REAR - 0.5]) p.box(0.24, 0.36, 0.014, 0xb92d0c, s * 0.79, 0.3, z, 0.12);
      for (const z of [0.6, -0.36]) p.box(0.006, 0.46, 0.008, 0x23292c, s * 0.846, 0.66, z); p.box(0.02, 0.025, 0.13, 0x15181a, s * 0.853, 0.8, -0.2); p.box(0.07, 0.07, 1.62, 0x15181a, s * 0.84, 0.25, 0);
      // Wheel houses, so that nobody looks through the car.
      for (const z of [FRONT, REAR]) p.add(new CylinderGeometry(ARCH - 0.005, ARCH - 0.005, 0.5, 24, 1, true, 0, Math.PI), 0x0b0d0e, s * 0.6, R + 0.03, z, 0, 0, Math.PI / 2); }
    p.box(0.7, 0.5, 3.5, 0x0e1011, 0, 0.48, 0);
    // Nose: splitter, grille, intake and tow strap. Tail: diffuser, exhaust and wing.
    p.box(1.34, 0.025, 0.2, 0x15181a, 0, 0.215, 1.9); p.box(1.04, 0.17, 0.05, 0x23292c, 0, 0.35, 1.997); p.box(0.98, 0.125, 0.05, 0x0b0d0e, 0, 0.35, 2.003); for (const y of [0.315, 0.35, 0.385]) p.box(0.98, 0.008, 0.01, 0x3a4246, 0, y, 2.029); for (const x of [-0.25, 0, 0.25]) p.box(0.012, 0.125, 0.012, 0x3a4246, x, 0.35, 2.029); p.box(0.82, 0.07, 0.05, 0x0b0d0e, 0, 0.5, 2.0); for (const y of [0.488, 0.512]) p.box(0.8, 0.006, 0.01, 0x565f64, 0, y, 2.026); p.box(0.05, 0.13, 0.02, 0xd2380f, -0.56, 0.3, 2.03); p.box(1.3, 0.16, 0.12, 0x15181a, 0, 0.28, -1.93); p.add(new CylinderGeometry(0.045, 0.045, 0.16, 16, 1, true), 0x8a9094, 0.42, 0.28, -2.0, Math.PI / 2);
    for (const s of [-1, 1]) { p.box(0.025, 0.3, 0.3, 0x0d3348, s * 0.66, 1.33, -1.72); p.box(0.03, 0.22, 0.06, 0x15181a, s * 0.4, 1.24, -1.66, -0.25); } p.box(1.34, 0.025, 0.28, 0xd2380f, 0, 1.43, -1.74, 0.16); p.box(1.34, 0.02, 0.16, 0x0d3348, 0, 1.31, -1.78, 0.1);
    p.box(0.36, 0.07, 0.34, 0x0d3348, 0, 1.45, -0.06, 0.1); p.box(0.3, 0.045, 0.02, 0x0b0d0e, 0, 1.465, 0.115);
    for (const s of [-1, 1]) for (const z of [1.12, 0.94]) p.box(0.24, 0.012, 0.035, 0x15181a, s * 0.43, line([[0.75, 0.955], [1.4, 0.855]], z) + 0.008, z, 0.15);
    // The bar with four lamps.
    p.box(1.06, 0.05, 0.05, 0x15181a, 0, 0.83, 1.72); const face = new Parts(); for (const x of [-0.42, -0.14, 0.14, 0.42]) { const back = new SphereGeometry(0.112, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2); p.add(back, 0x15181a, x, 0.87, 1.81, -Math.PI / 2); p.add(new CylinderGeometry(0.115, 0.112, 0.035, 28, 1, true), 0x15181a, x, 0.87, 1.8275, Math.PI / 2); p.add(new TorusGeometry(0.109, 0.008, 8, 32), 0xaab4ba, x, 0.87, 1.845); lens(face, 0.104, x, 0.87, 1.838); }
    for (const s of [-1, 1]) { const eye = new SphereGeometry(1, 20, 12); eye.scale(0.13, 0.055, 0.04); face.add(eye, 0xffffff, s * 0.47, 0.515, 1.965, -0.25, s * 0.12); } body.add(Object.assign(face.mesh(m.lamp), { castShadow: false }));
    const red = new Parts(); for (const s of [-1, 1]) { p.box(0.25, 0.125, 0.03, 0x15181a, s * 0.57, 0.74, -1.932, 0, s * 0.1); for (const [x, w] of [[0.637, 0.07], [0.557, 0.07]] as const) red.box(w, 0.092, 0.03, 0xffffff, s * x, 0.74, -1.945 - (x - 0.57) * 0.1, 0, s * 0.1); p.box(0.04, 0.092, 0.03, 0xd8dcde, s * 0.49, 0.74, -1.94, 0, s * 0.1); }
    // Seams of the tailgate and a bumper.
    p.box(1.06, 0.008, 0.01, 0x23292c, 0, 0.84, -1.945); p.box(1.3, 0.05, 0.05, 0x15181a, 0, 0.6, -1.94); body.add(red.mesh(m.tail), p.mesh(m.plain));
    // Numbers on the doors and the bonnet, and the names of nobody in particular.
    const sign = (t: CanvasTexture, w: number, h: number, x: number, y: number, z: number, ry: number, rx = 0) => { const o = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: t, roughness: 0.5, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); o.rotation.order = 'YXZ'; o.rotation.set(rx, ry, 0); o.position.set(x, y, z); o.receiveShadow = true; body.add(o); };
    const seven = plate('7', '#0d3348', '#f5f7f8'); for (const s of [-1, 1]) sign(seven, 0.4, 0.4, s * 0.866, 0.69, 0.12, s * Math.PI / 2); sign(plate('BEAR 7', '#0d3348', '#f5f7f8', 512, 128, false), 0.5, 0.11, 0, 0.44, -1.965, Math.PI);
    for (let n = 0; n < 4; n++) { const w = wheel(m); root.add(w.root); this.wheels.push(w); }
    if (ghost) { const pale = this.pale = new MeshStandardNodeMaterial({ color: 0x9fd4ee, emissive: 0x2c5f7c, roughness: 0.4, transparent: true, opacity: 0.4 }); pale.name = 'Ghost'; root.traverse((o) => { if (o instanceof Mesh) { o.material = pale; o.castShadow = o.receiveShadow = false; o.renderOrder = 8; } }); }
    else for (const s of [-1, 1]) { const l = new SpotLight(0xfff0d6, 0, 150, 0.42, 0.7, 1.4); l.position.set(s * 0.4, 0.9 - SPEC.high, 1.9); l.target.position.set(s * 1.2, -1.2, 26); root.add(l, l.target); this.lamps.push(l); }
  }
  /** `lights`: how much the lamps are needed, 0 to 1. */
  update(at: Shown, car: Car, seconds: number, brakes: boolean, lights: number) {
    const { root } = this; root.position.set(at.x, at.y, at.z); root.rotation.set(-at.pitch, at.yaw, at.roll);
    if (!this.pale) this.tail.emissiveIntensity = brakes ? 3.5 : 0.25 + lights * 0.6; if (!this.pale) GLOW.value = 0.5 + lights * 3; for (const l of this.lamps) l.intensity = lights * 230;
    this.wheels.forEach((w, n) => {
      const left = n % 2 === 0, fore = n < 2, c = car.wheels[n]!; this.angle[n] = (this.angle[n]! + c.spin * seconds) % (Math.PI * 2);
      w.root.position.set((left ? 1 : -1) * SPEC.side, -SPEC.high + R + at.press[n]!, fore ? SPEC.front : -SPEC.rear); w.root.rotation.y = fore ? -at.steer : 0; w.turns.rotation.x = this.angle[n]!;
      const p = wheelAt(SPEC, { ...car, x: at.x, y: at.y, z: at.z, yaw: at.yaw }, n), k = this.contacts[n]!; k.x = p.x; k.z = p.z; k.y = at.y - SPEC.high; k.press = Math.min(1, c.load / 4200);
    });
  }
}
