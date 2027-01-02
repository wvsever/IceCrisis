import { autopilot } from './autopilot.ts';
import { BLOCK, COLLAPSES, CRUMBLES, fallsAt, NEVER, seaOf, swell, waterAt, type Fall } from './calving.ts';
import { FISH_AWAY, isThere, leapAt, REACH, SPREAD } from './fish.ts';
import { streamAt } from './wake.ts';
import { heart, onRamp, RAMP, rampHeight, type Course, type Obstacle } from './track.ts';

/** The rules. The server and every browser run exactly this code, so a browser can show its own boat without waiting for the server. */
export const RATE = 60, DT = 1 / RATE, LAPS = 3, MAX_PLAYERS = 8;
/** The race is over this long after the first one has finished. */
export const LAST_CALL = 30 * RATE;
/** The race starts at tick 0; the ticks before it are the countdown. */
export const COUNTDOWN = 4 * RATE;
/** How many fish a bear can carry. */
export const MOST_FISH = 3;
/** The space bar uses a fish once it is up again, or down for this many ticks, unless the boat was steered meanwhile: then it only drifts. */
export const TAP = 5;
/** How long a fish makes a boat faster, in ticks. */
export const BOOST = 3 * RATE;
/** How strong the boost is by now, 0 to 1: it builds up over two seconds. */
export const boostPower = (b: Boat) => (b.boost > 0 ? Math.min(1, (BOOST - b.boost) / (2 * RATE)) : 0);
const TUNE = { thrust: 15, boost: 17, brake: 13, reverse: 7, drag: 0.0127, resist: 0.12, slush: 1.5, grip: 3.1, turn: 1.45, /** How much less it turns at speed. */ heavy: 0.5, bounce: 0.45, tow: 5, wave: 24, shove: 26, gravity: 15, /** How fast a boat turns off the ice, and the speed a clean landing gives. */ free: 2.4, landing: 7, /** The same after a jump from a wave, of which there are many: at most this. */ crest: 1.2 };
/** A wave throws a boat up as fast as the water rises under it, but the more that is above `free`, the less of it counts, and never more than `free + more`. */
const LEAP = { free: 5, more: 4 };
const thrown = (up: number) => (up > LEAP.free ? LEAP.free + ((up - LEAP.free) * LEAP.more) / (up - LEAP.free + LEAP.more) : up);
/** Drifting: the stern lets go, the boat turns faster, and part of what it loses sideways pushes it on. */
const DRIFT = { from: 9, grip: 1.9, turn: 1.75, carry: 0.75 };
/** In the air a boat keeps its speed and hardly turns. */
const AIR = { grip: 0.8, turn: 0.4 };
/** A boat is two circles, one towards the bow and one towards the stern. */
const HULL = { radius: 1.05, apart: 1.25 };

export interface Boat {
  x: number; z: number; yaw: number; vx: number; vz: number; spin: number;
  /** Where the wheel is, -1 to 1. */ helm: number;
  /** Metres raced; below zero before the start line. */ progress: number;
  /** Metres to the right of the middle. */ side: number;
  /** Tick at which it finished, in fractions; 0 while racing. */ finish: number;
  /** Ticks left of the boost from a fish. */ boost: number;
  /** Fish it carries. */ fish: number;
  /** Ticks that the space bar has been down, up to just over a tap. */ hold: number;
  /** Metres above the water, and how fast it goes up in the world. */ y: number; vy: number; /** 1 from the moment it is on a ramp until it is on the water again. */ leap: number;
}
/** A stick turns the wheel in this many steps to each side; a key turns it all the way. */
const NOTCH = 5, WHEEL = 2 * NOTCH + 1, ALL = 3 * WHEEL;
/** What the keys or the gamepad say: gas -1, 0 or 1, wheel from -1 (left) to 1 (right), the space bar, the key that only boosts and the one that puts the boat back, as one number below `8 * ALL`. */
export const encode = (gas: number, wheel: number, space = false, boost = false, back = false) => ((back ? 4 : 0) + (boost ? 2 : 0) + (space ? 1 : 0)) * ALL + (gas + 1) * WHEEL + Math.round(wheel * NOTCH) + NOTCH;
export const decode = (control: number) => { const flags = Math.floor(control / ALL), rest = control % ALL; return { gas: Math.floor(rest / WHEEL) - 1, wheel: ((rest % WHEEL) - NOTCH) / NOTCH, space: (flags & 1) > 0, boost: (flags & 2) > 0, back: (flags & 4) > 0 }; };
/** Whether the wheel is turned far enough to drift with the space bar. Less is keeping straight with a stick, and then the bar uses a fish. */
export const steers = (wheel: number) => Math.abs(wheel) > 0.45;
export const IDLE = encode(0, 0);
export const isControl = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 8 * ALL;

export interface Race { course: Course; tick: number; boats: Boat[]; /** For each fish the tick until which it stays away. */ fish: number[]; /** Decides when and where ice falls. */ seed: number; /** The ticks at which the great collapses hit the water. */ great: number[] }
export interface Bump { boat: number; power: number }

export function gridBoat(course: Course, place: number): Boat {
  const s = -5 - Math.floor(place / 2) * 7 - (place % 2) * 2.5, side = place % 2 ? 4 : -4, p = course.pointAt(s, side);
  return { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), vx: 0, vz: 0, spin: 0, helm: 0, progress: s, side, finish: 0, boost: 0, fish: 0, hold: 0, y: 0, vy: 0, leap: 0 };
}
export const newRace = (course: Course, boats: number, seed = 1): Race => ({ course, tick: -COUNTDOWN, boats: Array.from({ length: boats }, (_, n) => { const b = gridBoat(course, n); course.rules?.place(course, b); return b; }), fish: course.FISH.map(() => -COUNTDOWN - 1e4), seed, great: course.calves ? COLLAPSES.map(() => NEVER) : [] });
/** What is falling or making waves in this race at a tick. */
export const fallsOf = (race: Race, tick: number): Fall[] => [...seaOf(race.course, tick), ...(race.course.calves ? fallsAt(race.seed, tick, race.great) : [])];

/** The ice under a boat that is on a ramp: how high it is and how fast it rises under the boat. Zero on the water. */
export function ground(course: Course, b: Boat) {
  for (const r of course.RAMPS) {
    if (Math.abs(r.x - b.x) > 6 || Math.abs(r.z - b.z) > 6) continue;
    const { along, across } = onRamp(r, b.x, b.z);
    if (Math.abs(along) < RAMP.half && Math.abs(across) < RAMP.wide) return { high: rampHeight(along), rise: ((b.vx * r.tx + b.vz * r.tz) * RAMP.high) / (2 * RAMP.half) };
  }
  return { high: 0, rise: 0 };
}
/** The propeller and the rudder reach this deep: a boat that skips lower than that over the water still drives and steers. */
const DEEP = 0.2;
export const isFlying = (course: Course, b: Boat) => course.rules ? course.rules.flying(course, b) : b.y > ground(course, b).high + DEEP;
/** Whether a boat drifts with these keys. */
export const drifts = (course: Course, b: Boat, control: number) => { const { wheel, space } = decode(control); return space && steers(wheel) && b.vx * Math.sin(b.yaw) + b.vz * Math.cos(b.yaw) > DRIFT.from && !isFlying(course, b); };

/** The space bar does two things: with the wheel straight it uses a fish, while steering it drifts. The other key always uses a fish. */
export function press(b: Boat, space: boolean, wheel: number, boost: boolean) {
  const use = () => { if (b.fish > 0 && b.boost <= 0) { b.fish--; b.boost = BOOST; } };
  if (boost) use();
  if (!space) { if (b.hold > 0 && b.hold <= TAP) use(); b.hold = 0; return; }
  if (b.hold === TAP && !wheel) use();
  b.hold = wheel ? TAP + 1 : Math.min(b.hold + 1, TAP + 1);
}

/** Puts a boat that hardly moves, or goes the wrong way, back in the middle, pointing the right way and standing still. */
function putBack({ between, pointAt, RAMPS }: Course, b: Boat, moving: readonly Obstacle[]) {
  const p = pointAt(b.progress), way = b.vx * p.tx + b.vz * p.tz;
  // Between waves a boat leaves the water a little all the time.
  if (b.y > 0.5 || way > 6) return;
  const ramp = RAMPS.find((r) => Math.abs(onRamp(r, p.x, p.z).along) < RAMP.half + 3 && Math.abs(r.side) < 5), clear = ramp ? ramp.side - (ramp.side < 0 ? -6.5 : 6.5) : 0;
  // Not into a ship or a floe that is there now: beside it, on the side where the boat was.
  const there = moving.find((o) => !o.quiet && Math.abs(between(o.s, b.progress)) < o.deep + o.radius + 3 && Math.abs(o.side - clear) < o.wide + 1.5), side = there ? there.side + (b.side < there.side ? -1 : 1) * (there.wide + 3.5) : clear, at = pointAt(b.progress, side);
  Object.assign(b, { x: at.x, z: at.z, yaw: Math.atan2(at.tx, at.tz), vx: 0, vz: 0, spin: 0, helm: 0, side, y: 0, vy: 0, leap: 0 });
}

function drive(course: Course, b: Boat, control: number, tow: number, moving: readonly Obstacle[]) {
  const { gas, wheel, space, boost, back } = decode(control);
  if (back) putBack(course, b, moving);
  const drift = drifts(course, b, control), flying = isFlying(course, b), fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  let ahead = b.vx * fx + b.vz * fz, slide = b.vz * fx - b.vx * fz;
  press(b, space, steers(wheel) ? wheel : 0, boost);
  const push = flying ? 0 : gas > 0 ? TUNE.thrust + TUNE.boost * boostPower(b) + TUNE.tow * tow : gas < 0 ? (ahead > 0.5 ? -TUNE.brake : -TUNE.reverse) : 0;
  if (!flying) ahead += (push - ahead * Math.abs(ahead) * TUNE.drag - ahead * (TUNE.resist + (Math.abs(b.side) > course.slushFrom(course.bank(b.progress, b.side < 0 ? -1 : 1).edge) ? TUNE.slush : 0))) * DT;
  const kept = slide * Math.exp(-(drift ? DRIFT.grip : flying ? AIR.grip : TUNE.grip) * DT);
  if (drift) ahead += (Math.sqrt(ahead * ahead + slide * slide - kept * kept) - ahead) * DRIFT.carry;
  slide = kept;
  b.vx = fx * ahead - fz * slide; b.vz = fz * ahead + fx * slide;
  b.helm += (wheel - b.helm) * 7 * DT;
  const flow = Math.max(-1, Math.min(1, ahead / 7)), turn = -b.helm * TUNE.turn * (drift ? DRIFT.turn : flying ? AIR.turn : 1) * flow * (1 - TUNE.heavy * Math.min(1.4, Math.abs(ahead) / 30));
  b.spin += (turn - b.spin) * 6 * DT;
  b.yaw += b.spin * DT;
  b.x += b.vx * DT; b.z += b.vz * DT;
  if (b.boost > 0) b.boost--;
}

/** Metres between a boat and the ice beside it. */
export const roomOf = (course: Course, b: Boat) => course.bank(b.progress, b.side < 0 ? -1 : 1).edge - Math.abs(b.side);
/** Waves push boats down their slope, and turn those they catch from the side. Ice that comes up again throws them aside. */
function ride(course: Course, b: Boat, falls: readonly Fall[]) {
  if (b.y > 0.3) return;
  const w = swell(falls, b.x, b.z, roomOf(course, b)), steep = Math.hypot(w.sx, w.sz), down = w.sx * b.vx + w.sz * b.vz < 0,
    // A boat that already goes far faster than the waves does not slide down them any faster.
    push = ((TUNE.wave * DT) / Math.max(1, steep)) * (down ? Math.max(0, Math.min(1, (44 - speedOf(b)) / 10)) : 1);
  b.vx -= w.sx * push; b.vz -= w.sz * push;
  b.spin += (Math.cos(b.yaw) * w.sx - Math.sin(b.yaw) * w.sz) * -0.5 * push;
  for (const { spot, t, wake } of falls) {
    // The water of the screws pushes a boat back, and off to the side of the ship that it is on.
    if (wake) { const dx = b.x - wake.x, dz = b.z - wake.z, aft = -(dx * wake.ax + dz * wake.az), side = dz * wake.ax - dx * wake.az, push = streamAt(wake, aft, side) * DT, out = push * 0.7 * Math.sign(side || 1); b.vx -= wake.ax * push + wake.az * out; b.vz -= wake.az * push - wake.ax * out; continue; }
    if (t < 0 || t > BLOCK.seconds) continue;
    const dx = b.x - spot.x, dz = b.z - spot.z, d = Math.hypot(dx, dz) || 1;
    if (d < BLOCK.radius) { const kick = TUNE.shove * (1 - d / BLOCK.radius) * DT; b.vx += (dx / d) * kick; b.vz += (dz / d) * kick; }
  }
}

/** How much a boat is pulled along by one just ahead of it, 0 to 1. */
export function slipstream(race: Race, n: number) {
  const b = race.boats[n]!, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); let most = 0;
  if (b.finish || (race.course.rules ? isFlying(race.course, b) : b.y > 0.3)) return 0;
  race.boats.forEach((o, k) => {
    if (k === n || o.finish) return;
    const dx = o.x - b.x, dz = o.z - b.z, ahead = dx * fx + dz * fz, aside = Math.abs(dz * fx - dx * fz);
    if (ahead > 3 && ahead < 22 && aside < 2.6 && o.vx * fx + o.vz * fz > 14) most = Math.max(most, Math.min(1, (22 - ahead) / 8) * (1 - (aside / 2.6) ** 2));
  });
  return most;
}

/** How far a bear reaches for a fish: further in the last place than in the first. */
export const reachOf = (place: number, racing: number) => (racing > 1 ? REACH + SPREAD * (place / (racing - 1) - 0.5) : REACH);
/** A bear catches a fish that leaps past it and keeps it for later. The nearest bear gets it. */
function catchFish(race: Race) {
  const order = ranking(race.boats).filter((n) => !race.boats[n]!.finish), reach = new Map(order.map((n, place) => [race.boats[n]!, reachOf(place, order.length)]));
  race.fish.forEach((away, n) => {
    if (race.tick < away) return;
    const f = leapAt(race.course, n, race.tick);
    if (!f || !isThere(f.from, away)) return;
    let least = Infinity, by: Boat | null = null;
    for (const b of race.boats) { const d = Math.hypot(b.x - f.x, b.z - f.z); if (!b.finish && b.fish < MOST_FISH && d < reach.get(b)! && d < least) { least = d; by = b; } }
    if (by) { by.fish++; race.fish[n] = race.tick + FISH_AWAY; }
  });
}

/** Stops a boat that moves against a surface with this normal. Returns how hard it hit. `round`: which way along it leads past it, if that is not simply the way of the race. */
function rebound(course: Course, b: Boat, nx: number, nz: number, gas: number, round = 0) {
  const into = b.vx * nx + b.vz * nz;
  if (into >= 0) return 0;
  b.vx -= nx * into * (1 + TUNE.bounce); b.vz -= nz * into * (1 + TUNE.bounce);
  // The bow is turned along the ice, so nobody stays stuck with the nose against it.
  b.spin += (Math.cos(b.yaw) * nx - Math.sin(b.yaw) * nz) * Math.min(1.2, -into * 0.12);
  // A boat that pushes against the ice with its nose turns along it by itself, the way the race goes.
  if (gas > 0 && Math.hypot(b.vx, b.vz) < 14 && Math.sin(b.yaw) * nx + Math.cos(b.yaw) * nz < 0.2) {
    const p = course.pointAt(b.progress), way = round || (-nz * p.tx + nx * p.tz < 0 ? -1 : 1), off = Math.atan2(-nz * way + nx * 0.25, nx * way + nz * 0.25) - b.yaw;
    b.yaw += Math.sign(Math.sin(off)) * TUNE.free * DT;
  }
  return -into;
}

/** A boat that lands on ice or on another boat, or clips the corner of a ramp, slides off: at most this many metres a tick. */
const SLIP = 0.12;
export function hitIce(course: Course, b: Boat, gas: number, moving: readonly Obstacle[] = []) {
  let power = 0, held = false;
  for (const list of [course.OBSTACLES, moving]) for (const f of list) if (b.y < f.high && Math.abs(f.x - b.x) < Math.max(6, f.radius + 3) + f.half && Math.abs(f.z - b.z) < Math.max(6, f.radius + 3) + f.half) for (const end of [HULL.apart, -HULL.apart]) {
    const x = b.x + Math.sin(b.yaw) * end, z = b.z + Math.cos(b.yaw) * end, at = heart(f, x, z), dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz) || 1, deep = f.radius + HULL.radius - d;
    if (deep > 0) { const out = Math.min(deep, SLIP); b.x += (dx / d) * out; b.z += (dz / d) * out; 
      // The way round a jetty or a moored ship leads over the middle, not into the corner between it and the bank. A bow that points at the bank first turns along that.
      const p = course.pointAt(b.progress), blocks = f.shut && (dx * p.tx + dz * p.tz) / d < -0.25, bankward = blocks && Math.sin(b.yaw) * f.ox + Math.cos(b.yaw) * f.oz > 0.1;
      power = Math.max(power, rebound(course, b, dx / d, dz / d, bankward ? 0 : gas, blocks ? Math.sign(f.side) : 0)); held ||= blocks && !bankward;
    }
  }
  return { power, held };
}

/** The sides and the high end of a ramp stop a boat that is lower than the ice there. */
function hitRamps(course: Course, b: Boat, gas: number) {
  let power = 0;
  for (const r of course.RAMPS) if (Math.abs(r.x - b.x) < 8 && Math.abs(r.z - b.z) < 8) for (const end of [HULL.apart, -HULL.apart]) {
    const { along, across } = onRamp(r, b.x + Math.sin(b.yaw) * end, b.z + Math.cos(b.yaw) * end), out = RAMP.wide + HULL.radius - Math.abs(across), back = RAMP.half + HULL.radius - along;
    if (out <= 0 || back <= 0 || along < -RAMP.half || rampHeight(along) - b.y < 0.4) continue;
    const sign = across < 0 ? -1 : 1, nx = back < out ? r.tx : -r.tz * sign, nz = back < out ? r.tz : r.tx * sign, deep = Math.min(back, out, SLIP);
    b.x += nx * deep; b.z += nz * deep; power = Math.max(power, rebound(course, b, nx, nz, gas));
  }
  return power;
}
/** How fast the water under a boat has risen since the last tick, by all waves together and by its own speed through them. */
function lift(course: Course, b: Boat, falls: readonly Fall[]) {
  if (!falls.length) return 0;
  const room = roomOf(course, b);
  return (waterAt(falls, b.x, b.z, room) - waterAt(falls, b.x - b.vx * DT, b.z - b.vz * DT, room, DT)) / DT;
}
/**
 * Up the ramps and over the waves, through the air and down again. `vy` is the speed in the world, `y` the height above the water.
 * The water carries a boat up; where it falls away faster than the boat does, the boat flies on. So speed and steep waves make long jumps.
 */
function fall(course: Course, b: Boat, falls: readonly Fall[]) {
  const { high, rise } = ground(course, b), up = high ? 0 : lift(course, b, falls);
  b.vy -= TUNE.gravity * DT; b.y += (b.vy - up) * DT;
  if (b.y > high) return;
  // Coming down on the water with the bow where it flies to gives a push.
  const push = b.vy > -2.5 ? 0 : b.leap ? TUNE.landing : TUNE.crest * Math.min(1, (-b.vy - 2.5) / 3);
  if (!high && push) { const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); if (b.vx * fx + b.vz * fz > speedOf(b) * 0.94) { b.vx += fx * push; b.vz += fz * push; } }
  b.y = high; b.vy = rise + thrown(up); b.leap = high ? 1 : 0;
}

/** Keeps a boat in the channel and counts the metres it has raced. */
export function follow(course: Course, b: Boat, gas: number) {
  const { bank, LENGTH, locate, wrap } = course;
  const p = locate(b.x, b.z, b.progress), sign = p.side < 0 ? -1 : 1, { edge, slope } = bank(p.s, sign), limit = edge - HULL.radius - 0.4;
  let power = 0;
  if (Math.abs(p.side) > limit) {
    // Away from the ice: across the channel, and along it where a headland begins or ends.
    const tilt = Math.hypot(1, slope), over = (Math.abs(p.side) - limit) / tilt, nx = (p.tz * sign + p.tx * slope) / tilt, nz = (-p.tx * sign + p.tz * slope) / tilt;
    b.x += nx * over; b.z += nz * over; p.side = limit * sign;
    power = rebound(course, b, nx, nz, gas);
  }
  let moved = p.s - wrap(b.progress);
  if (moved > LENGTH / 2) moved -= LENGTH; else if (moved < -LENGTH / 2) moved += LENGTH;
  b.progress += moved; b.side = p.side;
  return power;
}

export function hitBoats(a: Boat, b: Boat) {
  if (Math.abs(a.x - b.x) > 5 || Math.abs(a.z - b.z) > 5 || Math.abs(a.y - b.y) > 0.9) return 0;
  let deep = 0, nx = 0, nz = 0, ea = 0, eb = 0;
  for (const i of [HULL.apart, -HULL.apart]) for (const j of [HULL.apart, -HULL.apart]) {
    const dx = a.x + Math.sin(a.yaw) * i - b.x - Math.sin(b.yaw) * j, dz = a.z + Math.cos(a.yaw) * i - b.z - Math.cos(b.yaw) * j, d = Math.hypot(dx, dz) || 1;
    if (2 * HULL.radius - d > deep) { deep = 2 * HULL.radius - d; nx = dx / d; nz = dz / d; ea = Math.sign(i); eb = Math.sign(j); }
  }
  if (deep <= 0) return 0;
  const out = Math.min(deep / 2, SLIP);
  a.x += nx * out; a.z += nz * out; b.x -= nx * out; b.z -= nz * out;
  const into = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (into >= 0) return 0;
  const push = (-into * (1 + TUNE.bounce)) / 2, kick = Math.min(0.8, -into * 0.08);
  a.vx += nx * push; a.vz += nz * push; b.vx -= nx * push; b.vz -= nz * push;
  a.spin += (Math.cos(a.yaw) * nx - Math.sin(a.yaw) * nz) * ea * kick; b.spin -= (Math.cos(b.yaw) * nx - Math.sin(b.yaw) * nz) * eb * kick;
  return -into;
}

/** Boats that have finished go on at an easy pace, each on its own line. */
function cruise(course: Course, b: Boat, n: number, tick: number) { const { gas, wheel } = decode(autopilot(course, b, (n - 3.5) * 2.2, false, tick)); return encode(speedOf(b) > 11 ? 0 : gas, wheel); }

/** Notes when a boat crosses the line for the last time, between two ticks. */
export function finishOf(race: Race, b: Boat, before: number) { const goal = LAPS * race.course.LENGTH; if (!b.finish && b.progress >= goal) b.finish = race.tick - (b.progress - goal) / Math.max(1e-6, b.progress - before); }

/** Moves the race one tick on. Boats that have finished no longer touch others. */
export function step(race: Race, controls: readonly number[]): Bump[] {
  if (race.course.rules) return race.course.rules.step(race, controls);
  const bumps: Bump[] = [], { boats, course } = race, { LENGTH } = course;
  race.tick++;
  if (race.tick <= 0) return bumps;
  const before = boats.map((b) => b.progress);
  const falls = fallsOf(race, race.tick), moving = course.movingAt(race.tick);
  const keys = boats.map((b, n) => (b.finish ? cruise(course, b, n, race.tick) : controls[n] ?? IDLE)), tow = boats.map((_, n) => slipstream(race, n));
  boats.forEach((b, n) => { drive(course, b, keys[n]!, tow[n]!, moving); if (falls.length) ride(course, b, falls); });
  for (let i = 0; i < boats.length; i++) for (let j = i + 1; j < boats.length; j++) {
    if (boats[i]!.finish || boats[j]!.finish) continue;
    const power = hitBoats(boats[i]!, boats[j]!);
    if (power) bumps.push({ boat: i, power }, { boat: j, power });
  }
  boats.forEach((b, n) => {
    const { gas } = decode(keys[n]!), ice = hitIce(course, b, gas, moving);
    // Between a jetty and the bank only the way round the jetty counts.
    const power = Math.max(ice.power, hitRamps(course, b, gas), follow(course, b, ice.held ? 0 : gas));
    fall(course, b, falls);
    if (power) bumps.push({ boat: n, power });
    finishOf(race, b, before[n]!);
  });
  if (course.calves) COLLAPSES.forEach((c, n) => { if (race.great[n] === NEVER && boats.some((b) => b.progress >= c.at * LENGTH)) race.great[n] = race.tick + CRUMBLES * RATE; });
  catchFish(race);
  return bumps;
}

/** Boat numbers from first to last. */
export const ranking = (boats: readonly Boat[]) => boats.map((_, n) => n).sort((i, j) => {
  const a = boats[i]!, b = boats[j]!;
  if (a.finish && b.finish) return a.finish - b.finish;
  return a.finish ? -1 : b.finish ? 1 : b.progress - a.progress;
});
export const lapOf = ({ LENGTH }: Course, b: Boat) => Math.max(1, Math.min(LAPS, Math.floor(b.progress / LENGTH) + 1));
export const speedOf = (b: Boat) => Math.hypot(b.vx, b.vz);

const FIELDS = ['x', 'z', 'yaw', 'vx', 'vz', 'spin', 'helm', 'progress', 'side', 'finish', 'boost', 'fish', 'hold', 'y', 'vy', 'leap'] as const;
export const pack = (b: Boat) => FIELDS.map((f) => Math.round(b[f] * 1e4) / 1e4);
export const unpack = (v: readonly number[]) => Object.fromEntries(FIELDS.map((f, n) => [f, v[n]!])) as unknown as Boat;
