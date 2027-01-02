/** The spray of this game: the drops of the engine in the light of the course, and what a boat throws up. */
import { CanvasTexture, type Texture } from 'three';
import { float } from 'three/tsl';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { Spray as EngineSpray } from '../../../../arctic-engine/water/spray.ts';
import type { Course } from '../sim/track.ts';
import { shownOf } from '../../../../arctic-engine/picture/film.ts';
import { DROP, MIST, SHEET, WIND } from './jets.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import { SEA_TIME } from './ocean.ts';
import { litDrop, SHADE } from '../../../../arctic-engine/effects/particles.ts';
import { pictureOf } from '../../../../arctic-engine/picture/picture.ts';
import { SLOPES } from './slopes.ts';
import type { Still } from '../../../../arctic-engine/light/still.ts';
import { swell } from './swell.ts';

/** Beyond this many metres from the eye the spray of a boat is too small to see. */
const FAR = 100;
/** What a boat does that throws up water. */
export interface Stir { x: number; y: number; z: number; yaw: number; vx: number; vz: number; speed: number; /** Speed sideways, in a drift. */ slip: number; /** Power of the boost, 0 to 1. */ boost: number }

export class Spray extends EngineSpray {
  private course: Course | null = null; private renderer: WebGPURenderer | null = null;
  constructor() {
    super({
      wind: WIND, time: SEA_TIME, torn: SLOPES, lit: litDrop, shade: SHADE, shown: (light) => shownOf(light).mul(NOW.air) as Node<'vec3'>,
      waves: (p) => (swell(p, float(9)) as unknown as Node<'vec3'>).x as Node<'float'>, behind: () => this.renderer && pictureOf(this.renderer)?.before(), reveals: (ahead) => { const p = this.renderer && pictureOf(this.renderer); return p?.over ? p.reveals(ahead) : null; },
    });
    // A course on land has no water that could take the drops, and between banks an open sea reaches only so far.
    this.open = (x, z) => { const c = this.course; return c?.rules ? -1 : c?.sea ? c.open?.(x, z) ?? 1 : 0; };
  }
  /** Goes to a course, once there is something to draw with. */
  enter(renderer: WebGPURenderer, still: Still, webgpu: boolean, course: Course) { this.course = course; this.renderer = renderer; this.under(renderer, webgpu, { map: still.shadows.depthTexture!, matrix: still.aim(renderer)[0], high: 0.75 }, course.sea); }
  /**
   * A boat that comes down on the water from `high` metres. The hull pushes the water out to both sides, low and wide, and it flies along with the boat.
   * So it stands beside the boat as two wings, and neither hides the boat nor flies into the camera behind it.
   */
  land(x: number, z: number, yaw: number, vx: number, vz: number, high: number) {
    const s = Math.sin(yaw), c = Math.cos(yaw), hard = Math.min(high, 3), y = this.level(x, z), out = 3 + hard * 1.9,
      wing = { x: x + s * 0.9, y: y + 0.05, z: z + c * 0.9, floor: y, mx: vx, mz: vz, carry: 0.84, ax: -s * 2.6, az: -c * 2.6, ox: -c * out, oz: s * out, apart: 1.3, wide: 0.2 };
    this.jet({ ...wing, kind: DROP, count: 90 + hard * 420, up: 1.7 + hard * 0.95, loose: 1.3, size: 0.036, life: 0.65 + hard * 0.16 });
    this.jet({ ...wing, kind: SHEET, count: 5 + hard * 9, up: 1 + hard * 0.7, loose: 0.7, size: 0.17 + hard * 0.05, life: 0.34 + hard * 0.05 });
    this.jet({ ...wing, kind: MIST, count: hard * 3, up: 0.6 + hard * 0.3, carry: 0.55, loose: 0.7, size: 0.45 + hard * 0.1, life: 1.3 });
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
