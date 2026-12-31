import { BufferAttribute, BufferGeometry, type EventDispatcher, Group, IcosahedronGeometry, Mesh, type Object3D, type Texture } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { attribute, cameraViewMatrix, float, Fn, max, mix, normalViewGeometry, normalWorldGeometry, positionGeometry, positionLocal, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { clouds } from '../../ice-race/src/view/frozen.ts';
import { centre, RATE, TOP, type Field, type Floe, type Rock } from '../sim/floes.ts';
import { rimMaterial, weather } from './water.ts';
import { seaTime, swellAt } from './swell.ts';

type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type F = Node<'float'>;
/** Which way the wind blows over the ice, as in the falling snow. */
const WX = 0.93, WZ = 0.37;
/**
 * Snow shaped by the wind on top, layered blue ice on the sides, bare wet ice along the edge. The cracks open as `userData.warn` of a mesh goes from 0 to 1:
 * thin dark lines all over at first, then gaps with blue walls. Needs the attribute `inner`, the metres to the edge.
 */
export function iceMaterial(noise: Texture): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), map = clouds(), read = (p: Node) => texture(map, p as Vec2), lean = (p: Node) => read(p).rg.mul(2).sub(1.004);
  const warn = uniform(0).onObjectUpdate(({ object }) => (object?.userData.warn as number | undefined) ?? 0) as unknown as F, storm = weather as unknown as F;
  const flat = smoothstep(0.55, 0.9, normalWorldGeometry.y), at = positionGeometry.xz as unknown as Vec2, along = at.x.mul(WX).add(at.y.mul(WZ)), across = at.y.mul(WX).sub(at.x.mul(WZ)), inner = attribute('inner', 'float') as unknown as F;
  /** x: the gap itself, y: its blue walls. */
  const crack = Fn(() => {
    const soft = (x: Node, n: number) => read(x).level(float(n)), p = at.add(soft(at.mul(0.25), 2).rg.sub(0.5).mul(0.5)), net = texture(noise, p.mul(0.052).add(vec2(0.31, 0.77))).g.add(soft(at.mul(0.06), 3).b.sub(0.5).mul(0.5)), fine = texture(noise, p.mul(0.115)).g;
    const from = mix(0.88, 0.5, warn), thin = mix(0.97, 0.7, warn), on = smoothstep(0, 0.06, warn);
    return vec2(max(smoothstep(from, from.add(0.16), net), smoothstep(thin, thin.add(0.2), fine).mul(smoothstep(0.3, 0.6, warn))), smoothstep(from.sub(0.4), from, net)).mul(on);
  });
  const wind = read(vec2(along.mul(0.07), across.mul(0.23).add(read(at.mul(0.05)).b.mul(0.5)))), bare = smoothstep(0.55, 0.12, inner.add(read(at.mul(0.4)).b.sub(0.5).mul(1.1)));
  m.colorNode = Fn(() => {
    const y = positionGeometry.y, fine = read(at.mul(1.3)).b, snow = mix(vec3(0.6, 0.7, 0.81), vec3(0.9, 0.92, 0.94), smoothstep(0.32, 0.6, wind.b.mul(0.55).add(read(at.mul(0.05)).b.mul(0.45)))).mul(fine.sub(0.5).mul(0.14).add(1));
    // Years of snow in uneven layers: white with air, blue without.
    const folds = read(vec2(at.x.add(at.y).mul(0.06), y.mul(0.1))).b, layer = read(vec2(y.mul(0.55).add(folds.mul(0.8)), at.x.sub(at.y).mul(0.02))).b, ice = mix(vec3(0.1, 0.34, 0.46), vec3(0.58, 0.78, 0.85), smoothstep(0.34, 0.62, layer).mul(0.6).add(smoothstep(-0.3, 0.45, y).mul(0.4))).mul(smoothstep(-0.1, 0.16, y).mul(0.35).add(0.65));
    const c = mix(ice, mix(snow, vec3(0.42, 0.64, 0.73).mul(fine.mul(0.5).add(0.72)), bare.mul(0.75)), flat).toVar(), k = crack().toVar();
    c.assign(mix(c, vec3(0.2, 0.46, 0.58), k.y.mul(0.75).mul(flat))); c.assign(mix(c, vec3(0.006, 0.035, 0.055), k.x.mul(flat)));
    // Snow that the wind drives low over the ice. It thins out over cracks, so they stay in sight.
    const drift = smoothstep(0.46, 0.64, read(vec2(along.mul(0.05).sub(seaTime.mul(0.3)), across.mul(0.3))).b.add(read(vec2(along.mul(0.16).sub(seaTime.mul(0.75)), across.mul(0.9))).b.sub(0.5).mul(0.5))).mul(smoothstep(0.12, 0.7, storm)).mul(0.7).mul(k.x.max(k.y.mul(0.8)).oneMinus());
    return vec4(mix(c, vec3(0.86, 0.9, 0.93), drift.mul(flat)), 1);
  })();
  m.roughnessNode = mix(0.26, mix(mix(0.88, 0.32, bare), 0.3, crack().x), flat);
  m.normalNode = Fn(() => {
    const w = wind.rg.mul(2).sub(1.004), ridge = vec2(w.x.mul(WX * 0.3).sub(w.y.mul(WZ)), w.x.mul(WZ * 0.3).add(w.y.mul(WX))).mul(0.3).add(lean(at.mul(1.1)).mul(0.07)).mul(bare.mul(0.7).oneMinus()).mul(flat), n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(ridge.x, 0, ridge.y, 0)).xyz.toVar();
    // The sides are broken, not cut.
    const rough = lean(vec2(at.x.add(at.y).mul(0.3), positionGeometry.y.mul(0.5))), side = cameraViewMatrix.mul(vec4(rough.x.mul(0.5), rough.y.mul(0.7), rough.x.mul(-0.5), 0)).xyz.mul(flat.oneMinus()), t = v.add(side) as Vec3;
    return n.sub(t.sub(n.mul(t.dot(n)))).normalize();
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
  const edge = outline(f), n = edge.length, pos: number[] = [], inner: number[] = [], index: number[] = [], big = f.r > 40;
  // The top, in rings towards the middle: a soft lip and shallow drifts.
  const rings = big ? [0, 0.004, 0.02, 0.06, 0.12, 0.2, 0.3, 0.45, 0.65] : [0, 0.05, 0.16, 0.36, 0.62];
  rings.forEach((k, r) => { for (const [x, z] of edge) { const px = x * (1 - k), pz = z * (1 - k), drift = r < 2 ? 0 : (Math.sin(px * 0.9 + f.id) * Math.cos(pz * 0.8 - f.id * 2) * 0.05 + 0.03); pos.push(px, TOP - (r === 0 ? 0.07 : 0) + drift, pz); inner.push(Math.hypot(x, z) * k); } });
  const middle = pos.length / 3; pos.push(0, TOP + 0.04, 0); inner.push(f.r);
  for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + ((k + 1) % n); index.push(a, a + n, b, b, a + n, b + n); }
  for (let k = 0; k < n; k++) index.push((rings.length - 1) * n + k, middle, (rings.length - 1) * n + ((k + 1) % n));
  // The side has corners of its own, so the edge stays sharp: a notch at the water line and a foot below it.
  const base = pos.length / 3, sides: readonly [number, number][] = [[TOP - 0.07, 0], [0.2, 0.03], [0.02, -0.12], [-0.35, 0.12], [-1, 0.1]];
  for (const [y, out] of sides) edge.forEach(([x, z], k) => { const l = Math.hypot(x, z) || 1, o = out + (y < TOP - 0.1 ? (hash(k + f.id * 13 + y * 7) - 0.5) * 0.1 : 0); pos.push(x + (x / l) * o, y, z + (z / l) * o); inner.push(0); });
  for (let r = 0; r < sides.length - 1; r++) for (let k = 0; k < n; k++) { const a = base + r * n + k, b = base + r * n + ((k + 1) % n); index.push(a, b, a + n, b, b + n, a + n); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('inner', new BufferAttribute(new Float32Array(inner), 1)); g.setIndex(index); g.computeVertexNormals(); return g;
}
function rimGeometry(f: Floe): BufferGeometry {
  const edge = outline(f), n = edge.length, pos: number[] = [], rim: number[] = [], index: number[] = [];
  for (const [out, v] of [[-0.25, 1], [0.5, 0.62], [1.35, 0]] as const) edge.forEach(([x, z], k) => { const [px, pz] = edge[(k + n - 1) % n]!, [qx, qz] = edge[(k + 1) % n]!, l = Math.hypot(qx - px, qz - pz) || 1; pos.push(x + ((qz - pz) / l) * out, 0.03, z - ((qx - px) / l) * out); rim.push(v); });
  for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + ((k + 1) % n); index.push(a, b, a + n, b, b + n, a + n); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('rim', new BufferAttribute(new Float32Array(rim), 1)); g.setIndex(index); return g;
}
/** A block of pressed ice with broken faces, about as high as it is wide. */
export function rockGeometry(k: Rock, seed: number): BufferGeometry {
  const ball = new IcosahedronGeometry(1, 5); ball.deleteAttribute('normal'); ball.deleteAttribute('uv'); const g = mergeVertices(ball, 1e-3), p = g.attributes.position!;
  const faces = Array.from({ length: 17 }, (_, i) => { const a = hash(seed * 3.1 + i) * 6.283, y = hash(seed + i * 7.3) * 1.3 - 0.35, r = Math.sqrt(Math.max(0.05, 1 - y * y)); return [Math.cos(a) * r, y, Math.sin(a) * r, 0.74 + hash(seed * 1.7 + i * 2.9) * 0.2] as const; });
  for (let n = 0; n < p.count; n++) { const x = p.getX(n), y = p.getY(n), z = p.getZ(n), d = Math.min(1.12, ...faces.map(([a, b, c, h]) => h / Math.max(0.05, a * x + b * y + c * z))) + 0.03 * Math.sin(y * 9 + x * 5 + seed * 2); p.setXYZ(n, x * k.r * d * 1.05, Math.max(-0.2, y * k.r * d * 1.5), z * k.r * d); }
  g.setAttribute('inner', new BufferAttribute(new Float32Array(p.count).fill(9), 1)); g.computeVertexNormals(); return g;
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
