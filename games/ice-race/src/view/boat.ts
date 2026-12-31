import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Group, MathUtils, Mesh, MeshStandardMaterial, SkinnedMesh, Sprite, Vector3, type AnimationMixer, type Material, type Texture, type PerspectiveCamera,
} from 'three';
import { MeshBasicNodeMaterial, SpriteNodeMaterial, type Node } from 'three/webgpu';
import { attribute, exp, max, positionWorld, smoothstep, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { COLORS } from '../net/protocol.ts';
import type { Pose } from '../net/pilot.ts';
import { swell, waterAt, type Fall } from '../sim/calving.ts';
import { BOOST, ground, roomOf, type Boat } from '../sim/race.ts';
import type { Course } from '../sim/track.ts';
import { Driver, WHEEL_AT, WHEEL_LEAN, WHEEL_TURN } from './driver.ts';
import { swimmer } from './fish.ts';
import { carry, type State } from './boat-skin.ts';
import { COWL, COWL_DECAL, COWL_NUMBER, ENGINE_DARK, ENGINE_WHITE, FIXED, FLAG, FLAG_AT, FLOOR, MATERIALS, numberPicture, NUMBERS, PROPELLER, REGISTRATION, STERN, STRIPES, WHEEL_RIM, WHEEL_SPOKES } from './hull.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import { live, type Hull } from './live.ts';
import type { Models } from './models.ts';
import { wavesOnce } from './water.ts';
import type { Racer } from './snow/racer.ts';
import { hazed } from '../../../../arctic-engine/picture/film.ts';
import { yielding, type Presence } from './see-through.ts';

function label(name: string, color: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const x = c.getContext('2d')!; x.font = '700 50px "Segoe UI", system-ui, sans-serif';
  const w = Math.min(470, x.measureText(name).width + 74), l = 256 - w / 2;
  x.fillStyle = 'rgba(5,26,38,.78)'; x.beginPath(); x.roundRect(l, 8, w, 80, 16); x.fill();
  x.fillStyle = color; x.beginPath(); x.roundRect(l + 16, 28, 14, 40, 5); x.fill();
  x.fillStyle = '#f2fafd'; x.textBaseline = 'middle'; x.fillText(name, l + 44, 50, w - 60);
  // Its colours are those of the finished picture, so they are read as they are.
  const map = new CanvasTexture(c), m = new SpriteNodeMaterial({ transparent: true, depthWrite: false, fog: false }), at = texture(map); m.colorNode = at;
  const s = new Sprite(m); s.renderOrder = 5; s.userData.wide = w / 512; m.addEventListener('dispose', () => map.dispose());
  return s;
}

const TRAIL = 56, EVERY = 0.075, LASTS = 4;
/** White water that a boat leaves behind. Near by, live water makes it (see live.ts); this ribbon is for boats outside of that, and for WebGL 2. */
class Wake {
  readonly mesh: Mesh;
  private readonly at = new Float32Array(TRAIL * 6);
  private readonly tint = new Float32Array(TRAIL * 8).fill(1);
  private readonly uv = new Float32Array(TRAIL * 4);
  private readonly points: { x: number; z: number; nx: number; nz: number; age: number; power: number }[] = [];
  private readonly hull: Hull = { x: 0, z: 0, fx: 0, fz: 1, oldX: 0, oldZ: 0, much: 0, slip: 0, wet: false };
  private wait = 0;
  /** How white the trail is now. It changes slowly, or a boat that skips over the waves leaves a row of blocks. */
  private power = 0;
  constructor() {
    const g = new BufferGeometry(), index: number[] = [];
    for (let n = 0; n < TRAIL - 1; n++) { const k = n * 2; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    for (const [name, data, size] of [['position', this.at, 3], ['color', this.tint, 4], ['uv', this.uv, 2]] as const) { const a = new BufferAttribute(data, size); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); }
    g.setIndex(index);
    const m = new MeshBasicNodeMaterial({ transparent: true, fog: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: DoubleSide });
    // Froth of the open water, dense behind the propeller and along both edges, that tears into lace as it gets old.
    const p = positionWorld.xz, froth = (q: Node<'vec2'>) => (texture(wavesOnce(), q) as unknown as Node<'vec4'>).z, lace = froth(p.mul(0.171)).mul(0.55).add(froth(vec2(p.y.mul(0.41), p.x.mul(-0.41))).mul(0.45));
    const across = uv().x.sub(0.5).abs().mul(2), wash = smoothstep(0.55, 0.05, across).mul(0.85), edge = across.sub(0.72).div(0.16), share = attribute<'vec4'>('color', 'vec4').a.mul(max(wash, exp(edge.mul(edge).negate()).mul(0.8))).mul(0.82);
    m.colorNode = vec4(hazed(vec3(223 / 255, 224 / 255, 225 / 255).mul(NOW.air) as Node<'vec3'>), smoothstep(share.add(0.09).oneMinus(), share.oneMinus().add(0.24), lace).mul(smoothstep(0.02, 0.15, share)).mul(0.9));
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  clear() { this.points.length = 0; }
  /** `open`: on an open sea, where the foam on the water itself is the trail. */
  update(p: Pose, boat: Boat, speed: number, seconds: number, falls: readonly Fall[], room: number, open: boolean) {
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), near = live(), covered = !!near?.covers(p.x, p.z);
    if (near) { const h = this.hull; h.x = p.x; h.z = p.z; h.fx = fx; h.fz = fz; h.much = MathUtils.clamp(speed / 26, 0, 1); h.slip = boat.vx * fz - boat.vz * fx; h.wet = p.y < 0.3; near.press(h); }
    this.power = MathUtils.damp(this.power, MathUtils.clamp(speed / 16, 0, 1), falls.some((f) => f.sea) ? 7 : 1000, seconds);
    const fresh = { x: p.x + fx * STERN * 0.8, z: p.z + fz * STERN * 0.8, nx: -fz, nz: fx, age: 0, power: covered ? 0 : this.power };
    this.mesh.visible = !open; if (open) return;
    if (this.points[0] && Math.hypot(this.points[0].x - fresh.x, this.points[0].z - fresh.z) > 9) this.clear();
    for (const o of this.points) o.age += seconds;
    this.wait -= seconds;
    if (this.wait <= 0 || !this.points.length) { this.wait = EVERY; this.points.unshift(fresh); if (this.points.length > TRAIL) this.points.pop(); } else this.points[0] = fresh;
    this.mesh.visible = this.points.some((o) => o.power > 0 && o.age < LASTS); if (!this.mesh.visible) return;
    for (let n = 0; n < TRAIL; n++) {
      // What is not there yet lies unseen on the last point.
      if (n > this.points.length) { this.at.copyWithin(n * 6, (n - 1) * 6, n * 6); this.tint[n * 8 + 3] = this.tint[n * 8 + 7] = 0; continue; }
      const o = this.points[Math.min(n, this.points.length - 1)]!, half = 0.9 + o.age * 0.8, life = MathUtils.clamp(1 - o.age / LASTS, 0, 1);
      const y = (k: number) => 0.05 + (falls.length ? waterAt(falls, o.x + o.nx * half * k, o.z + o.nz * half * k, room) : 0);
      this.at.set([o.x + o.nx * half, y(1), o.z + o.nz * half, o.x - o.nx * half, y(-1), o.z - o.nz * half], n * 6);
      this.tint[n * 8 + 3] = this.tint[n * 8 + 7] = n >= this.points.length ? 0 : life * o.power;
      this.uv.set([0, 0, 1, 0], n * 4);
    }
    for (const a of Object.values(this.mesh.geometry.attributes)) a.needsUpdate = true;
  }
}

/** A race boat with its bear, name and wake. */
/** What happened to a boat since the last picture; `landed` is how high it had been. */
export interface Moments { caught: boolean; fired: boolean; landed: number }

/** Lets each bear look at whoever comes past beside it. */
function glances(views: Iterable<Racer>) {
  const all = [...views];
  for (const v of all) {
    let near = 11, to = 0; const { x, z } = v.root.position, s = Math.sin(v.root.rotation.y), c = Math.cos(v.root.rotation.y);
    for (const o of all) { if (o === v) continue; const dx = o.root.position.x - x, dz = o.root.position.z - z, far = Math.hypot(dx, dz), a = Math.atan2(dx * c - dz * s, dx * s + dz * c); if (far < near && Math.abs(a) > 0.35 && Math.abs(a) < 2.1) { near = far; to = MathUtils.clamp(a, -1.15, 1.15); } }
    v.glance = to;
  }
}

/** Lifts names that would cover one another, seen from the camera; the nearest boat keeps its place. */
export function spreadNames(views: Iterable<Racer>, camera: PerspectiveCamera, seconds: number) {
  glances(views);
  const taken: { x: number; y: number; w: number; h: number }[] = [], at = new Vector3(), tags = [...views].flatMap((v) => (v.tag?.visible ? [{ v, tag: v.tag, far: camera.position.distanceTo(v.root.position) }] : [])).sort((a, b) => a.far - b.far);
  camera.updateMatrixWorld();
  for (const { v, tag } of tags) {
    // How large its plate is in the picture; the label around it is wider.
    const deep = tag.getWorldPosition(at).applyMatrix4(camera.matrixWorldInverse).z; if (deep > -1) continue;
    const k = 1 / (-deep * Math.tan((camera.fov * Math.PI) / 360)), w = (tag.scale.x * (tag.userData.wide as number) * k) / camera.aspect + 0.008, h = tag.scale.y * 0.834 * k + 0.012; at.applyMatrix4(camera.projectionMatrix);
    const base = at.y - v.lifted * k; let y = base;
    for (let n = 0; n < 16; n++) { const hit = taken.find((o) => Math.abs(o.x - at.x) < (o.w + w) / 2 && Math.abs(o.y - y) < (o.h + h) / 2 - 1e-4); if (!hit) break; y = hit.y + (hit.h + h) / 2; }
    taken.push({ x: at.x, y, w, h }); v.lifted = MathUtils.damp(v.lifted, (y - base) / k, y > base ? 20 : 8, seconds);
  }
}

export class BoatView {
  readonly root = new Group();
  readonly wake: Wake;
  /** Less than one while it is in the way of the camera. */ readonly there: Presence;
  private readonly body = new Group();
  private readonly driver: Driver;
  private readonly wheel = new Group();
  private readonly propeller = new Group();
  /** The fish that gives the boost, in the bear's mouth. */
  private readonly prey: { root: Group; mixer: AnimationMixer };
  private readonly mouth = new Vector3();
  private up = 0; private lean = 0;
  /** How high the waves carry it. */ lift = 0;
  private boost = 0; private fish = 0; private readonly last = { caught: -9, fired: -9 };
  private nose = 0; private peak = 0;
  /** What only this boat has and has to be cleaned up with it. */
  private readonly own: MeshStandardMaterial[];
  /** What its materials show of the ride. */ private readonly state: State = { time: 0, wet: 0.4, fast: 0, run: 0, paint: new Color() };
  /** Where the bear looks beside the boat, in radians to the left; see `glances`. */ glance = 0; private gaze = 0; private brace = 0;
  private readonly engine = new Group();
  readonly tag: Sprite | null; /** How far its name was lifted to stay readable. */ lifted = 0;
  private roll = 0; private pitch = 0; private afloat = 1; private helm = 0; private speed = 0; private readonly phase = Math.random() * 9;

  constructor(models: Models, _foam: Texture, name: string, color: number, mine: boolean) {
    const { paint } = MATERIALS, badge = new MeshStandardMaterial({ map: numberPicture(color + 1), roughness: 0.35, alphaTest: 0.5, side: DoubleSide }), body = this.body;
    this.own = [badge]; this.state.paint = new Color(COLORS[color] ?? COLORS[0]).multiplyScalar(0.62);
    const add = (g: BufferGeometry, m: Material, to: Group = body) => { const mesh = new Mesh(g, m); mesh.castShadow = m !== MATERIALS.glass && m !== badge && m !== MATERIALS.decal; mesh.receiveShadow = m !== MATERIALS.glass; to.add(mesh); return mesh; };
    for (const [material, g] of FIXED) add(g, MATERIALS[material]).renderOrder = material === 'glass' ? 2 : 0;
    add(NUMBERS, badge); add(REGISTRATION, badge); add(FLAG, MATERIALS.cloth).position.set(...FLAG_AT); add(STRIPES, color === 5 ? MATERIALS.dark : MATERIALS.white);
    this.wheel.position.copy(WHEEL_AT); this.wheel.rotation.x = WHEEL_LEAN; body.add(this.wheel); add(WHEEL_RIM, MATERIALS.dark, this.wheel); add(WHEEL_SPOKES, MATERIALS.steel, this.wheel);
    this.engine.position.set(0, 0.45, STERN - 0.12); body.add(this.engine);
    add(COWL, paint, this.engine); add(COWL_NUMBER, badge, this.engine); add(COWL_DECAL, MATERIALS.decal, this.engine); add(ENGINE_DARK, MATERIALS.dark, this.engine); add(ENGINE_WHITE, color === 5 ? MATERIALS.dark : MATERIALS.white, this.engine);
    this.propeller.position.set(0, -0.62, -0.44); this.engine.add(this.propeller); add(PROPELLER, MATERIALS.steel, this.propeller);
    carry(body, this.state); carry(this.engine, this.state, 0.45);
    this.driver = new Driver(models.bear, mine); this.driver.root.position.set(0, FLOOR, 0); body.add(this.driver.root);
    this.prey = swimmer(models, 1.7); this.prey.root.visible = false; body.add(this.prey.root);
    this.tag = mine ? null : label(name, `#${new Color(COLORS[color]).getHexString()}`);
    if (this.tag) this.root.add(this.tag);
    this.root.add(body); this.wake = new Wake(); this.there = yielding(body);
  }

  /** Returns true when the bear has just caught a fish. */
  update(course: Course, pose: Pose, boat: Boat, time: number, seconds: number, eye: Vector3, falls: readonly Fall[]): Moments {
    const { damp, clamp } = MathUtils, fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw), ahead = boat.vx * fx + boat.vz * fz, gain = (ahead - this.speed) / Math.max(seconds, 1e-3), t = time + this.phase;
    this.speed = ahead; this.helm = damp(this.helm, boat.helm, 14, seconds);
    const fast = clamp(Math.abs(ahead) / 28, 0, 1);
    this.pitch = damp(this.pitch, -0.03 - 0.09 * fast * (1 - fast * 0.45) - clamp(gain, -12, 12) * 0.006, 4, seconds);
    // The bow follows the water; on a ramp and in the air it goes where the boat goes, up and down again.
    const high = pose.y > 0.12, room = roomOf(course, boat), wave = swell(falls, pose.x, pose.z, room);
    this.nose = damp(this.nose, high ? Math.atan2(boat.vy, Math.max(8, Math.abs(ahead))) * 0.85 : 0, 9, seconds);
    const flying = pose.y > 0.3; this.peak = Math.max(this.peak, pose.y); const landed = pose.y < 0.05 && this.peak > 0.35 ? this.peak : 0; if (pose.y < 0.05) this.peak = 0;
    this.roll = damp(this.roll, clamp(-boat.spin * 0.3 * fast, -0.34, 0.34), 7, seconds);
    // The height is that above the water, everywhere but on a ramp, which stands still between the waves.
    this.afloat = damp(this.afloat, ground(course, boat).high ? 0 : 1, 16, seconds); this.lift = wave.h * this.afloat;
    this.up = damp(this.up, high ? 0 : wave.sx * fx + wave.sz * fz, 9, seconds); this.lean = damp(this.lean, high ? 0 : wave.sx * fz - wave.sz * fx, 9, seconds);
    const chop = 0.012 + 0.022 * fast;
    this.root.position.set(pose.x, 0.1 + fast * 0.12 + Math.sin(t * 1.7) * 0.035 + Math.sin(t * 9.1) * chop + this.lift + pose.y, pose.z);
    this.root.rotation.y = pose.yaw;
    // Leaning into the bend: turning left (spin above zero) lowers the left side.
    this.body.rotation.set(this.pitch - this.nose - Math.atan(this.up) * 0.8 + Math.sin(t * 7.3) * chop, 0, this.roll + Math.atan(this.lean) * 0.8 + Math.sin(t * 1.3) * 0.02);
    this.wheel.rotation.z = this.helm * WHEEL_TURN; this.engine.rotation.y = this.helm * 0.35; this.propeller.rotation.z -= (4 + Math.abs(ahead)) * seconds * 2;
    Object.assign(this.state, { time: t, fast, run: (this.state.run + seconds * (0.12 + fast * 1.5)) % 1000, wet: damp(this.state.wet, 0.3 + fast * 0.7, 0.3, seconds) });
    // The bear leans against the push of the engine and looks around, but the bend goes first.
    const far = eye.distanceTo(this.root.position); this.gaze = damp(this.gaze, this.glance * (1 - Math.abs(this.helm) * 0.6), 5, seconds); this.brace = damp(this.brace, clamp(gain, -14, 14) / 14, 5, seconds);
    this.driver.steer(this.helm); this.driver.look(this.helm, this.gaze, this.brace, t, far < 24); this.driver.seen(far); if (far < 40) this.driver.breathe(pose.yaw, boat.vx, boat.vz, t, fast); this.driver.root.rotation.z = -this.roll * 0.35; this.driver.fur?.feel(seconds);
    this.wake.update(pose, boat, flying ? 0 : Math.abs(ahead), seconds, falls, room, !!course.sea && !course.open); if (landed) live()?.drop(pose.x, pose.z, 1.3, 3 + landed * 2);
    if (this.tag) { const far = eye.distanceTo(this.root.position), s = Math.min(far * 0.026, 2.4); this.tag.scale.set(s * 5.33 * 1.5, s * 1.5, 1); this.tag.position.y = 2.55 + s + this.lifted; this.tag.visible = far > 9 && far < 170 && this.there.value > 0.5; }
    // A correction from the server can take a fish away and give it back: that is still one catch, or one use.
    const caught = boat.fish > this.fish && time - this.last.caught > 0.4, fired = boat.boost > this.boost + 9 && time - this.last.fired > 0.6;
    this.boost = boat.boost; this.fish = boat.fish; if (caught) this.last.caught = time; if (fired) this.last.fired = time;
    const bite = boat.fish > 0 ? 1 : clamp((boat.boost - BOOST + 20) / 20, 0, 1);
    this.prey.root.visible = bite > 0;
    if (bite > 0) {
      // Across the mouth, struggling, until the bear swallows it for the boost.
      this.prey.root.position.copy(this.body.worldToLocal(this.driver.mouth(this.mouth))); this.prey.root.rotation.set(Math.sin(time * 13) * 0.12, Math.PI / 2 + Math.sin(time * 9) * 0.16, 0);
      this.prey.root.scale.setScalar(Math.max(0.01, bite)); this.prey.mixer.update(seconds * 3);
    }
    return { caught, fired, landed };
  }
  dispose() {
    this.driver.dispose();
    // The renderer remembers everything that it has drawn until it is told; shapes and materials that boats share stay.
    for (const top of [this.root, this.wake.mesh]) top.traverse((o) => { o.dispose(); if (o instanceof SkinnedMesh) o.skeleton.dispose(); });
    (this.wake.mesh.material as Material).dispose(); this.root.removeFromParent(); this.wake.mesh.removeFromParent(); this.wake.mesh.geometry.dispose(); for (const m of this.own) { m.map?.dispose(); m.dispose(); } this.tag?.material.dispose();
  }
}
