import { type BufferGeometry, type EventDispatcher, Group, Mesh, type Object3D, type Texture, type Vector3, Vector4 } from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import { centre, RATE, TOP, type Field, type Floe } from '../sim/floes.ts';
import { hummockGeometry, hummockMaterial } from './hummock.ts';
import { floeGeometry } from './floe-shape.ts';
import { floeMaterial, type Look } from './floe-surface.ts';

export { floeMaterial };

const hash = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** Where on the endless snow a floe lies, how the wind blew over it, and which way it will part: across its longest side, as in the rules. A half goes on with the snow of the `whole`. */
function lookOf(f: Floe, whole?: Look): Look {
  let along = 0, most = 0; for (let n = 0; n < f.shape.length; n += 2) { const l = Math.hypot(f.shape[n]!, f.shape[n + 1]!); if (l > most) { most = l; along = Math.atan2(f.shape[n + 1]!, f.shape[n]!); } }
  const seed = f.id * 7.31, wind = 0.55 + (hash(seed) - 0.5) * 0.5, x = whole ? whole.place.x - whole.x : hash(seed + 1) * 400, z = whole ? whole.place.y - whole.z : hash(seed + 2) * 400;
  return { x: f.x, z: f.z, place: new Vector4(f.x + x, f.z + z, whole?.place.z ?? Math.cos(wind), whole?.place.w ?? Math.sin(wind)), breaks: new Vector4(Math.cos(along), Math.sin(along), f.r * 2.15, 0) };
}
/** Lets go of what the renderer keeps for something that is drawn no more. Its material lives on, so the renderer cannot know by itself. */
export function release(o: Object3D) { o.traverse((m) => { if (m instanceof Mesh) (m as unknown as EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }); }); }
/** Only the sun sees things on this layer. */
export const SHADE = 2;
/** From this many metres on a floe is drawn in a lighter form: what that leaves out is then smaller than a point of the screen or two. */
const LIGHTER = [40, 95];
interface Piece { ice: Mesh; forms: BufferGeometry[]; floe: Floe }
/** Draws exactly the ice that the server knows. What has gone sinks, for the eye only. */
/** From this many metres on a heap of ice gets its light form. */
const HEAP_FAR = 30;

export class IceView {
  readonly root = new Group();
  private readonly pieces = new Map<number, Piece>(); private sinking: { piece: Piece; age: number; lean: number }[] = []; private rev = -1; private readonly rocks: { mesh: Mesh; forms: readonly BufferGeometry[]; r: number }[] = [];
  readonly material: MeshStandardNodeMaterial; private readonly swell: (x: number, z: number, seconds: number) => number;
  /** Told when ice breaks or starts to crack: where and how big. */ onBreak: (x: number, z: number, r: number) => void = () => {}; onCrack: (x: number, z: number, r: number) => void = () => {};
  /** `swell` is the height of the sea in metres at a place and a time: the same that the game draws its water with. */
  constructor(noise: Texture, swell: (x: number, z: number, seconds: number) => number) { this.swell = swell; this.material = floeMaterial(noise); }

  /** How much the ice under something rises with the sea. */
  bob(field: Field, f: Floe, tick: number, seconds: number) { if (f.firm) return 0; const c = centre(field, f, tick); return this.swell(c.x, c.z, seconds) * 0.7; }
  clear() { for (const p of this.pieces.values()) this.drop(p); for (const s of this.sinking) this.drop(s.piece); this.pieces.clear(); this.sinking = []; for (const { mesh, forms } of this.rocks.splice(0)) { this.root.remove(mesh); release(mesh); for (const g of forms) g.dispose(); } this.rev = -1; }
  private drop(p: Piece) { this.root.remove(p.ice); release(p.ice); for (const g of p.forms) g.dispose(); }
  /** Picks the form of each floe for the next picture, as `eye` sees it, or lighter ones by `more` steps. Without an eye all get the lightest. */
  grade(eye: Vector3 | null, more = 0) {
    const pick = ({ ice, floe, forms }: Piece) => {
      const away = eye ? Math.hypot(eye.x - ice.position.x, eye.z - ice.position.z) - floe.r * floe.scale : Infinity; let n = more; for (const l of LIGHTER) if (away > l) n++;
      ice.geometry = forms[Math.min(n, forms.length - 1)]!;
    };
    for (const p of this.pieces.values()) pick(p); for (const s of this.sinking) pick(s.piece);
    for (const { mesh, forms, r } of this.rocks) mesh.geometry = forms[!more && eye && Math.hypot(eye.x - mesh.position.x, eye.z - mesh.position.z) - r < HEAP_FAR ? 0 : 1]!;
  }

  /** `seconds` is the time of the sea, `passed` since the last picture. `calm` leaves out the trembling. */
  update(field: Field, tick: number, seconds: number, passed: number, calm: boolean) {
    if (field.rev !== this.rev) {
      const first = this.rev < 0, gone: Piece[] = []; this.rev = field.rev; const now = new Set(field.floes.map((f) => f.id));
      if (!this.rocks.length) (field.rocks ?? []).forEach((k) => { const forms = [hummockGeometry(k), hummockGeometry(k, true)], mesh = new Mesh(forms[0]!, hummockMaterial()); mesh.position.set(k.x, TOP, k.z); mesh.castShadow = mesh.receiveShadow = true; this.rocks.push({ mesh, forms, r: k.r }); this.root.add(mesh); });
      for (const [id, p] of this.pieces) if (!now.has(id)) {
        const c = p.ice.position, halves = field.floes.some((f) => !this.pieces.has(f.id) && Math.hypot(f.x - p.floe.x, f.z - p.floe.z) < p.floe.r);
        this.onBreak(c.x, c.z, p.floe.r * p.floe.scale); this.pieces.delete(id); gone.push(p);
        if (halves) this.drop(p); else this.sinking.push({ piece: p, age: 0, lean: hash(id) * 6.28 });
      }
      for (const f of field.floes) if (!this.pieces.has(f.id)) {
        const forms = floeGeometry(f), ice = new Mesh(forms[0]!, this.material), /* What throws its shadow. */ shade = new Mesh(forms[1]!, this.material); ice.receiveShadow = shade.castShadow = true; shade.layers.set(SHADE); ice.add(shade); ice.userData.look = lookOf(f, gone.find((g) => Math.hypot(f.x - g.floe.x, f.z - g.floe.z) < g.floe.r * g.floe.scale)?.ice.userData.look as Look | undefined); this.root.add(ice);
        this.pieces.set(f.id, { ice, forms, floe: first ? f : { ...f, crack: 0 } });
      }
    }
    for (const f of field.floes) {
      const p = this.pieces.get(f.id); if (!p) continue;
      const c = centre(field, f, tick), warn = f.crack ? Math.max(0.12, Math.min(1, (tick - f.crack) / (f.due - f.crack))) : 0;
      if (f.crack && !p.floe.crack) this.onCrack(c.x, c.z, f.r * f.scale); p.floe = f;
      const shake = warn && !calm ? warn * warn * 0.03 : 0; p.ice.userData.warn = warn;
      p.ice.position.set(c.x + Math.sin(tick * 1.9 + f.id) * shake, this.bob(field, f, tick, seconds) - warn * 0.07 + Math.sin(tick * 1.3) * shake, c.z); p.ice.scale.set(f.scale, 1, f.scale);
    }
    this.sinking = this.sinking.filter((s) => {
      s.age += passed; const { ice } = s.piece, k = s.age; // Quickly under water at first, so nobody takes it for ice that still holds.
      ice.position.y -= passed * (1.1 + k * 0.5); ice.rotation.x = Math.sin(s.lean) * Math.min(0.5, k * k * 0.12); ice.rotation.z = Math.cos(s.lean) * Math.min(0.5, k * k * 0.12);
      if (k < 3) return true; this.drop(s.piece); return false;
    });
  }
}
export const secondsLeft = (f: Floe, tick: number) => (f.crack ? Math.max(0, (f.due - tick) / RATE) : Infinity);
