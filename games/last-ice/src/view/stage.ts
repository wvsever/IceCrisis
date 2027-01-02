import { Color, Mesh, Vector3, type Group, type Object3D, type Scene, type Texture } from 'three';
import type { Game } from '../sim/game';
import type { Box, V3 } from '../sim/solid';
import type { Models, PropName } from './assets';
import { Batch } from './kit';
import type { Effects } from './effects';
import { Solid } from './solid';
import { photo, photographed, type Look, type Photo } from './photos';

export interface Lamp { at: Vector3; color: Color; power: number; on: () => number }
/** What everything that moves is told for each picture. */
export interface Frame { seconds: number; time: number; eye: Vector3; focus: V3; effects: Effects }
/** Draws a box of the level that is not plain ice or hull. The drawing's origin is the middle of the box; the world moves it. Undefined: someone else draws it. */
export type Draw = (box: Box, size: V3) => Object3D | undefined;

/** What the parts of the scene share while they are built and drawn. */
export class Stage {
  readonly first: boolean;
  /** Level 3. */
  readonly harbour: boolean;
  readonly lamps: Lamp[] = [];
  readonly ticks: ((f: Frame) => void)[] = [];
  /** Lamp glass: goes dark with the power. */
  readonly bulbs = new Solid({ name: 'bulbs', color: 0x443a28, emissive: 0xffdca0, emissiveIntensity: 5 });
  /** Things that glow with heat until the pumps stop. */
  readonly hot = new Solid({ name: 'hot', color: 0x401000, emissive: 0xff5a1c, emissiveIntensity: 3 });
  private readonly made = new Map<unknown, Map<string, Solid>>();
  constructor(readonly scene: Scene, readonly game: Game, readonly models: Models, readonly noise: Texture) { this.first = game.level.id === 1; this.harbour = game.level.id === 3; }

  /** A photographed material. The same request gives the same material. */
  photo(name: Photo, look: Look = {}): Solid {
    const { extra, ...rest } = look, key = `${name}${JSON.stringify(rest)}`; let kinds = this.made.get(extra); if (!kinds) this.made.set(extra, kinds = new Map()); let m = kinds.get(key);
    if (!m) kinds.set(key, m = photo(this.models.photos[name], this.noise, look)); if (!m.name) m.name = photographed(name, look);
    return m;
  }
  /** Puts something in the world that casts and receives shadows. */
  add<T extends Object3D>(o: T): T { o.traverse((m) => { if (m instanceof Mesh) m.castShadow = m.receiveShadow = true; }); this.scene.add(o); return o; }
  /** A copy of a photographed prop, standing on its origin. For more than two or three of them use `putProp`. */
  prop(name: PropName): Group { return this.models.props[name].clone(); }
  /** Adds a prop to a batch, so many copies cost one call per material. */
  putProp(batch: Batch, name: PropName, at: V3, turn = 0, scale = 1) {
    const p = this.models.props[name].clone(); p.position.set(...at); p.rotation.y = turn; p.scale.multiplyScalar(scale); p.updateMatrixWorld(true);
    p.traverse((m) => { if (m instanceof Mesh) batch.put(m.material, m.geometry, m.matrixWorld); });
  }
  /** Marks a place that gives light. Only the eight nearest shine at a time, and the strongest two of them throw shadows. `on` from 0 to 1; by default it dies with the power. */
  lamp(at: V3 | Vector3, color: number, power: number, on: () => number = () => (this.game.powerOff ? 0 : 1)) { this.lamps.push({ at: at instanceof Vector3 ? at : new Vector3(...at), color: new Color(color), power, on }); }
  /** The level is being prepared: whatever is left out of a picture because she cannot see it from there is drawn all the same. */
  whole = false;
  /** Runs when the level is prepared, before it is shown. */
  readonly prepared: (() => void)[] = [];
  /** Runs when the level goes away: gives back what is not a material or a shape in the scene. */
  readonly gone: (() => void)[] = [];
  /** Runs for every picture. */
  each(f: (frame: Frame) => void) { this.ticks.push(f); }
}
