import { BufferAttribute, CanvasTexture, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Texture, type Vector3 } from 'three';
import { NodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, length, max, modelViewMatrix, normalize, positionGeometry, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Course } from '../sim/track.ts';
import { shownOf } from '../../../../arctic-engine/picture/film.ts';
import { CRUMB, DROP, MIST, SHEET, WIND, type Jet } from './jets.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import { litDrop, SHADE } from '../../../../arctic-engine/effects/particles.ts';
import { Drops } from './spray-gpu.ts';
import type { Still } from './still.ts';

/** `on`: to measure what the spray costs. */
export const SPRAY = { on: true };
/** Beyond this many metres from the eye the spray of a boat is too small to see. */
const FAR = 100;
/** What a boat does that throws up water. */
export interface Stir { x: number; y: number; z: number; yaw: number; vx: number; vz: number; speed: number; /** Speed sideways, in a drift. */ slip: number; /** Power of the boost, 0 to 1. */ boost: number }

/** All water, mist and loose ice in the air. On WebGPU the graphics card keeps the drops; with WebGL 2 there are fewer, moved here. */
export class Spray {
  readonly root = new Group();
  private drops: Drops | null = null; private few: Few | null = null;
  private seconds = 0;

  private course: Course | null = null;
  /** Height of the water, where drops come from and where they end. */
  level: (x: number, z: number) => number = () => 0;

  /** Goes to a course, once there is something to draw with. */
  enter(renderer: WebGPURenderer, still: Still, webgpu: boolean, course: Course) {
    this.course = course;
    if (webgpu) { if (!this.drops) { this.drops = new Drops(renderer, still); this.root.add(...this.drops.meshes); } this.drops.under(still, course.sea); }
    else if (!this.few) { this.few = new Few(); this.root.add(this.few.points); }
  }

  jet(j: Jet) {
    if (!SPRAY.on) return;
    const count = Math.floor(j.count * (this.drops ? 1 : LESS[j.kind]!) + Math.random()), c = this.course; if (count <= 0) return;
    // A course on land has no water that could take the drops.
    const dry = !!c?.rules, level = dry ? -99 : j.floor ?? this.level(j.x, j.z);
    if (this.drops) this.drops.add(j, count, level, dry ? -1 : c?.sea ? c.open?.(j.x, j.z) ?? 1 : 0); else this.few?.add(j, count, this.seconds, level);
  }
  /** Water thrown up around something that comes down on it or leaps out of it. */
  splash(x: number, z: number, power: number, vx = 0, vz = 0) {
    const y = this.level(x, z), ring = 0.9 + power * 0.24, up = 1.6 + power * 0.27, wide = 0.5 + power * 0.05, at = { x, y: y + 0.1, z, wide, floor: y, mx: vx, mz: vz, carry: 0.5 };
    this.jet({ ...at, kind: DROP, count: 50 + power * 75, ring: ring * 1.2, up: up * 1.25, loose: 1 + power * 0.06, size: 0.033 + power * 0.0008, life: 0.7 + power * 0.045 });
    this.jet({ ...at, kind: SHEET, count: 5 + power * 1.6, ring, up: up * 0.8, loose: 0.6 + power * 0.04, size: 0.2 + power * 0.014, life: 0.4 + power * 0.012 });
    this.jet({ ...at, kind: MIST, count: power * 0.7, ring: ring * 0.6, up: up * 0.5, loose: 0.5, size: 0.5 + power * 0.05, life: 1.2 + power * 0.06 });
  }
  /** A column of water with mist around it, where something heavy fell in. */
  plume(x: number, z: number, power: number) {
    const y = this.level(x, z), at = { x, y: y + 0.2, z, floor: y };
    // First the ring that is pushed aside, then the column that closes over it.
    this.jet({ ...at, kind: DROP, count: 2600 * power, wide: 2.2, ring: 1 + power * 2.6, up: power * 5.6, loose: 1.6, size: 0.085, life: 3 });
    this.jet({ ...at, kind: DROP, count: 900 * power, wide: 1.4, ring: 0.8, up: power * 6.8, loose: 1.2, size: 0.07, life: 3 });
    this.jet({ ...at, kind: SHEET, count: 130 * power, wide: 2, ring: 0.8 + power * 1.9, up: power * 4.4, loose: 0.8, size: 0.75, life: 1.1 });
    this.jet({ ...at, kind: CRUMB, count: 110 * power, wide: 2, ring: 1 + power * 2.6, up: power * 5, loose: 1.5, size: 0.17, life: 3 });
    this.jet({ ...at, kind: MIST, count: 46 * power, wide: 2.4, ring: power * 1.7, up: power * 2.2, loose: 0.8, size: 1.7, life: 3.6 });
  }
  /** What a boat throws up while it drives, each frame. */
  boat(b: Stir, seconds: number, eye: { x: number; z: number }) {
    const { x, y, z, vx, vz, speed, slip, boost } = b; if (speed < 5 || Math.hypot(x - eye.x, z - eye.z) > FAR) return;
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw), v = Math.min(speed, 34), by = { mx: vx, mz: vz, floor: y }, at = (along: number) => ({ x: x + s * along, y: y + 0.05, z: z + c * along });
    // The bow lays two sheets of water aside. They tear into strings, the strings into drops, and the finest of it hangs in the air.
    const bow = { ...by, ...at(1.15), ax: -s * 2, az: -c * 2, ox: -c * (1.1 + v * 0.13), oz: s * (1.1 + v * 0.13), apart: 0.9, wide: 0.16, carry: 0.6 };
    this.jet({ ...bow, kind: SHEET, count: v * 5.5 * seconds, up: 0.7 + v * 0.062, loose: 0.35, size: 0.13 + v * 0.008, life: 0.34 });
    this.jet({ ...bow, kind: DROP, count: v * 85 * seconds, up: 0.9 + v * 0.085, loose: 0.9, size: 0.03, life: 0.75 });
    this.jet({ ...bow, kind: MIST, count: Math.max(0, v - 9) * 0.55 * seconds, up: 0.6, carry: 0.4, loose: 0.6, size: 0.4, life: 1.5 });
    this.jet({ ...by, ...at(-2.45), kind: DROP, count: v * 9 * seconds, carry: 0.55, wide: 0.7, loose: 1.4, up: 1 + v * 0.05, size: 0.032, life: 0.55 });
    // Drifting throws a wall of water to the outside.
    if (slip > 5) {
      const out = Math.sign(vz * s - vx * c), hard = slip - 5, wall = { ...by, ...at(0.7), x: x + s * 0.7 - c * out * 0.75, z: z + c * 0.7 + s * out * 0.75, ax: -s * 2.9, az: -c * 2.9, ox: -c * out * slip * 0.6, oz: s * out * slip * 0.6, wide: 0.25, carry: 0.5 };
      this.jet({ ...wall, kind: SHEET, count: hard * 9 * seconds, up: 0.8 + slip * 0.24, loose: 0.6, size: 0.36, life: 0.5 });
      this.jet({ ...wall, kind: DROP, count: hard * 210 * seconds, up: 1.2 + slip * 0.34, loose: 1.5, size: 0.042, life: 0.95 });
      this.jet({ ...wall, kind: MIST, count: hard * 0.9 * seconds, up: 1, loose: 0.8, size: 0.6, life: 1.6 });
    }
    // The propeller throws a tail of water high behind a boat with a boost.
    if (boost > 0) {
      const tail = { ...by, ...at(-2.75), carry: 0.7, wide: 0.2 };
      this.jet({ ...tail, kind: DROP, count: (500 + 3300 * boost) * seconds, up: 4.8 + boost * 1.4, loose: 2.3, size: 0.04, life: 1.15 });
      this.jet({ ...tail, kind: SHEET, count: (14 + 42 * boost) * seconds, up: 3.4 + boost * 1.4, loose: 1.5, size: 0.26, life: 0.42 });
      this.jet({ ...tail, kind: MIST, count: (2 + 7 * boost) * seconds, up: 2.2, carry: 0.55, loose: 0.8, size: 0.5, life: 1.7 });
    }
  }
  update(seconds: number, eye: Vector3) { this.drops?.update(seconds, eye); this.few?.update(seconds); this.seconds = seconds; }
}

/** A few handfuls of water, each torn into drops of all sizes with thin mist between them. */
function splashes() {
  const S = 256, c = document.createElement('canvas'); c.width = S * KINDS; c.height = S; const x = c.getContext('2d')!; let seed = 4711; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < KINDS; k++) {
    const X = (k + 0.5) * S;
    for (let n = 0; n < 7; n++) { const a = random() * 6.3, d = random() * S * 0.17, R = S * (0.12 + random() * 0.16), g = x.createRadialGradient(X + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 0, X + Math.cos(a) * d, S / 2 + Math.sin(a) * d, R); g.addColorStop(0, 'rgba(255,255,255,.17)'); g.addColorStop(0.5, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(k * S, 0, S, S); }
    for (let n = 0; n < 300; n++) { const a = random() * 6.3, d = (random() + random()) * S * 0.225, r = 0.6 + random() ** 6 * 4; x.fillStyle = `rgba(255,255,255,${0.45 + random() * 0.55})`; x.beginPath(); x.ellipse(X + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r * (0.7 + random() * 0.3), r, 0, 0, 6.3); x.fill(); }
  }
  const t = new CanvasTexture(c); t.anisotropy = 4; return t;
}
/** WebGL 2: so many of each kind, for one on WebGPU. They are larger, and each shows several drops. */
const LESS = [0.24, 0.5, 0.4, 0.3], LARGER = [2.9, 0.8, 0.8, 0.8], COUNT = 5000, KINDS = 4;
/** Each piece is a handful of drops, drawn out along the way it flies, as an eye or a camera sees it. */
class Few {
  readonly points: Mesh<InstancedBufferGeometry, NodeMaterial>;
  private readonly at = new Float32Array(COUNT * 3); private readonly look = new Float32Array(COUNT * 2);
  private readonly v = new Float32Array(COUNT * 3); private readonly life = new Float32Array(COUNT * 2); private readonly kind = new Uint8Array(COUNT); private readonly floor = new Float32Array(COUNT);
  private next = 0;
  constructor() {
    const g = new InstancedBufferGeometry(), m = new NodeMaterial(); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = COUNT;
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    for (const [name, data, size] of [['at', this.at, 3], ['look', this.look, 2], ['fly', this.v, 3]] as const) g.setAttribute(name, new InstancedBufferAttribute(data, size).setUsage(DynamicDrawUsage));
    g.setAttribute('kind', new InstancedBufferAttribute(Float32Array.from({ length: COUNT }, (_, n) => (n * 7) % KINDS), 1));
    const look = attribute<'vec2'>('look', 'vec2'), view = modelViewMatrix.mul(vec4(attribute<'vec3'>('at', 'vec3'), 1)).toVar(), away = view.z.negate();
    const flight = cameraViewMatrix.mul(vec4(attribute<'vec3'>('fly', 'vec3'), 0)).xy.toVar(), speed = length(flight).toVar(), way = flight.add(vec2(0, 0.001)).div(max(speed, 0.001)).toVar();
    // What flies in a fiftieth of a second becomes one stroke.
    const wide = look.x.mul(2.1), long = wide.mul(1.1).add(speed.mul(0.02)), corner = way.mul(positionGeometry.y.mul(long)).add(vec2(way.y, way.x.negate()).mul(positionGeometry.x.mul(wide)));
    m.transparent = true; m.depthWrite = false; m.fog = false; m.vertexNode = cameraProjectionMatrix.mul(vec4(view.xy.add(corner), view.zw));
    const spot = varying(vec2(attribute<'float'>('kind', 'float').add(positionGeometry.x).add(0.5).div(KINDS), positionGeometry.y.add(0.5))), alpha = texture(splashes(), spot).a.mul(varying(look.y.mul(smoothstep(1, 4, away))));
    m.maskNode = alpha.greaterThan(0.004); m.colorNode = vec4(varying(shownOf(vec3(...SHADE).add(litDrop(normalize(attribute<'vec3'>('at', 'vec3').sub(cameraPosition)))) as unknown as Node<'vec3'>).mul(NOW.air)), alpha);
    this.points = new Mesh(g, m); this.points.frustumCulled = false; this.points.renderOrder = 3;
  }
  add(j: Jet, count: number, seconds: number, level: number) {
    const { mx = 0, mz = 0, carry = 0, ax = 0, az = 0, wide = 0, tall = 0, ox = 0, oz = 0, up = 0, ring = 0, apart = 0, loose = 0 } = j, side = Math.hypot(ox, oz) || 1, r = () => Math.random() - 0.5;
    for (let k = 0; k < count; k++) {
      const n = this.next, i = n * 3, a = Math.random() * 6.283, hard = Math.random(), other = apart && Math.random() < 0.5 ? -1 : 1, on = Math.random(), far = Math.sqrt(Math.random()) * wide; this.next = (n + 1) % COUNT;
      const vx = (ring ? Math.cos(a) * ring * hard : ox * other * (0.4 + 0.6 * hard)) + r() * loose + mx * carry, vz = (ring ? Math.sin(a) * ring * hard : oz * other * (0.4 + 0.6 * hard)) + r() * loose + mz * carry;
      const since = Math.random() * seconds; this.v[i] = vx; this.v[i + 1] = up * (ring ? (1 - hard * 0.65) * (0.45 + 0.55 * Math.random()) : 0.35 + 0.65 * Math.random()) + r() * loose; this.v[i + 2] = vz;
      this.at[i] = j.x + ax * on + (ox / side) * apart * other + (ring ? Math.cos(a) * far : r() * wide) + (vx - mx) * since; this.at[i + 1] = j.y + tall * Math.random(); this.at[i + 2] = j.z + az * on + (oz / side) * apart * other + (ring ? Math.sin(a) * far : r() * wide) + (vz - mz) * since;
      this.life[n * 2] = this.life[n * 2 + 1] = j.life * (0.6 + Math.random() * 0.4); this.look[n * 2] = j.size * LARGER[j.kind]! * (0.6 + Math.random() * 0.7); this.kind[n] = j.kind; this.floor[n] = level;
    }
  }
  update(dt: number) {
    for (let n = 0; n < COUNT; n++) {
      const left = this.life[n * 2]!;
      if (left <= 0) { this.look[n * 2 + 1] = 0; continue; }
      const mist = this.kind[n] === MIST, i = n * 3, slow = mist ? Math.exp(-1.7 * dt) : 1;
      this.life[n * 2] = left - dt; if (mist) { this.v[i] = WIND[0] + (this.v[i]! - WIND[0]) * slow; this.v[i + 1]! *= slow; this.v[i + 2] = WIND[1] + (this.v[i + 2]! - WIND[1]) * slow; } else this.v[i + 1]! -= 9.8 * dt;
      for (let a = 0; a < 3; a++) this.at[i + a]! += this.v[i + a]! * dt;
      if (this.at[i + 1]! < this.floor[n]!) this.life[n * 2] = 0;
      this.look[n * 2]! += (mist ? 0.75 : 0.3) * dt; this.look[n * 2 + 1] = (mist ? 0.16 : 0.75) * Math.min(1, (left / this.life[n * 2 + 1]!) * 1.6);
    }
    for (const name of ['at', 'look', 'fly']) this.points.geometry.attributes[name]!.needsUpdate = true;
  }
}
/** Streaky white water, fading out to both sides. */
export function foamTexture(noise: Texture) {
  const { data, width: size } = noise.image as { data: Uint8Array; width: number }, c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d')!, picture = x.createImageData(128, 256);
  for (let v = 0; v < 256; v++) for (let u = 0; u < 128; u++) {
    const across = Math.abs(u / 127 - 0.5) * 2, at = (a: number, b: number, k: number) => data[((b % size) * size + (a % size)) * 4 + k]! / 255;
    const cloud = at(u * 3, v, 0) * 0.55 + at(u * 5 + 90, v * 4, 0) * 0.45, edge = Math.max(0, 1 - Math.abs(across - 0.8) * 5), middle = Math.max(0, 1 - across * 1.5);
    const a = Math.min(1, Math.max(0, (cloud - 0.42) * 4)) * Math.min(1, middle * 1.2 + edge + 0.2) * Math.min(1, (1 - across) * 6);
    picture.data.set([240, 250, 255, a * 255], (v * 128 + u) * 4);
  }
  x.putImageData(picture, 0, 0);
  const t = new CanvasTexture(c); t.wrapT = noise.wrapT; return t;
}
