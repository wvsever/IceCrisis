/**
 * A car with four driven wheels on loose and slippery ground. Pure, in fixed steps, the same on a server and in every browser.
 * The body has height, pitch and roll on four springs; each wheel has its own speed, its own load and the grip of the ground under it, so weight that
 * moves forward under braking, a pulled handbrake or a bump in the road turn the car by themselves. It can roll over, as often as it has the speed for: the body
 * touches the ground at a few points of its shell. It cannot go over its nose: nodding is limited.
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
/** Cold, dry and bare, still on studs. */
export const ASPHALT: Surface = { grip: 0.95, peak: 0.1, sliding: 0.84, drag: 0.013, plough: 0 };
export const LOOSE: Surface = { grip: 0.6, peak: 0.24, sliding: 0.97, drag: 0.08, plough: 0.006 };
export const DEEP: Surface = { grip: 0.5, peak: 0.34, sliding: 1, drag: 0.3, plough: 0.026 };
/** Ground between two kinds. */
export function between(a: Surface, b: Surface, k: number): Surface { if (k <= 0) return a; if (k >= 1) return b; const m = (x: number, y: number) => x + (y - x) * k; return { grip: m(a.grip, b.grip), peak: m(a.peak, b.peak), sliding: m(a.sliding, b.sliding), drag: m(a.drag, b.drag), plough: m(a.plough, b.plough) }; }

export interface CarSpec {
  mass: number; /** Against turning round, nodding and leaning, in kg m². */ inertia: { yaw: number; pitch: number; roll: number };
  /** Metres from the middle of the mass: to the front and the rear axle, to a wheel at the side, and down to the ground. */ front: number; rear: number; side: number; high: number;
  wheel: { radius: number; inertia: number }; /** Its outline from above: half its width, and from the middle of the mass back to its tail (below zero) and on to its nose. */ body: { half: number; tail: number; nose: number };
  /** For each wheel: newtons a metre, newtons for each metre a second, and metres up to the stop and down to its end. */ spring: number; damper: number; up: number; down: number;
  /** Newton metres at the crank for turns a minute. */ torque: readonly (readonly [rpm: number, nm: number])[]; gears: readonly number[]; final: number; reverse: number; idle: number; redline: number; /** Share of the torque that goes to the rear wheels; half without it. The farther from half, the looser the two axles are coupled. */ rearward?: number;
  /** All wheels together, the share of the front, and the handbrake. */ brakes: number; bias: number; handbrake: number;
  /** Radians of the front wheels, standing and at speed, and the metres a second over which the one becomes the other. At speed it is a little more than the tyres can use: much more, and the front slides, bites and slides again. Against a slide there is always the whole lock. */ lock: number; lockFast: number; lockFade: number; /** How much the wheels turn into a slide by themselves, 0 to 1. Helps whoever steers with keys. */ help: number; /** How far ahead that help looks, in seconds: it meets a slide that is still growing and lets go of one that is ending, so the tail does not swing from side to side. */ lead: number;
  /** For a car that is meant to go round in circles: as long as the driver steers on into a slide, the front wheels hold the tail out at `out` radians (for the whole wheel), by `gain` for each radian off it and `calm` for each radian a second. On the gas it then also goes round in a circle: a hand that no real car has, never stronger than `most` in metres a second squared, turns and hurries it towards `pace` metres a second on a circle of `radius` metres, which is wider the less the wheel is turned. Without `drift` a slide is all the driver's. */ drift?: { out: number; gain: number; calm: number; radius: number; pace: number; most: number };
  /** How much better the tyres hold sideways than lengthways: 1 without it. */ corner?: number;
  /** Turns the nose in as soon as the wheel is turned, and not only when the front tyres have pulled it round: `gain` for each radian a second that it turns too slowly, up to `most` of the yaw rate of the sharpest bend that the grip allows. It lets go as the tail comes out to `out` radians, so it never spins the car. */ nimble?: { gain: number; most: number; out: number };
  /** Air, for each (m/s)². */ air: number;
  /** Points of the body that can touch the ground, from the middle of the mass: to the right, ahead and up. The first `low` of them lie lowest when it stands on its wheels. */ shell: readonly (readonly [right: number, ahead: number, up: number])[]; low: number;
}
/** A small four wheel drive rally car. */
export const RALLY_CAR: CarSpec = {
  mass: 1320, inertia: { yaw: 1950, pitch: 1850, roll: 560 }, front: 1.24, rear: 1.3, side: 0.78, high: 0.52, wheel: { radius: 0.32, inertia: 1.5 }, body: { half: 0.88, tail: -1.93, nose: 1.98 },
  spring: 36000, damper: 3900, up: 0.15, down: 0.17,
  torque: [[1000, 210], [2500, 400], [3500, 450], [5000, 430], [6500, 340], [7500, 210]], gears: [3.1, 2.15, 1.6, 1.24, 0.98], final: 4.3, reverse: 3.3, idle: 1100, redline: 7000,
  brakes: 6200, bias: 0.58, handbrake: 3600, lock: 0.56, lockFast: 0.09, lockFade: 9, help: 0.55, lead: 0.3, corner: 1.35, nimble: { gain: 8, most: 1.05, out: 0.2 }, air: 0.62,
  shell: [[-0.7, 1.95, -0.22], [0.7, 1.95, -0.22], [-0.7, -1.9, -0.22], [0.7, -1.9, -0.22], [-0.84, 0, -0.27], [0.84, 0, -0.27], [-0.88, 1.2, 0.25], [0.88, 1.2, 0.25], [-0.88, -1.2, 0.3], [0.88, -1.2, 0.3], [-0.58, 0.1, 0.87], [0.58, 0.1, 0.87], [-0.58, -1.25, 0.87], [0.58, -1.25, 0.87]], low: 6,
};

/** A heavy pickup on wide winter tyres, for a yard and not for a road: most of its torque goes to the rear wheels and the front wheels turn far, so it goes round on its throttle. */
export const PICKUP: CarSpec = {
  mass: 2350, inertia: { yaw: 4700, pitch: 4600, roll: 1350 }, front: 1.62, rear: 1.78, side: 0.87, high: 0.78, wheel: { radius: 0.43, inertia: 3.4 }, body: { half: 1.02, tail: -2.86, nose: 2.62 },
  spring: 56000, damper: 6000, up: 0.2, down: 0.24,
  torque: [[900, 420], [1800, 680], [3500, 720], [5000, 660], [6200, 520], [6900, 330]], gears: [3.4, 2.1, 1.5, 1.14, 0.9], final: 3.9, reverse: 3.2, idle: 850, redline: 6400, rearward: 0.86,
  brakes: 11500, bias: 0.6, handbrake: 7600, lock: 0.66, lockFast: 0.2, lockFade: 11, help: 0.4, lead: 0.25, drift: { out: 0.75, gain: 1.6, calm: 0.35, radius: 5.2, pace: 6.2, most: 6 }, air: 1.1,
  shell: [[-0.85, 2.56, -0.24], [0.85, 2.56, -0.24], [-0.85, -2.8, -0.2], [0.85, -2.8, -0.2], [-0.95, 0, -0.34], [0.95, 0, -0.34], [-1, 1.6, 0.34], [1, 1.6, 0.34], [-1, -1.8, 0.38], [1, -1.8, 0.38], [-0.7, 0.45, 1.14], [0.7, 0.45, 1.14], [-0.7, -0.95, 1.14], [0.7, -0.95, 1.14]], low: 6,
};

export interface Wheel { /** Turns, in radians a second. */ spin: number; /** Newtons on the ground. */ load: number; /** Metres pressed in from where it rests, below zero when it hangs. */ press: number; /** Slip over the slip of the most grip: above 1 it slides. */ slip: number; /** Metres a second sideways over the ground, to the right. */ across: number }
/** What is broken, and stays so. */
export interface Harm { /** Share of its power that the engine has lost. */ engine: number; /** Radians by which the front wheels stand askew, above zero to the right: the car pulls to that side. */ bent: number; /** How battered it looks, 0 to 1. */ body: number }
export interface Car {
  /** The middle of the mass. */ x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** Forward is (sin yaw, cos yaw). `pitch` lifts the nose, `roll` lowers the right side. */ yaw: number; pitch: number; roll: number; wy: number; wp: number; wr: number;
  /** Radians of the front wheels, above zero to the right. */ steer: number; /** The slide a step ago, in radians. */ slide: number; /** From 1; 0 is neutral at the start, -1 reverse. */ gear: number; rpm: number; /** Seconds until the next gear holds. */ shift: number;
  /** Front left, front right, rear left, rear right. */ wheels: [Wheel, Wheel, Wheel, Wheel];
  /** Seconds in the air, and how hard it came down in the last step, in metres a second: on its wheels, and on its body. */ air: number; hit: number; bang: number; harm: Harm;
}
/** What the driver does: gas and brake 0 to 1, wheel -1 to 1 (right). Brake drives backwards when the car stands. */
export interface Controls { gas: number; brake: number; wheel: number; hand: boolean }
export const COAST: Controls = { gas: 0, brake: 0, wheel: 0, hand: false };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), G = 9.81;
/** Parts of a step: springs and tyres are too stiff for a sixtieth of a second. */
const PARTS = 4;
/** How far it can nod, in radians. */
const NOD = 1.1;
/** Snow and ice under the body: newtons a metre, newtons for each metre a second, and how much it holds. */
const UNDER = { spring: 42000, damper: 3600, grip: 0.4 };
/** The most that can break. */
export const WORST = { engine: 0.6, bent: 0.035 };
/** Front left, front right, rear left, rear right: to the right, and whether in front. */
const PLACES = [[-1, true], [1, true], [-1, false], [1, false]] as const;

export const speedOf = (c: Car) => Math.hypot(c.vx, c.vz);
/** Metres a second straight ahead. */
export const aheadOf = (c: Car) => c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw);
/** The angle between where it points and where it goes, above zero when it goes to the right of its nose. */
export const slideOf = (c: Car) => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), ahead = c.vx * s + c.vz * k, right = c.vz * s - c.vx * k; return Math.hypot(ahead, right) < 1 ? 0 : Math.atan2(right, Math.abs(ahead)); };
/** How upright it is: 1 on its wheels, 0 on its side, -1 on its roof. */
export const uprightOf = (c: Car) => Math.cos(c.roll) * Math.cos(c.pitch);
/** Something struck the body at `hard` metres a second, so far to the right of the middle and ahead of it. A tap leaves only a scratch. In front are the engine and the steering. */
export function harmed(c: Car, hard: number, right: number, ahead: number) {
  const { harm } = c; harm.body = Math.min(1, harm.body + Math.max(0, hard - 0.5) * 0.035); if (ahead < 0.9) return;
  harm.engine = Math.min(WORST.engine, harm.engine + Math.max(0, hard - 5) * 0.02); if (Math.abs(right) > 0.35) harm.bent = clamp(harm.bent - Math.sign(right) * Math.max(0, hard - 2.5) * 0.0035, -WORST.bent, WORST.bent);
}
/** Where a wheel stands: its place over the ground. */
export function wheelAt(spec: CarSpec, c: Car, n: number) { const [way, fore] = PLACES[n]!, a = way * spec.side, b = fore ? spec.front : -spec.rear, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: c.x - k * a + s * b, z: c.z + s * a + k * b, right: a, ahead: b }; }

/** A car that stands still on the ground. */
export function newCar(spec: CarSpec, ground: Pick<Ground, 'at'>, x: number, z: number, yaw: number): Car {
  const g = ground.at(x, z), s = Math.sin(yaw), k = Math.cos(yaw), rest = (share: number): Wheel => ({ spin: 0, load: spec.mass * G * share, press: 0, slip: 0, across: 0 }), f = spec.rear / (spec.front + spec.rear) / 2, r = 0.5 - f;
  return { x, y: g.y + spec.high, z, vx: 0, vy: 0, vz: 0, yaw, pitch: Math.atan(g.dx * s + g.dz * k), roll: Math.atan(g.dx * k - g.dz * s), wy: 0, wp: 0, wr: 0, steer: 0, slide: 0, gear: 1, rpm: spec.idle, shift: 0, wheels: [rest(f), rest(f), rest(r), rest(r)], air: 0, hit: 0, bang: 0, harm: { engine: 0, bent: 0, body: 0 } };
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
  const slide = ahead0 > (spec.drift ? 1.5 : 4) ? slideOf(c) : 0, far = clamp((Math.abs(slide) - 0.12) / 0.2, 0, 1), meant = slide * turned < 0 ? far * Math.abs(turned) : 0, help = controls.hand ? 0 : spec.help * (1 - 0.6 * meant), against = slide * turned > 0 ? Math.abs(slide) * (1 - help) : 0;
  const most = controls.hand ? Math.max(0.3, lockAt(spec, flat)) : lockAt(spec, flat), into = clamp(slide + clamp((slide - c.slide) / dt, -3, 3) * spec.lead, -0.6, 0.6) * help, want = clamp(turned * (most + against) + into + c.harm.bent, -spec.lock, spec.lock);
  const { drift } = spec, round = -Math.sign(turned) * slide, held = drift && turned && ahead0 > 1.5 && !controls.hand ? clamp((round - 0.12) / 0.2, 0, 1) : 0, kept = drift ? clamp(Math.sign(turned) * (drift.gain * (drift.out * Math.abs(turned) - round) + drift.calm * (Math.sign(turned) * (slide - c.slide)) / dt), -spec.lock, spec.lock) : 0;
  c.slide = slide; const aim = want + (kept - want) * held; c.steer += clamp(aim - c.steer, -3.4 * dt, 3.4 * dt);

  // ---- Engine and gears ----
  const turns = wheels.reduce((sum, w) => sum + w.spin, 0) / 4, ratio = (back ? -spec.reverse : spec.gears[c.gear - 1]!) * spec.final;
  const own = Math.max(0, turns * ratio * (30 / Math.PI)), slipping = Math.max(own, spec.idle + gas * (back || c.gear === 1 ? 2600 : 600)); c.rpm += (Math.min(slipping, spec.redline + 300) - c.rpm) * Math.min(1, 14 * dt);
  c.shift = Math.max(0, c.shift - dt);
  // By the speed over the ground as well, or wheels that spin on ice would go through all gears.
  // And what is right for the gear above is not at once right for the one below, or a car that spins its wheels changes up and down all the time.
  if (!back && !c.shift && c.air < 0.1) { const real = (Math.max(0, ahead0) / radius) * ratio * (30 / Math.PI), next = spec.gears[c.gear], lower = spec.gears[c.gear - 2]; if (next && own > spec.redline * 0.95 && real > spec.redline * 0.5) { c.gear++; c.shift = 0.12; } else if (lower && (own < 3300 || real < 1300) && real * (lower / spec.gears[c.gear - 1]!) < spec.redline * 0.42) { c.gear--; c.shift = 0.1; } }
  const crank = c.shift ? 0 : gas > 0 ? pull(spec, Math.max(c.rpm, spec.idle)) * gas * (1 - c.harm.engine) : -Math.min(60, own * 0.012), even = (crank * ratio * 0.88) / 4, rearward = spec.rearward ?? 0.5, torques = [even * 2 * (1 - rearward), even * 2 * rearward] as const, coupled = 1 - Math.abs(2 * rearward - 1);

  const was = { vx: c.vx, vz: c.vz }, h = dt / PARTS; c.hit = c.bang = 0; const flew = c.air;
  const places = PLACES.map(([, fore]) => fore);
  for (let part = 0; part < PARTS; part++) {
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw), sr = Math.sin(c.roll), cr = Math.cos(c.roll), sp = Math.sin(c.pitch), cp = Math.cos(c.pitch), stood = clamp((cr - 0.25) / 0.35, 0, 1); let fx = 0, fy = -spec.mass * G, fz = 0, my = 0, mp = 0, mr = 0, stands = 0;
    for (let n = 0; n < 4; n++) {
      const w = wheels[n]!, fore = places[n]!, torque = torques[fore ? 0 : 1], { x, z, right: a, ahead: b } = wheelAt(spec, c, n), g = ground.at(x, z);
      // ---- Spring ----
      // `drop`: how far the foot of the wheel lies under the middle of the mass, apart from nodding. `arm`: how far it lies to the right of it, which is less the more the car leans, and then on the other side.
      const drop = a * sr + spec.high * cr, arm = a * cr - spec.high * sr, vx = c.vx + c.wy * (k * b + s * a), vz = c.vz + c.wy * (-s * b + k * a), press = g.y - (c.y + b * sp - drop), rate = g.dx * vx + g.dz * vz - (c.vy + b * c.wp - arm * c.wr);
      w.press = Math.max(-spec.down, press); const share = (fore ? spec.rear : spec.front) / (spec.front + spec.rear) / 2, rest = spec.mass * G * share;
      let load = press <= -spec.down ? 0 : rest + spec.spring * press + spec.damper * rate + (press > spec.up ? (press - spec.up) * 210000 + Math.max(0, rate) * 5200 : 0); load = clamp(load, 0, spec.mass * G * 5) * stood; w.load = load;
      if (!load) { const free = torque * h; w.spin += free / inertia; if (brake > 0.1) w.spin *= 1 - Math.min(1, 9 * h * brake); if (controls.hand && !fore) w.spin = 0; w.slip = 0; w.across = 0; continue; }
      stands++; fy += load; fx -= load * g.dx; fz -= load * g.dz; mp += load * b; mr -= load * arm;
      // ---- Tyre ----
      const on = surface(x, z), yaw = c.yaw - (fore ? c.steer : 0), ws = Math.sin(yaw), wk = Math.cos(yaw), along = vx * ws + vz * wk, across = vz * ws - vx * wk, pace = Math.max(Math.abs(along), 2.5), sy = across / (Math.abs(along) + 1.4) / on.peak, full = on.grip * load;
      // The load counts less the more of it there is, so a car that leans on two wheels holds worse.
      const most = full * (1 - 0.06 * clamp(load / rest - 1, -0.5, 2));
      const sx = (w.spin * radius - along) / pace / on.peak, slip = Math.hypot(sx, sy), give = slip > 1e-6 ? (bite(slip, on.sliding) * most) / slip : 2 * most;
      // The speed of a wheel follows its tyre so quickly that it is solved for the end of the step.
      const stop = brake * spec.brakes * (fore ? spec.bias : 1 - spec.bias) / 2 + (controls.hand && !fore ? spec.handbrake / 2 : 0), stiff = (give / (pace * on.peak)) * radius * radius, heavy = inertia + h * stiff;
      let spin = w.spin + (h * (torque - give * sx * radius)) / heavy; const less = (h * stop) / heavy; spin = Math.abs(spin) <= less ? 0 : spin - Math.sign(spin) * less; w.spin = spin;
      const side = spec.corner ?? 1, later = (spin * radius - along) / pace / on.peak, still = Math.hypot(later, sy), held = still > 1e-6 ? (bite(still, on.sliding) * most) / still : 2 * most, roll = load * (on.drag + on.plough * Math.hypot(along, across)) * clamp(along / 1.5, -1, 1);
      // Snow that is ploughed aside also holds against sliding sideways.
      const fa = held * later - roll, fs = -held * sy * side - load * on.plough * Math.abs(across) * clamp(across / 1.5, -1, 1); w.slip = still; w.across = across;
      const px = ws * fa - wk * fs, pz = wk * fa + ws * fs; fx += px; fz += pz;
      // Around the middle: forward and right in the axes of the car.
      const f = px * s + pz * k, r = pz * s - px * k; my += f * a - r * b; mp += f * drop * 0.8; mr -= r * drop * 0.8;
    }
    // ---- Body ---- What lies lowest can always touch, the rest only when it leans far.
    let lies = 0;
    for (let n = Math.abs(sr) > 0.25 || Math.abs(sp) > 0.3 ? spec.shell.length - 1 : spec.low - 1; n >= 0; n--) {
      const [a, b, u] = spec.shell[n]!, side = a * cr + u * sr, up = b * sp + (u * cr - a * sr) * cp, ahead = b * cp - (u * cr - a * sr) * sp, g = ground.at(c.x - k * side + s * ahead, c.z + s * side + k * ahead), deep = g.y - (c.y + up); if (deep <= 0) continue;
      const vx = c.vx + c.wy * (k * ahead + s * side) - k * c.wr * up, vz = c.vz + c.wy * (-s * ahead + k * side) + s * c.wr * up, closing = g.dx * vx + g.dz * vz - (c.vy + ahead * c.wp - side * c.wr), load = clamp(UNDER.spring * deep + UNDER.damper * closing, 0, spec.mass * G * 4); if (!load) continue;
      lies++; if (closing > c.bang && deep < 0.12) c.bang = closing; const pace = Math.hypot(vx, vz), held = (UNDER.grip * load) / Math.max(pace, 0.6), px = -held * vx - load * g.dx, pz = -held * vz - load * g.dz, f = px * s + pz * k, r = pz * s - px * k;
      fx += px; fy += load; fz += pz; my += f * side - r * ahead; mp += load * ahead - f * up; mr += r * up - load * side;
    }
    const wind = spec.air * Math.hypot(c.vx, c.vz); fx -= wind * c.vx; fz -= wind * c.vz;
    const { yaw: iy, pitch: ip, roll: ir } = spec.inertia, fell = -c.vy; c.vx += (fx / spec.mass) * h; c.vy += (fy / spec.mass) * h; c.vz += (fz / spec.mass) * h; c.wy += (my / iy) * h; c.wp += (mp / ip) * h; c.wr += (mr / ir) * h;
    if (!stands && !lies) { const calm = Math.exp(-0.6 * h); c.wp *= calm; c.wr *= calm; c.wy *= calm; c.air += h; } else { if (c.air > 0.12) c.hit = Math.max(c.hit, fell); if (stands > 1 || lies) c.air = 0; }
    c.x += c.vx * h; c.y += c.vy * h; c.z += c.vz * h; c.yaw += c.wy * h; c.pitch += c.wp * h; c.roll += c.wr * h;
    if (Math.abs(c.pitch) > NOD) { c.pitch = Math.sign(c.pitch) * NOD; c.wp *= -0.1; }
    // ---- Shafts ---- The two wheels of an axle, and the two axles, pull each other along. The handbrake lets go of the rear axle.
    const axle = 1 - Math.exp(-16 * h), shaft = controls.hand ? 0 : 1 - Math.exp(-10 * coupled * h), [fl, fr, rl, rr] = wheels;
    for (const [p, q] of [[fl, fr], [rl, rr]] as const) { const m = (p.spin + q.spin) / 2; p.spin += (m - p.spin) * axle; q.spin += (m - q.spin) * axle; }
    const mf = (fl.spin + fr.spin) / 2, mb = (rl.spin + rr.spin) / 2, d = ((mb - mf) / 2) * shaft; fl.spin += d; fr.spin += d; rl.spin -= d; rr.spin -= d;
  }
  // ---- The nose turns in ----
  if (spec.nimble && turned && !controls.hand && ahead0 > 3 && wheels.filter((w) => w.load).length > 2) {
    const { gain, most: share, out } = spec.nimble, way = -Math.sign(turned), on = surface(c.x, c.z), fits = Math.min((ahead0 * Math.tan(Math.abs(turned) * most)) / (spec.front + spec.rear), (Math.abs(turned) * on.grip * (spec.corner ?? 1) * G) / ahead0) * share, lacks = fits - way * c.wy, room = clamp(1 - round / out, 0, 1);
    if (lacks > 0) c.wy += way * lacks * room * (1 - Math.exp(-gain * dt));
  }
  // ---- The hand that keeps a donut going ----
  if (drift && held && gas > 0.2 && !back && wheels.filter((w) => w.load).length > 2) {
    const way = -Math.sign(turned), pace = Math.hypot(c.vx, c.vz), radius2 = drift.radius / Math.max(0.35, Math.abs(turned)), on = surface(c.x, c.z), most = Math.min(drift.most, on.grip * G) * held, heading = Math.atan2(c.vx, c.vz);
    let by = heading - Math.atan2(was.vx, was.vz); by -= Math.round(by / (2 * Math.PI)) * 2 * Math.PI; const round2 = (way * pace) / radius2, side = clamp((round2 - by / dt) * pace, -most, most) * dt, on2 = clamp((drift.pace * (0.5 + 0.5 * gas) - pace) * 2, -most, most) * dt, hs = Math.sin(heading), hk = Math.cos(heading);
    c.vx += hs * on2 + hk * side; c.vz += hk * on2 - hs * side; c.wy += clamp((round2 + way * 2.2 * (drift.out - round) - c.wy) * 5, -7, 7) * held * dt;
  }
  // Standing still is standing still.
  if (!gas && flat < 0.25 && !c.air && !flew) { const calm = brake || controls.hand ? 0.5 : 0.96; c.vx *= calm; c.vz *= calm; c.wy *= calm; }
}
