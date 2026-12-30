import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3, type Texture,
} from 'three';
import { COLORS } from '../net/protocol.ts';
import type { Pose } from '../net/pilot.ts';
import type { Boat } from '../sim/race.ts';
import { Driver } from './driver.ts';
import type { Models } from './models.ts';

type P = [number, number, number];
const STERN = -2.35, BOW = 2.65, FLOOR = 0.12, PIT = [-1.75, 0.95] as const;
/** The shape of the hull at a distance from the stern: half width, height of the edge, keel and chine. */
function section(z: number) {
  const t = (z - STERN) / (BOW - STERN), nose = Math.max(0, (t - 0.45) / 0.55);
  const width = 1.02 * (0.9 + 0.1 * Math.min(1, t * 3)) * Math.sqrt(Math.max(0, 1 - nose ** 2.3));
  const edge = 0.52 + 0.1 * t + 0.2 * nose ** 2, keel = -0.42 + (edge + 0.36) * nose ** 3.2;
  return { width, edge, keel, chine: keel + (edge - keel) * (0.3 + 0.15 * nose) };
}
/** Sheets between two lines along the hull, on both sides. Lines do not share corners, so the edges stay sharp. */
function sheets(list: { from: number; to: number; a: (z: number) => P; b: (z: number) => P }[]) {
  const at: number[] = [], index: number[] = [], N = 28;
  for (const { from, to, a, b } of list) for (const side of [1, -1]) {
    const first = at.length / 3;
    for (let n = 0; n <= N; n++) { const z = from + ((to - from) * n) / N; for (const p of [a(z), b(z)]) at.push(p[0] * side, p[1], p[2]); }
    for (let n = 0; n < N; n++) { const k = first + n * 2; index.push(...(side > 0 ? [k, k + 1, k + 2, k + 1, k + 3, k + 2] : [k, k + 2, k + 1, k + 1, k + 2, k + 3])); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}
const inner = (z: number) => Math.max(0, section(z).width - 0.2);
const K = (z: number): P => [0, section(z).keel, z], C = (z: number): P => [section(z).width * 0.84, section(z).chine, z], G = (z: number): P => [section(z).width, section(z).edge, z];
const S = (z: number): P => { const s = section(z); return [s.width * 0.93, s.chine + (s.edge - s.chine) * 0.56, z]; };
const I = (z: number): P => [inner(z), section(z).edge + 0.03, z], F = (z: number): P => [inner(z), FLOOR, z];
const TOP = (z: number): P => [0, section(z).edge + 0.16 * Math.min(1, section(z).width), z];
const flat = (z: number, y: number) => (_: number): P => [0, y, z];

const LOWER = sheets([{ from: STERN, to: BOW, a: K, b: C }, { from: STERN, to: BOW, a: C, b: S }]);
const BAND = sheets([{ from: STERN, to: BOW, a: S, b: G }]);
const DECK = sheets([{ from: STERN, to: BOW, a: G, b: I }, { from: PIT[1], to: BOW, a: I, b: TOP }, { from: STERN, to: PIT[0], a: I, b: TOP }]);
const PITS = sheets([{ from: PIT[0], to: PIT[1], a: I, b: F }, { from: PIT[0], to: PIT[1], a: F, b: (z) => [0, FLOOR, z] }]);
/** Closes the stern and the ends of the pit. */
const ENDS = (() => {
  const at: number[] = [], quad = (...p: P[]) => at.push(...p[0]!, ...p[1]!, ...p[2]!, ...p[0]!, ...p[2]!, ...p[3]!);
  for (const m of [1, -1]) {
    const x = (p: P): P => [p[0] * m, p[1], p[2]];
    quad(K(STERN), x(C(STERN)), x(G(STERN)), TOP(STERN));
    for (const z of PIT) quad(flat(z, FLOOR)(0), x(F(z)), x(I(z)), TOP(z));
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.computeVertexNormals(); return g;
})();
const GLASS = (() => {
  const at: number[] = [], index: number[] = [], N = 16;
  for (let n = 0; n <= N; n++) { const a = (n / N - 0.5) * 2.3, x = Math.sin(a) * 0.82, z = 0.62 + Math.cos(a) * 0.55; at.push(x, 0.62, z, x * 0.86, 1.14, z - 0.32); if (n < N) index.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
})();
const WHITE = new MeshStandardMaterial({ color: 0xe9eef0, roughness: 0.32, side: DoubleSide }), DARK = new MeshStandardMaterial({ color: 0x1d2428, roughness: 0.55, side: DoubleSide });
const GREY = new MeshStandardMaterial({ color: 0x59656c, roughness: 0.8, side: DoubleSide }), CLEAR = new MeshStandardMaterial({ color: 0x9fd4e6, roughness: 0.05, transparent: true, opacity: 0.35, side: DoubleSide, depthWrite: false });

/** The engine's cover: a box with its corners rounded off. */
function cowl() {
  const g = new BoxGeometry(0.42, 0.42, 0.56, 6, 6, 6), p = g.attributes.position!, v = new Vector3();
  for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n); const c = v.clone().clamp(new Vector3(-0.09, -0.21, -0.14), new Vector3(0.09, 0.07, 0.14)); v.sub(c); if (v.lengthSq() > 0) v.setLength(Math.min(v.length(), 0.13)); v.add(c); p.setXYZ(n, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}

function label(name: string, color: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const x = c.getContext('2d')!; x.font = '700 50px "Segoe UI", system-ui, sans-serif';
  const w = Math.min(470, x.measureText(name).width + 74), l = 256 - w / 2;
  x.fillStyle = 'rgba(5,26,38,.78)'; x.beginPath(); x.roundRect(l, 8, w, 80, 16); x.fill();
  x.fillStyle = color; x.beginPath(); x.roundRect(l + 16, 28, 14, 40, 5); x.fill();
  x.fillStyle = '#f2fafd'; x.textBaseline = 'middle'; x.fillText(name, l + 44, 50, w - 60);
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.renderOrder = 5;
  return s;
}

const TRAIL = 56;
/** Foam that a boat leaves behind. */
class Wake {
  readonly mesh: Mesh;
  private readonly at = new Float32Array(TRAIL * 6);
  private readonly tint = new Float32Array(TRAIL * 8).fill(1);
  private readonly uv = new Float32Array(TRAIL * 4);
  private readonly points: { x: number; z: number; nx: number; nz: number; age: number; power: number; way: number }[] = [];
  private way = 0;
  private wait = 0;
  constructor(foam: Texture) {
    const g = new BufferGeometry(), index: number[] = [];
    for (let n = 0; n < TRAIL - 1; n++) { const k = n * 2; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    for (const [name, data, size] of [['position', this.at, 3], ['color', this.tint, 4], ['uv', this.uv, 2]] as const) { const a = new BufferAttribute(data, size); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); }
    g.setIndex(index);
    this.mesh = new Mesh(g, new MeshBasicMaterial({ map: foam, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  clear() { this.points.length = 0; }
  update(p: Pose, speed: number, seconds: number) {
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), fresh = { x: p.x + fx * STERN * 0.8, z: p.z + fz * STERN * 0.8, nx: -fz, nz: fx, age: 0, power: MathUtils.clamp(speed / 16, 0, 1), way: this.way };
    if (this.points[0] && Math.hypot(this.points[0].x - fresh.x, this.points[0].z - fresh.z) > 9) this.clear();
    for (const o of this.points) o.age += seconds;
    this.way += speed * seconds; fresh.way = this.way; this.wait -= seconds;
    if (this.wait <= 0 || !this.points.length) { this.wait = 0.05; this.points.unshift(fresh); if (this.points.length > TRAIL) this.points.pop(); } else this.points[0] = fresh;
    for (let n = 0; n < TRAIL; n++) {
      const o = this.points[Math.min(n, this.points.length - 1)]!, half = 0.55 + o.age * 1.25, life = MathUtils.clamp(1 - o.age / 2.7, 0, 1);
      this.at.set([o.x + o.nx * half, 0.05, o.z + o.nz * half, o.x - o.nx * half, 0.05, o.z - o.nz * half], n * 6);
      this.tint[n * 8 + 3] = this.tint[n * 8 + 7] = n >= this.points.length ? 0 : life * o.power * 0.95;
      this.uv.set([0, o.way * 0.11, 1, o.way * 0.11], n * 4);
    }
    for (const a of Object.values(this.mesh.geometry.attributes)) a.needsUpdate = true;
  }
}

/** A race boat with its bear, name and wake. */
export class BoatView {
  readonly root = new Group();
  readonly wake: Wake;
  private readonly body = new Group();
  private readonly driver: Driver;
  private readonly wheel: Mesh;
  private readonly engine = new Group();
  private readonly tag: Sprite | null;
  private roll = 0; private pitch = 0; private helm = 0; private speed = 0; private readonly phase = Math.random() * 9;

  constructor(models: Models, foam: Texture, name: string, color: number, own: boolean) {
    const paint = new MeshStandardMaterial({ color: new Color(COLORS[color] ?? COLORS[0]).multiplyScalar(0.62), roughness: 0.28, side: DoubleSide }), body = this.body;
    const add = (g: BufferGeometry, m: MeshStandardMaterial, x = 0, y = 0, z = 0, to: Group = body) => { const mesh = new Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = m !== CLEAR; to.add(mesh); return mesh; };
    add(LOWER, WHITE); add(BAND, paint); add(DECK, paint); add(PITS, GREY); add(ENDS, WHITE); add(GLASS, CLEAR).renderOrder = 2;
    // Racing stripes over the bow.
    for (const side of [-0.2, 0.2]) { const g = new BoxGeometry(0.16, 0.012, 1.25, 1, 1, 12), p = g.attributes.position!; for (let n = 0; n < p.count; n++) { const z = p.getZ(n) + 1.62, s = section(z), x = p.getX(n) + side; p.setY(n, p.getY(n) + I(z)[1] + (TOP(z)[1] - I(z)[1]) * (1 - Math.min(1, Math.abs(x) / Math.max(0.05, inner(z)))) + 0.008); p.setXYZ(n, x * Math.min(1, s.width / 0.75), p.getY(n), z); } g.computeVertexNormals(); add(g, color === 5 ? DARK : WHITE); }
    add(new BoxGeometry(0.95, 0.8, 0.34), DARK, 0, 0.5, 0.66);
    this.wheel = add(new TorusGeometry(0.23, 0.035, 8, 24), DARK, 0, 1.08, 0.36); this.wheel.rotation.x = -0.5; add(new BoxGeometry(0.42, 0.03, 0.03), DARK, 0, 0, 0, this.wheel as unknown as Group);
    this.engine.position.set(0, 0.45, STERN - 0.12); body.add(this.engine);
    add(cowl(), paint, 0, 0.4, -0.08, this.engine); add(new BoxGeometry(0.48, 0.09, 0.54), DARK, 0, 0.22, -0.08, this.engine); add(new CylinderGeometry(0.09, 0.12, 0.95, 10), DARK, 0, -0.3, -0.08, this.engine);
    this.driver = new Driver(models.bear, own); this.driver.root.position.set(0, FLOOR, 0); body.add(this.driver.root);
    this.tag = own ? null : label(name, `#${new Color(COLORS[color]).getHexString()}`);
    if (this.tag) this.root.add(this.tag);
    this.root.add(body); this.wake = new Wake(foam);
  }

  update(pose: Pose, boat: Boat, time: number, seconds: number, eye: Vector3) {
    const { damp, clamp } = MathUtils, fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw), ahead = boat.vx * fx + boat.vz * fz, gain = (ahead - this.speed) / Math.max(seconds, 1e-3), t = time + this.phase;
    this.speed = ahead; this.helm = damp(this.helm, boat.helm, 14, seconds);
    const fast = clamp(Math.abs(ahead) / 28, 0, 1);
    this.pitch = damp(this.pitch, -0.03 - 0.09 * fast * (1 - fast * 0.45) - clamp(gain, -12, 12) * 0.006, 4, seconds);
    this.roll = damp(this.roll, clamp(-boat.spin * 0.3 * fast, -0.34, 0.34), 7, seconds);
    const chop = 0.012 + 0.022 * fast;
    this.root.position.set(pose.x, 0.1 + fast * 0.12 + Math.sin(t * 1.7) * 0.035 + Math.sin(t * 9.1) * chop, pose.z);
    this.root.rotation.y = pose.yaw;
    // Leaning into the bend: turning left (spin above zero) lowers the left side.
    this.body.rotation.set(this.pitch + Math.sin(t * 7.3) * chop, 0, this.roll + Math.sin(t * 1.3) * 0.02);
    this.wheel.rotation.z = this.helm * 1.3; this.engine.rotation.y = this.helm * 0.35;
    this.driver.look(this.helm); this.driver.root.rotation.z = -this.roll * 0.35;
    this.wake.update(pose, Math.abs(ahead), seconds);
    if (this.tag) { const far = eye.distanceTo(this.root.position), s = Math.min(far * 0.026, 2.4); this.tag.scale.set(s * 5.33 * 1.5, s * 1.5, 1); this.tag.position.y = 2.55 + s; this.tag.visible = far > 9 && far < 170; }
  }
  dispose() { this.root.removeFromParent(); this.wake.mesh.removeFromParent(); this.wake.mesh.geometry.dispose(); this.tag?.material.map?.dispose(); this.tag?.material.dispose(); }
}
