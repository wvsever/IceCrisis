import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { Pose } from '../net/pilot.ts';
import { waterAt, type Fall } from '../sim/calving.ts';
import { boostPower, COUNTDOWN, RATE, speedOf, type Boat } from '../sim/race.ts';
import type { Course } from '../sim/track.ts';
import type { Presence } from './see-through.ts';

/** A boat that may be in the way. */
export interface Other { x: number; z: number; yaw: number; there: Presence }
export interface Scene {
  course: Course; pose: Pose; boat: Boat; /** How high the waves carry the boat. */ lift: number; others: readonly Other[]; falls: readonly Fall[];
  /** Ticks of the race with their fractions, below zero in the countdown. */ tick: number;
  /** Your own boat has finished. */ finished: boolean; /** The results stand on the left of the picture. */ results: boolean;
  /** Over snow the landscape has a camera of its own, that knows the hills. */ snow: { chase(camera: PerspectiveCamera, p: Pose, heading: number, speed: number, seconds: number, fresh: boolean, shake: Vector3): void } | null;
}
const { damp, clamp, lerp, smoothstep, smootherstep } = MathUtils, HALF = 2.3;
/** Someone who asks for less motion gets a camera that only follows. */
const still = matchMedia('(prefers-reduced-motion: reduce)');
/** Seconds that the flight to the start takes. It lies within the countdown and ends well before the start. */
const FLIGHT = 2.7;

/** How close two lines on the water come to each other, and where on the first one, 0 to 1. Good to a few centimetres, which is enough here. */
function between(ax: number, az: number, bx: number, bz: number, o: Other) {
  let least = 1e9, at = 0; const s = Math.sin(o.yaw), c = Math.cos(o.yaw), dx = bx - ax, dz = bz - az, long = dx * dx + dz * dz || 1;
  for (let k = -HALF; k <= HALF; k += HALF / 4) { const x = o.x + s * k, z = o.z + c * k, u = clamp(((x - ax) * dx + (z - az) * dz) / long, 0, 1), d = Math.hypot(ax + dx * u - x, az + dz * u - z); if (d < least) { least = d; at = u; } }
  return { least, at };
}

/** Whether the camera sees your boat past another one, 0 to 1. The line ends at your stern, so a boat beside yours is not in the way. */
function clearOf(eye: Vector3, p: Pose, s: number, c: number, o: Other) { const { least, at } = between(eye.x, eye.z, p.x - s * HALF, p.z - c * HALF, o); return at < 0.93 ? smoothstep(least, 1.3, 2.7) : 1; }

/** The camera behind a boat. All its movements depend on time alone, not on how many pictures there are. */
export class RaceCamera {
  /** The way it looks, which is where the shadows are needed. */ heading = 0;
  private fresh = true; private time = 0;
  private high = 0; private rise = 0; private above = 0; private wet = 0; private sway = 0; private over = 0; private power = 0; private fast = 0;
  private jolt = 0; private landed = -9; private fell = 0; private round = 0; private turn = 0; private way = 1; private aside = 0;
  private readonly eye = new Vector3(); private readonly aim = new Vector3(); private readonly from = new Vector3(); private readonly to = new Vector3();
  private readonly camera: PerspectiveCamera;
  constructor(camera: PerspectiveCamera) { this.camera = camera; }

  /** The next picture is of another boat or another race. */
  cut() { this.fresh = true; }
  /** Shakes it, 0 to 1. */
  shake(power: number) { this.jolt = Math.max(this.jolt, Math.min(1, power)); }
  /** Your boat came down from this many metres. Boats hop off waves all the time, so only a real jump is felt, and not twice in a row. */
  land(high: number) { this.shake((high - 0.5) * 0.25); if (high > 0.9 && this.time - this.landed > 1.5) { this.landed = this.time; this.fell = Math.min(0.35, (high - 0.6) * 0.2); } }
  /** Goes to a height softly, without a kink and without swinging past it. The same however long the steps are. */
  private climb(to: number, seconds: number) { const pace = 5, off = this.high - to, k = (this.rise + pace * off) * seconds, e = Math.exp(-pace * seconds); this.rise = (this.rise - pace * k) * e; this.high = to + (off + k) * e; }

  follow({ course, pose: p, boat, lift, others, falls, tick, finished, results, snow }: Scene, seconds: number) {
    const { eye, aim, camera } = this, quiet = still.matches, speed = speedOf(boat), ahead = boat.vx * Math.sin(p.yaw) + boat.vz * Math.cos(p.yaw); this.time += seconds;
    const jumped = this.fresh, height = lift + p.y;
    if (this.fresh) { this.fresh = false; this.heading = p.yaw; this.high = height; this.rise = this.above = this.wet = this.sway = this.over = this.round = this.turn = this.aside = this.jolt = 0; this.power = boostPower(boat); this.fast = clamp(speed / 30, 0, 1); this.landed = -9; }
    // In a drift it looks more along the way the boat goes than along the boat.
    const slip = speed > 6 && ahead > 0 ? wrap(p.yaw - Math.atan2(boat.vx, boat.vz)) : 0;
    this.heading += wrap(p.yaw - slip * 0.6 - this.heading) * (1 - Math.exp(-5.5 * seconds));
    this.power = damp(this.power, boostPower(boat), 3, seconds); this.fast = damp(this.fast, clamp(speed / 30, 0, 1), 3, seconds);
    if (snow) {
      this.jolt = Math.max(0, this.jolt - seconds * 1.6); const much = quiet ? 0 : this.jolt * 0.12;
      snow.chase(camera, p, this.heading, speed, seconds, jumped, aim.set(Math.sin(this.time * 47) * much, Math.sin(this.time * 61) * much, 0)); return this.open(58 + clamp(speed / 30, 0, 1) * (quiet ? 7 : 13) + (quiet ? 0 : boostPower(boat) * 12), seconds);
    }
    this.sway = damp(this.sway, clamp(boat.spin * 0.8, -1, 1) * this.fast, 3, seconds);
    // The boat hops from wave to wave; the camera goes along with the long ones and evens out the rest.
    this.climb(height, seconds);

    const s = Math.sin(this.heading), c = Math.cos(this.heading), life = quiet ? 0 : 1, up = this.high * 0.8;
    // Low and further back when it is fast, and it swings out a little in a bend.
    const back = 7.4 + speed * 0.045 + this.power * 0.5 * life, side = this.sway * 0.6 * life;
    eye.set(p.x - s * back - c * side, 3.5 + up - (this.fast * 0.25 + this.power * 0.15) * life, p.z - c * back + s * side); aim.set(p.x + s * 5, 1.15 + up, p.z + c * 5);

    // The camera looks over a boat that comes between.
    let blocked = 0; for (const o of others) blocked = Math.max(blocked, 1 - clearOf(eye, p, s, c, o));
    this.over = damp(this.over, blocked, 2.2, seconds); eye.y += this.over * 0.9 * life; aim.y += this.over * 0.2 * life;

    // Down with the boat when it lands, and never quite still on the waves.
    const t = (this.time - this.landed) / 0.24, dip = this.fell * t * t * Math.exp(2 - 2 * t) * life, chop = (this.wet = damp(this.wet, p.y < 0.05 ? this.fast : 0, 4, seconds)) * life;
    eye.y += Math.sin(this.time * 7.9) * Math.sin(this.time * 3.1) * 0.035 * chop - dip; aim.y -= dip * 0.4;
    this.jolt = Math.max(0, this.jolt - seconds * 1.6); eye.y += Math.sin(this.time * 61) * this.jolt * 0.12 * life; eye.x += Math.sin(this.time * 47) * this.jolt * 0.12 * life;

    // After the finish it goes slowly around the boat, on the side where there is water.
    if (finished && !this.round) this.way = boat.side > 0 ? -1 : 1;
    this.round = damp(this.round, finished ? 1 : 0, 1.1, seconds); if (finished) this.turn = Math.min(2.3, this.turn + seconds * 0.24 * this.round);
    if (this.round > 0.001) {
      const a = quiet ? 0.6 * this.round : this.turn, far = lerp(back, 8.6, this.round), along = -Math.cos(a) * far, out = Math.sin(a) * far * this.way;
      eye.x = lerp(eye.x, p.x + s * along - c * out, this.round); eye.z = lerp(eye.z, p.z + c * along + s * out, this.round); eye.y = lerp(eye.y, 2.9 + up, this.round);
      aim.x = lerp(aim.x, p.x, this.round); aim.z = lerp(aim.z, p.z, this.round);
    }
    // Beside the results, not behind them.
    this.aside = damp(this.aside, results && innerWidth > 760 ? 1 : 0, 1.6, seconds);
    if (this.aside > 0.001) { const x = aim.x - eye.x, z = aim.z - eye.z, k = (3.8 * this.aside) / Math.hypot(x, z); aim.x += z * k; aim.z -= x * k; }

    // Over the water between it and the boat, which is also where it will be in a moment. So it rises before a crest comes, and sinks slowly behind it.
    let water = -1e9; for (const k of [0, 0.3, 0.6]) water = Math.max(water, waterAt(falls, lerp(eye.x, p.x, k), lerp(eye.z, p.z, k), 9) + 1.7 - k * 0.8);
    const lack = Math.max(0, water - eye.y); this.above = damp(this.above, lack, lack > this.above ? 6 : 1.5, seconds);
    eye.y = Math.max(eye.y + this.above, waterAt(falls, eye.x, eye.z, 9) + 1.1);
    const flown = (tick + COUNTDOWN) / RATE / FLIGHT;
    if (flown < 1 && !quiet) this.fly(course, boat, smootherstep(flown, 0, 1));
    // Such a boat also gives way itself, and so does one that comes close to the camera. From high above nobody is in the way.
    const high = smoothstep(eye.y, 6, 12);
    for (const o of others) {
      const near = between(eye.x, eye.z, eye.x + s * 0.5, eye.z + c * 0.5, o).least, seen = Math.min(lerp(0.16, 1, clearOf(eye, p, s, c, o)), smoothstep(near, 2, 5.6));
      o.there.value = damp(o.there.value, lerp(seen, 1, high), 8, seconds);
    }
    camera.position.copy(eye); camera.lookAt(aim); if (life) camera.rotateZ(this.sway * 0.022 * (1 - this.round));
    this.open(58 + this.fast * (quiet ? 7 : 13) + this.power * 12 * life, seconds);
  }
  /** Widens or narrows what it sees. */
  private open(to: number, seconds: number) {
    const { camera } = this, fov = damp(camera.fov, to, 4, seconds); if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  /** From high behind the grid, along the course, down to its place behind the boat: `k` from 0 to 1. */
  private fly(course: Course, boat: Boat, k: number) {
    const { eye, aim, from, to } = this, start = course.pointAt(boat.progress - 58, 0), far = course.pointAt(70, 0), s = Math.sin(this.heading), c = Math.cos(this.heading);
    from.set(start.x, 27, start.z); to.set(eye.x - s * 12, eye.y + 9, eye.z - c * 12);
    // Two straight ways joined into a bend.
    from.lerp(to, k); to.lerp(eye, k); eye.copy(from.lerp(to, k));
    aim.set(lerp(far.x, aim.x, k), lerp(3, aim.y, k), lerp(far.z, aim.z, k));
  }
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
