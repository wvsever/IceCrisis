/**
 * A car with four driven wheels on loose and slippery ground. Pure, in fixed steps, the same on a server and in every browser.
 * The body has height, pitch and roll on four springs; each wheel has its own speed, its own load and the grip of the ground under it, so weight that
 * moves forward under braking, a pulled handbrake or a bump in the road turn the car by themselves. It cannot roll over: lean is limited.
 */
import type { Ground } from './ground.ts';

/** What a wheel stands on. */
export interface Surface {
  /** Most force a tyre can give, as a share of its load. */ grip: number;
  /** Slip at which it gives the most: lengthways as a share of the speed, sideways as the tangent of the angle. */ peak: number;
  /** Share of that force that is left when it slides far. */ sliding: number;
  /** What the ground takes from a wheel that rolls through it: share of the load, and more with the speed (for each metre a second). */ drag: number; plough: number;
}
/** With studded tyres. */
export const PACKED: Surface = { grip: 0.78, peak: 0.13, sliding: 0.86, drag: 0.018, plough: 0 };
export const ICE: Surface = { grip: 0.46, peak: 0.09, sliding: 0.72, drag: 0.01, plough: 0 };
export const LOOSE: Surface = { grip: 0.6, peak: 0.24, sliding: 0.97, drag: 0.08, plough: 0.006 };
export const DEEP: Surface = { grip: 0.5, peak: 0.34, sliding: 1, drag: 0.3, plough: 0.026 };
/** Ground between two kinds. */
export function between(a: Surface, b: Surface, k: number): Surface { if (k <= 0) return a; if (k >= 1) return b; const m = (x: number, y: number) => x + (y - x) * k; return { grip: m(a.grip, b.grip), peak: m(a.peak, b.peak), sliding: m(a.sliding, b.sliding), drag: m(a.drag, b.drag), plough: m(a.plough, b.plough) }; }

export interface CarSpec {
  mass: number; /** Against turning round, nodding and leaning, in kg m². */ inertia: { yaw: number; pitch: number; roll: number };
  /** Metres from the middle of the mass: to the front and the rear axle, to a wheel at the side, and down to the ground. */ front: number; rear: number; side: number; high: number;
  wheel: { radius: number; inertia: number };
  /** For each wheel: newtons a metre, newtons for each metre a second, and metres up to the stop and down to its end. */ spring: number; damper: number; up: number; down: number;
  /** Newton metres at the crank for turns a minute. */ torque: readonly (readonly [rpm: number, nm: number])[]; gears: readonly number[]; final: number; reverse: number; idle: number; redline: number;
  /** All wheels together, the share of the front, and the handbrake. */ brakes: number; bias: number; handbrake: number;
  /** Radians of the front wheels, standing and at speed, and the metres a second over which the one becomes the other. At speed it is a little more than the tyres can use: much more, and the front slides, bites and slides again. Against a slide there is always the whole lock. */ lock: number; lockFast: number; lockFade: number; /** How much the wheels turn into a slide by themselves, 0 to 1. Helps whoever steers with keys. */ help: number; /** How far ahead that help looks, in seconds: it meets a slide that is still growing and lets go of one that is ending, so the tail does not swing from side to side. */ lead: number;
  /** Air, for each (m/s)². */ air: number;
}
/** A small four wheel drive rally car. */
export const RALLY_CAR: CarSpec = {
  mass: 1320, inertia: { yaw: 1950, pitch: 1850, roll: 560 }, front: 1.24, rear: 1.3, side: 0.78, high: 0.52, wheel: { radius: 0.32, inertia: 1.5 },
  spring: 36000, damper: 3900, up: 0.15, down: 0.17,
  torque: [[1000, 210], [2500, 400], [3500, 450], [5000, 430], [6500, 340], [7500, 210]], gears: [3.1, 2.15, 1.6, 1.24, 0.98], final: 4.3, reverse: 3.3, idle: 1100, redline: 7000,
  brakes: 6200, bias: 0.58, handbrake: 3600, lock: 0.56, lockFast: 0.08, lockFade: 9, help: 0.55, lead: 0.3, air: 0.62,
};

export interface Wheel { /** Turns, in radians a second. */ spin: number; /** Newtons on the ground. */ load: number; /** Metres pressed in from where it rests, below zero when it hangs. */ press: number; /** Slip over the slip of the most grip: above 1 it slides. */ slip: number; /** Metres a second sideways over the ground, to the right. */ across: number }
export interface Car {
  /** The middle of the mass. */ x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** Forward is (sin yaw, cos yaw). `pitch` lifts the nose, `roll` lowers the right side. */ yaw: number; pitch: number; roll: number; wy: number; wp: number; wr: number;
  /** Radians of the front wheels, above zero to the right. */ steer: number; /** The slide a step ago, in radians. */ slide: number; /** From 1; 0 is neutral at the start, -1 reverse. */ gear: number; rpm: number; /** Seconds until the next gear holds. */ shift: number;
  /** Front left, front right, rear left, rear right. */ wheels: [Wheel, Wheel, Wheel, Wheel];
  /** Seconds in the air, and how hard it came down in the last step, in metres a second. */ air: number; hit: number;
}
/** What the driver does: gas and brake 0 to 1, wheel -1 to 1 (right). Brake drives backwards when the car stands. */
export interface Controls { gas: number; brake: number; wheel: number; hand: boolean }
export const COAST: Controls = { gas: 0, brake: 0, wheel: 0, hand: false };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), G = 9.81;
/** Parts of a step: springs and tyres are too stiff for a sixtieth of a second. */
const PARTS = 4;
/** How far it can lean and nod on the ground it stands on, in radians. */
const MOST = { pitch: 0.7, roll: 0.6 };
/** Front left, front right, rear left, rear right: to the right, and whether in front. */
const PLACES = [[-1, true], [1, true], [-1, false], [1, false]] as const;

export const speedOf = (c: Car) => Math.hypot(c.vx, c.vz);
/** Metres a second straight ahead. */
export const aheadOf = (c: Car) => c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw);
/** The angle between where it points and where it goes, above zero when it goes to the right of its nose. */
export const slideOf = (c: Car) => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), ahead = c.vx * s + c.vz * k, right = c.vz * s - c.vx * k; return Math.hypot(ahead, right) < 1 ? 0 : Math.atan2(right, Math.abs(ahead)); };
/** Where a wheel stands: its place over the ground. */
export function wheelAt(spec: CarSpec, c: Car, n: number) { const [way, fore] = PLACES[n]!, a = way * spec.side, b = fore ? spec.front : -spec.rear, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: c.x - k * a + s * b, z: c.z + s * a + k * b, right: a, ahead: b }; }

/** A car that stands still on the ground. */
export function newCar(spec: CarSpec, ground: Pick<Ground, 'at'>, x: number, z: number, yaw: number): Car {
  const g = ground.at(x, z), s = Math.sin(yaw), k = Math.cos(yaw), rest = (share: number): Wheel => ({ spin: 0, load: spec.mass * G * share, press: 0, slip: 0, across: 0 }), f = spec.rear / (spec.front + spec.rear) / 2, r = 0.5 - f;
  return { x, y: g.y + spec.high, z, vx: 0, vy: 0, vz: 0, yaw, pitch: Math.atan(g.dx * s + g.dz * k), roll: Math.atan(g.dx * k - g.dz * s), wy: 0, wp: 0, wr: 0, steer: 0, slide: 0, gear: 1, rpm: spec.idle, shift: 0, wheels: [rest(f), rest(f), rest(r), rest(r)], air: 0, hit: 0 };
}

/** How far the front wheels turn at a speed, when the car does not slide. */
export const lockAt = (spec: CarSpec, speed: number) => spec.lockFast + (spec.lock - spec.lockFast) * Math.exp(-speed / spec.lockFade);

function pull(spec: CarSpec, rpm: number) { const t = spec.torque; if (rpm >= spec.redline + 400) return 0; let n = 1; while (n < t.length - 1 && rpm > t[n]![0]) n++; const [a, p] = t[n - 1]!, [b, q] = t[n]!; return p + (q - p) * clamp((rpm - a) / (b - a), 0, 1); }
/** Share of the most grip for a slip that is counted in peaks. It rises fast, and beyond the peak falls slowly to what sliding leaves. */
const bite = (slip: number, left: number) => (slip < 1 ? slip * (2 - slip) : left + (1 - left) * Math.exp(-(slip - 1) * 0.9));

/** One step of `dt` seconds. `surface` says what lies under a wheel. Changes the car. */
export function drive(spec: CarSpec, c: Car, controls: Controls, ground: Pick<Ground, 'at'>, surface: (x: number, z: number) => Surface, dt: number) {
  const { wheels } = c, { radius, inertia } = spec.wheel, gas0 = clamp(controls.gas, 0, 1), brake0 = clamp(controls.brake, 0, 1), turned = clamp(controls.wheel, -1, 1), ahead0 = aheadOf(c), flat = speedOf(c);
  // Backwards, gas and brake change places.
  const back = c.gear < 0 ? !(gas0 > 0 && ahead0 > -1) : brake0 > 0 && gas0 === 0 && ahead0 < 0.6;
  if (back !== c.gear < 0) { c.gear = back ? -1 : 1; c.shift = 0; }
  const gas = back ? brake0 : gas0, brake = back ? gas0 : brake0;

  // The help lets go for the handbrake, and while the driver steers on into a turn with the tail far out: then the slide is meant. Centred, it catches.
  const slide = ahead0 > 4 ? slideOf(c) : 0, far = clamp((Math.abs(slide) - 0.12) / 0.2, 0, 1), meant = slide * turned < 0 ? far * Math.abs(turned) : 0, help = controls.hand ? 0 : spec.help * (1 - 0.6 * meant), against = slide * turned > 0 ? Math.abs(slide) * (1 - help) : 0;
  const most = controls.hand ? Math.max(0.3, lockAt(spec, flat)) : lockAt(spec, flat), into = clamp(slide + clamp((slide - c.slide) / dt, -3, 3) * spec.lead, -0.6, 0.6) * help, want = clamp(turned * (most + against) + into, -spec.lock, spec.lock);
  c.slide = slide; c.steer += clamp(want - c.steer, -3.4 * dt, 3.4 * dt);

  // ---- Engine and gears ----
  const turns = wheels.reduce((sum, w) => sum + w.spin, 0) / 4, ratio = (back ? -spec.reverse : spec.gears[c.gear - 1]!) * spec.final;
  const own = Math.max(0, turns * ratio * (30 / Math.PI)), slipping = Math.max(own, spec.idle + gas * (back || c.gear === 1 ? 2600 : 600)); c.rpm += (Math.min(slipping, spec.redline + 300) - c.rpm) * Math.min(1, 14 * dt);
  c.shift = Math.max(0, c.shift - dt);
  // By the speed over the ground as well, or wheels that spin on ice would go through all gears.
  if (!back && !c.shift && c.air < 0.1) { const real = (Math.max(0, ahead0) / radius) * ratio * (30 / Math.PI), next = spec.gears[c.gear], lower = spec.gears[c.gear - 2]; if (next && own > spec.redline * 0.95 && real > spec.redline * 0.55) { c.gear++; c.shift = 0.12; } else if (lower && own < 3300 && real * (lower / spec.gears[c.gear - 1]!) < spec.redline * 0.78) { c.gear--; c.shift = 0.1; } }
  const crank = c.shift ? 0 : gas > 0 ? pull(spec, Math.max(c.rpm, spec.idle)) * gas : -Math.min(60, own * 0.012), torque = (crank * ratio * 0.88) / 4;

  const h = dt / PARTS; c.hit = 0; const flew = c.air;
  const places = PLACES.map(([, fore]) => fore);
  for (let part = 0; part < PARTS; part++) {
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw); let fx = 0, fy = -spec.mass * G, fz = 0, my = 0, mp = 0, mr = 0, stands = 0;
    for (let n = 0; n < 4; n++) {
      const w = wheels[n]!, fore = places[n]!, { x, z, right: a, ahead: b } = wheelAt(spec, c, n), g = ground.at(x, z);
      // ---- Spring ----
      const vx = c.vx + c.wy * (k * b + s * a), vz = c.vz + c.wy * (-s * b + k * a), press = g.y - (c.y + b * Math.sin(c.pitch) - a * Math.sin(c.roll) - spec.high), rate = g.dx * vx + g.dz * vz - (c.vy + b * c.wp - a * c.wr);
      w.press = Math.max(-spec.down, press); const share = (fore ? spec.rear : spec.front) / (spec.front + spec.rear) / 2, rest = spec.mass * G * share;
      let load = press <= -spec.down ? 0 : rest + spec.spring * press + spec.damper * rate + (press > spec.up ? (press - spec.up) * 210000 + Math.max(0, rate) * 5200 : 0); load = clamp(load, 0, spec.mass * G * 5); w.load = load;
      if (!load) { const free = torque * h; w.spin += free / inertia; if (brake > 0.1) w.spin *= 1 - Math.min(1, 9 * h * brake); if (controls.hand && !fore) w.spin = 0; w.slip = 0; w.across = 0; continue; }
      stands++; fy += load; fx -= load * g.dx; fz -= load * g.dz; mp += load * b; mr -= load * a;
      // ---- Tyre ----
      const on = surface(x, z), yaw = c.yaw - (fore ? c.steer : 0), ws = Math.sin(yaw), wk = Math.cos(yaw), along = vx * ws + vz * wk, across = vz * ws - vx * wk, pace = Math.max(Math.abs(along), 2.5), sy = across / (Math.abs(along) + 1.4) / on.peak, full = on.grip * load;
      // The load counts less the more of it there is, so a car that leans on two wheels holds worse.
      const most = full * (1 - 0.06 * clamp(load / rest - 1, -0.5, 2));
      const sx = (w.spin * radius - along) / pace / on.peak, slip = Math.hypot(sx, sy), give = slip > 1e-6 ? (bite(slip, on.sliding) * most) / slip : 2 * most;
      // The speed of a wheel follows its tyre so quickly that it is solved for the end of the step.
      const stop = brake * spec.brakes * (fore ? spec.bias : 1 - spec.bias) / 2 + (controls.hand && !fore ? spec.handbrake / 2 : 0), stiff = (give / (pace * on.peak)) * radius * radius, heavy = inertia + h * stiff;
      let spin = w.spin + (h * (torque - give * sx * radius)) / heavy; const less = (h * stop) / heavy; spin = Math.abs(spin) <= less ? 0 : spin - Math.sign(spin) * less; w.spin = spin;
      const later = (spin * radius - along) / pace / on.peak, still = Math.hypot(later, sy), held = still > 1e-6 ? (bite(still, on.sliding) * most) / still : 2 * most, roll = load * (on.drag + on.plough * Math.hypot(along, across)) * clamp(along / 1.5, -1, 1);
      // Snow that is ploughed aside also holds against sliding sideways.
      const fa = held * later - roll, fs = -held * sy - load * on.plough * Math.abs(across) * clamp(across / 1.5, -1, 1); w.slip = still; w.across = across;
      const px = ws * fa - wk * fs, pz = wk * fa + ws * fs; fx += px; fz += pz;
      // Around the middle: forward and right in the axes of the car.
      const f = px * s + pz * k, r = pz * s - px * k; my += f * a - r * b; mp += f * spec.high * 0.8; mr -= r * spec.high * 0.8;
    }
    const wind = spec.air * Math.hypot(c.vx, c.vz); fx -= wind * c.vx; fz -= wind * c.vz;
    const { yaw: iy, pitch: ip, roll: ir } = spec.inertia, fell = -c.vy; c.vx += (fx / spec.mass) * h; c.vy += (fy / spec.mass) * h; c.vz += (fz / spec.mass) * h; c.wy += (my / iy) * h; c.wp += (mp / ip) * h; c.wr += (mr / ir) * h;
    if (!stands) { const calm = Math.exp(-0.6 * h); c.wp *= calm; c.wr *= calm; c.wy *= calm; c.air += h; } else { if (c.air > 0.12) c.hit = Math.max(c.hit, fell); if (stands > 1) c.air = 0; }
    c.x += c.vx * h; c.y += c.vy * h; c.z += c.vz * h; c.yaw += c.wy * h; c.pitch += c.wp * h; c.roll += c.wr * h;
    if (Math.abs(c.pitch) > MOST.pitch) { c.pitch = Math.sign(c.pitch) * MOST.pitch; c.wp *= -0.1; } if (Math.abs(c.roll) > MOST.roll) { c.roll = Math.sign(c.roll) * MOST.roll; c.wr *= -0.1; }
    // ---- Shafts ---- The two wheels of an axle, and the two axles, pull each other along. The handbrake lets go of the rear axle.
    const axle = 1 - Math.exp(-16 * h), shaft = controls.hand ? 0 : 1 - Math.exp(-10 * h), [fl, fr, rl, rr] = wheels;
    for (const [p, q] of [[fl, fr], [rl, rr]] as const) { const m = (p.spin + q.spin) / 2; p.spin += (m - p.spin) * axle; q.spin += (m - q.spin) * axle; }
    const mf = (fl.spin + fr.spin) / 2, mb = (rl.spin + rr.spin) / 2, d = ((mb - mf) / 2) * shaft; fl.spin += d; fr.spin += d; rl.spin -= d; rr.spin -= d;
  }
  // Standing still is standing still.
  if (!gas && flat < 0.25 && !c.air && !flew) { const calm = brake || controls.hand ? 0.5 : 0.96; c.vx *= calm; c.vz *= calm; c.wy *= calm; }
}
