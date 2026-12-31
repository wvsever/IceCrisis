import { BufferAttribute, BufferGeometry, type EventDispatcher, Group, IcosahedronGeometry, Mesh, type Object3D, type Texture } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cameraViewMatrix, Fn, max, mix, normalViewGeometry, normalWorldGeometry, positionGeometry, positionLocal, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { slopeOf } from '../../ice-race/src/view/noise.ts';
import { centre, RATE, TOP, type Field, type Floe, type Rock } from '../sim/floes.ts';
import { rimMaterial } from './water.ts';
import { swellAt } from './swell.ts';

type Vec2 = Node<'vec2'>;
/** Snow on top and blue ice on the sides. The cracks open as `userData.warn` of a mesh goes from 0 to 1. */
export function iceMaterial(noise: Texture): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), slopes = slopeOf(noise), read = (p: Vec2) => texture(noise, p), lean = (p: Vec2) => texture(slopes, p).rg.mul(2).sub(1.004);
  const warn = uniform(0).onObjectUpdate(({ object }) => (object?.userData.warn as number | undefined) ?? 0) as unknown as Node<'float'>;
  const flat = smoothstep(0.55, 0.9, normalWorldGeometry.y), at = positionGeometry.xz as unknown as Vec2;
  /** Cracks: thin all over at first, then wide, with a coarser net that joins them. */
  const crack = Fn(() => {
    const net = read(at.mul(0.052).add(vec2(0.31, 0.77))).g, fine = read(at.mul(0.115)).g, wide = warn.mul(0.42);
    return max(smoothstep(mix(0.72, 0.42, warn), mix(0.95, 0.62, warn), net), smoothstep(mix(0.9, 0.62, warn), 0.98, fine).mul(0.7)).mul(smoothstep(0, 0.06, warn)).mul(wide.add(0.58));
  });
  m.colorNode = Fn(() => {
    const p = at, broad = read(p.mul(0.035)).r, near = read(p.mul(0.21)).r, grain = read(p.mul(1.7)).b;
    const snow = mix(vec3(0.62, 0.74, 0.83), vec3(0.93, 0.95, 0.97), smoothstep(0.3, 0.62, broad.mul(0.6).add(near.mul(0.4)))).mul(grain.mul(0.07).add(0.95));
    const layers = read(vec2(positionGeometry.y.mul(0.9), p.x.add(p.y).mul(0.05))).r, ice = mix(vec3(0.13, 0.42, 0.55), vec3(0.55, 0.78, 0.86), smoothstep(-0.15, 0.55, positionGeometry.y.add(layers.sub(0.5).mul(0.7))));
    const c = mix(ice, snow, flat).toVar();
    c.assign(mix(c, vec3(0.012, 0.07, 0.11), crack().mul(flat)));
    return vec4(c, 1);
  })();
  m.roughnessNode = mix(0.28, mix(0.86, 0.3, crack()), flat);
  m.normalNode = Fn(() => {
    const p = at, g = lean(p.mul(0.09)).mul(0.22).add(lean(p.mul(0.37)).mul(0.13)).mul(flat), n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(g.x, 0, g.y, 0)).xyz.toVar();
    return n.sub(v.sub(n.mul(v.dot(n)))).normalize();
  })();
  m.positionNode = positionLocal; return m;
}

const hash = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
/** The outline that is drawn: the outline of the rules with a slightly worn edge. It never shows ice where a bear would fall through. */
function outline(f: Floe): [number, number][] {
  const s = f.shape, out: [number, number][] = [];
  for (let n = 0; n < s.length; n += 2) {
    const m = (n + 2) % s.length, ax = s[n]!, az = s[n + 1]!, ex = s[m]! - ax, ez = s[m + 1]! - az, l = Math.hypot(ex, ez), steps = Math.max(2, Math.min(40, Math.round(l / 0.9)));
    for (let k = 0; k < steps; k++) {
      const end = Math.min(0.06, 0.35 / l), t = k === 0 ? end : k / steps, worn = k === 0 ? 0.05 : hash(f.id * 31 + n * 7 + k) * 0.13;
      out.push([ax + ex * t - (ez / l) * worn, az + ez * t + (ex / l) * worn]);
      if (k === steps - 1) out.push([ax + ex * (1 - end) - (ez / l) * 0.05, az + ez * (1 - end) + (ex / l) * 0.05]);
    }
  }
  return out;
}
function floeGeometry(f: Floe): BufferGeometry {
  const edge = outline(f), n = edge.length, pos: number[] = [], index: number[] = [], big = f.r > 40;
  // The top, in rings towards the middle: a soft lip and shallow drifts.
  const rings = big ? [0, 0.004, 0.02, 0.06, 0.12, 0.2, 0.3, 0.45, 0.65] : [0, 0.05, 0.16, 0.36, 0.62];
  rings.forEach((k, r) => { for (const [x, z] of edge) { const px = x * (1 - k), pz = z * (1 - k), drift = r < 2 ? 0 : (Math.sin(px * 0.9 + f.id) * Math.cos(pz * 0.8 - f.id * 2) * 0.05 + 0.03); pos.push(px, TOP - (r === 0 ? 0.07 : 0) + drift, pz); } });
  const middle = pos.length / 3; pos.push(0, TOP + 0.04, 0);
  for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + ((k + 1) % n); index.push(a, a + n, b, b, a + n, b + n); }
  for (let k = 0; k < n; k++) index.push((rings.length - 1) * n + k, middle, (rings.length - 1) * n + ((k + 1) % n));
  // The side has corners of its own, so the edge stays sharp: a notch at the water line and a foot below it.
  const base = pos.length / 3, sides: readonly [number, number][] = [[TOP - 0.07, 0], [0.2, 0.03], [0.02, -0.12], [-0.35, 0.12], [-1, 0.1]];
  for (const [y, out] of sides) edge.forEach(([x, z], k) => { const l = Math.hypot(x, z) || 1, o = out + (y < TOP - 0.1 ? (hash(k + f.id * 13 + y * 7) - 0.5) * 0.1 : 0); pos.push(x + (x / l) * o, y, z + (z / l) * o); });
  for (let r = 0; r < sides.length - 1; r++) for (let k = 0; k < n; k++) { const a = base + r * n + k, b = base + r * n + ((k + 1) % n); index.push(a, b, a + n, b, b + n, a + n); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
function rimGeometry(f: Floe): BufferGeometry {
  const edge = outline(f), n = edge.length, pos: number[] = [], rim: number[] = [], index: number[] = [];
  for (const [out, v] of [[-0.25, 1], [0.5, 0.62], [1.35, 0]] as const) edge.forEach(([x, z], k) => { const [px, pz] = edge[(k + n - 1) % n]!, [qx, qz] = edge[(k + 1) % n]!, l = Math.hypot(qx - px, qz - pz) || 1; pos.push(x + ((qz - pz) / l) * out, 0.03, z - ((qx - px) / l) * out); rim.push(v); });
  for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + ((k + 1) % n); index.push(a, b, a + n, b, b + n, a + n); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('rim', new BufferAttribute(new Float32Array(rim), 1)); g.setIndex(index); return g;
}
/** A hummock of pressed ice, as high as it is wide. */
export function rockGeometry(k: Rock, seed: number): BufferGeometry {
  const ball = new IcosahedronGeometry(1, 5); ball.deleteAttribute('normal'); ball.deleteAttribute('uv'); const g = mergeVertices(ball, 1e-3), p = g.attributes.position!;
  for (let n = 0; n < p.count; n++) { const x = p.getX(n), y = p.getY(n), z = p.getZ(n), d = 0.86 + 0.16 * Math.sin(x * 4.1 + seed) * Math.cos(z * 3.7 - seed) + 0.1 * Math.sin(y * 7 + x * 5 + seed * 2); p.setXYZ(n, x * k.r * d * 1.05, Math.max(-0.2, y * k.r * d * 1.5), z * k.r * d); }
  g.computeVertexNormals(); return g;
}

/** Lets go of what the renderer keeps for something that is drawn no more. Its material lives on, so the renderer cannot know by itself. */
export function release(o: Object3D) { o.traverse((m) => { if (m instanceof Mesh) (m as unknown as EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }); }); }
interface Piece { ice: Mesh; rim: Mesh; floe: Floe }
/** Draws exactly the ice that the server knows. What has gone sinks, for the eye only. */
export class IceView {
  readonly root = new Group();
  private readonly pieces = new Map<number, Piece>(); private sinking: { piece: Piece; age: number; lean: number }[] = []; private rev = -1; private readonly rocks: Mesh[] = [];
  readonly material: MeshStandardNodeMaterial; private readonly rimLook: ReturnType<typeof rimMaterial>;
  /** Told when ice breaks or starts to crack: where and how big. */ onBreak: (x: number, z: number, r: number) => void = () => {}; onCrack: (x: number, z: number, r: number) => void = () => {};
  constructor(noise: Texture) { this.material = iceMaterial(noise); this.rimLook = rimMaterial(noise); }

  /** How much the ice under something rises with the sea. */
  bob(field: Field, f: Floe, tick: number, seconds: number) { if (f.firm) return 0; const c = centre(field, f, tick); return swellAt(c.x, c.z, seconds) * 0.7; }
  clear() { for (const p of this.pieces.values()) this.drop(p); for (const s of this.sinking) this.drop(s.piece); this.pieces.clear(); this.sinking = []; for (const r of this.rocks.splice(0)) { this.root.remove(r); release(r); r.geometry.dispose(); } this.rev = -1; }
  private drop(p: Piece) { this.root.remove(p.ice, p.rim); release(p.ice); release(p.rim); p.ice.geometry.dispose(); p.rim.geometry.dispose(); }

  /** `seconds` is the time of the sea, `passed` since the last picture. `calm` leaves out the trembling. */
  update(field: Field, tick: number, seconds: number, passed: number, calm: boolean) {
    if (field.rev !== this.rev) {
      const first = this.rev < 0; this.rev = field.rev; const now = new Set(field.floes.map((f) => f.id));
      if (!this.rocks.length) (field.rocks ?? []).forEach((k, n) => { const r = new Mesh(rockGeometry(k, n * 1.7), this.material); r.position.set(k.x, TOP - 0.1, k.z); r.castShadow = r.receiveShadow = true; this.rocks.push(r); this.root.add(r); });
      for (const [id, p] of this.pieces) if (!now.has(id)) {
        const c = p.ice.position, halves = field.floes.some((f) => !this.pieces.has(f.id) && Math.hypot(f.x - p.floe.x, f.z - p.floe.z) < p.floe.r);
        this.onBreak(c.x, c.z, p.floe.r * p.floe.scale); this.pieces.delete(id);
        if (halves) this.drop(p); else { this.root.remove(p.rim); release(p.rim); this.sinking.push({ piece: p, age: 0, lean: hash(id) * 6.28 }); }
      }
      for (const f of field.floes) if (!this.pieces.has(f.id)) {
        const ice = new Mesh(floeGeometry(f), this.material), rim = new Mesh(rimGeometry(f), this.rimLook); ice.castShadow = ice.receiveShadow = true; rim.renderOrder = 1; this.root.add(ice, rim);
        this.pieces.set(f.id, { ice, rim, floe: first ? f : { ...f, crack: 0 } });
      }
    }
    for (const f of field.floes) {
      const p = this.pieces.get(f.id); if (!p) continue;
      const c = centre(field, f, tick), warn = f.crack ? Math.max(0.12, Math.min(1, (tick - f.crack) / (f.due - f.crack))) : 0;
      if (f.crack && !p.floe.crack) this.onCrack(c.x, c.z, f.r * f.scale); p.floe = f;
      const shake = warn && !calm ? warn * warn * 0.03 : 0; p.ice.userData.warn = warn;
      p.ice.position.set(c.x + Math.sin(tick * 1.9 + f.id) * shake, this.bob(field, f, tick, seconds) - warn * 0.07 + Math.sin(tick * 1.3) * shake, c.z); p.ice.scale.set(f.scale, 1, f.scale);
      p.rim.position.set(c.x, 0, c.z); p.rim.scale.set(f.scale, 1, f.scale);
    }
    this.sinking = this.sinking.filter((s) => {
      s.age += passed; const { ice } = s.piece, k = s.age; // Quickly under water at first, so nobody takes it for ice that still holds.
      ice.position.y -= passed * (1.1 + k * 0.5); ice.rotation.x = Math.sin(s.lean) * Math.min(0.5, k * k * 0.12); ice.rotation.z = Math.cos(s.lean) * Math.min(0.5, k * k * 0.12);
      if (k < 3) return true; this.drop(s.piece); return false;
    });
  }
}
export const secondsLeft = (f: Floe, tick: number) => (f.crack ? Math.max(0, (f.due - tick) / RATE) : Infinity);
