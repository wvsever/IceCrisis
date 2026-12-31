import { BufferAttribute, BufferGeometry, Group, IcosahedronGeometry, Mesh, type Texture, Vector4 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { centre, RATE, TOP, type Field, type Floe, type Rock } from '../sim/floes.ts';
import { floeGeometry, rimOf } from './ice-floe.ts';
import { iceMaterial, type Look } from './ice-surface.ts';
import { rimMaterial } from './water.ts';
import { swellAt } from './swell.ts';

export { iceMaterial };

const hash = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
function rimGeometry(f: Floe): BufferGeometry {
  const edge = rimOf(f, 0.8), n = edge.length, pos: number[] = [], rim: number[] = [], index: number[] = [];
  // Wider and with more foam in one place than in another, or it looks like a line drawn round the ice.
  for (const [out, v] of [[-0.25, 1], [0.5, 0.62], [1.35, 0]] as const) edge.forEach(({ x, z, nx, nz }, k) => { const o = out > 0 ? out * (0.45 + 0.75 * hash(f.id * 3.3 + k)) : out; pos.push(x + nx * o, 0.03, z + nz * o); rim.push(v * (0.35 + 0.6 * hash(f.id * 1.9 + Math.floor(k / 2)))); });
  for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + ((k + 1) % n); index.push(a, b, a + n, b, b + n, a + n); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('rim', new BufferAttribute(new Float32Array(rim), 1)); g.setIndex(index); return g;
}
/** A hummock of pressed ice, as high as it is wide. */
export function rockGeometry(k: Rock, seed: number): BufferGeometry {
  const ball = new IcosahedronGeometry(1, 5); ball.deleteAttribute('normal'); ball.deleteAttribute('uv'); const g = mergeVertices(ball, 1e-3), p = g.attributes.position!;
  for (let n = 0; n < p.count; n++) { const x = p.getX(n), y = p.getY(n), z = p.getZ(n), d = 0.86 + 0.16 * Math.sin(x * 4.1 + seed) * Math.cos(z * 3.7 - seed) + 0.1 * Math.sin(y * 7 + x * 5 + seed * 2); p.setXYZ(n, x * k.r * d * 1.05, Math.max(-0.2, y * k.r * d * 1.5), z * k.r * d); }
  g.computeVertexNormals(); return g;
}

/** Where on the endless snow a floe lies, how the wind blew over it, and which way it will part: across its longest side, as in the rules. A half goes on with the snow of the `whole`. */
function lookOf(f: Floe, whole?: Look): Look {
  let along = 0, most = 0; for (let n = 0; n < f.shape.length; n += 2) { const l = Math.hypot(f.shape[n]!, f.shape[n + 1]!); if (l > most) { most = l; along = Math.atan2(f.shape[n + 1]!, f.shape[n]!); } }
  const seed = f.id * 7.31, wind = 0.55 + (hash(seed) - 0.5) * 0.5, x = whole ? whole.place.x - whole.x : hash(seed + 1) * 400, z = whole ? whole.place.y - whole.z : hash(seed + 2) * 400;
  return { x: f.x, z: f.z, place: new Vector4(f.x + x, f.z + z, whole?.place.z ?? Math.cos(wind), whole?.place.w ?? Math.sin(wind)), breaks: new Vector4(Math.cos(along), Math.sin(along), f.r * 2.15, 0) };
}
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
  clear() { for (const p of this.pieces.values()) this.drop(p); for (const s of this.sinking) this.drop(s.piece); this.pieces.clear(); this.sinking = []; for (const r of this.rocks.splice(0)) { this.root.remove(r); r.geometry.dispose(); } this.rev = -1; }
  private drop(p: Piece) { this.root.remove(p.ice, p.rim); p.ice.geometry.dispose(); p.rim.geometry.dispose(); }

  /** `seconds` is the time of the sea, `passed` since the last picture. `calm` leaves out the trembling. */
  update(field: Field, tick: number, seconds: number, passed: number, calm: boolean) {
    if (field.rev !== this.rev) {
      const first = this.rev < 0, gone: Piece[] = []; this.rev = field.rev; const now = new Set(field.floes.map((f) => f.id));
      if (!this.rocks.length) (field.rocks ?? []).forEach((k, n) => { const r = new Mesh(rockGeometry(k, n * 1.7), this.material); r.position.set(k.x, TOP - 0.1, k.z); r.castShadow = r.receiveShadow = true; this.rocks.push(r); this.root.add(r); });
      for (const [id, p] of this.pieces) if (!now.has(id)) {
        const c = p.ice.position, halves = field.floes.some((f) => !this.pieces.has(f.id) && Math.hypot(f.x - p.floe.x, f.z - p.floe.z) < p.floe.r);
        this.onBreak(c.x, c.z, p.floe.r * p.floe.scale); this.pieces.delete(id); gone.push(p);
        if (halves) this.drop(p); else { this.root.remove(p.rim); this.sinking.push({ piece: p, age: 0, lean: hash(id) * 6.28 }); }
      }
      for (const f of field.floes) if (!this.pieces.has(f.id)) {
        const ice = new Mesh(floeGeometry(f), this.material), rim = new Mesh(rimGeometry(f), this.rimLook); ice.castShadow = ice.receiveShadow = true; rim.renderOrder = 1; ice.userData.look = lookOf(f, gone.find((g) => Math.hypot(f.x - g.floe.x, f.z - g.floe.z) < g.floe.r * g.floe.scale)?.ice.userData.look as Look | undefined); this.root.add(ice, rim);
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
      s.age += passed; const { ice } = s.piece, k = s.age; ice.position.y -= passed * (0.25 + k * 0.7); ice.rotation.x = Math.sin(s.lean) * Math.min(0.5, k * k * 0.12); ice.rotation.z = Math.cos(s.lean) * Math.min(0.5, k * k * 0.12);
      if (k < 3) return true; this.drop(s.piece); return false;
    });
  }
}
export const secondsLeft = (f: Floe, tick: number) => (f.crack ? Math.max(0, (f.due - tick) / RATE) : Infinity);
