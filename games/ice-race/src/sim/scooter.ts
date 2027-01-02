import { FISH_AWAY, REACH } from './fish.ts';
import { autopilot } from './autopilot.ts';
import { boostPower, decode, DT, encode, finishOf, follow, hitBoats, hitIce, IDLE, MOST_FISH, press, ranking, reachOf, roomOf, slipstream, speedOf, steers, type Boat, type Bump, type Race } from './race.ts';
import type { SnowCourse } from './snow-course.ts';
import type { Course, Rules } from './track.ts';

/**
 * The rules for snow scooters. They share the race itself with the boats: keys, laps, fish, bumps and places. What differs is the ground:
 * hills pull, loose snow slows down, ice hardly holds, and whoever drives over a crest or a kicker fast enough flies.
 */
const TUNE = {
  thrust: 14.5, boost: 15, brake: 17, reverse: 6, drag: 0.0122, resist: 0.16, tow: 4.5,
  /** Loose snow holds a scooter back, though less at speed, when it rides up on it. */ powder: 0.85, /** How hard a hill pulls. */ hill: 13, gravity: 15.5,
  /** How well the skis and the track hold sideways on the trail, in loose snow, on ice and in the air. */ grip: 4.4, loose: 2.7, icy: 1.25, air: 0.5,
  turn: 1.62, heavy: 0.46, /** How much less it steers on ice and in the air. */ icyTurn: 0.72, airTurn: 0.3,
  /** Landing: free up to this speed into the ground, then it costs part of the speed for each metre a second more. */ soft: 5.5, hard: 0.028, landing: 4.5,
};
const DRIFT = { from: 9, grip: 1.75, icy: 0.85, turn: 1.72, carry: 0.72 };
/** Lower than this over the ground still counts as driving. */
const LOFT = 0.12;

const snowOf = (course: Course) => (course as SnowCourse).snow;
const flying = (course: Course, b: Boat) => b.y > snowOf(course).height(b.x, b.z) + LOFT;
const loose = (course: Course, b: Boat) => Math.abs(b.side) > course.slushFrom(course.bank(b.progress, b.side < 0 ? -1 : 1).edge);

function putBack(course: Course, b: Boat) {
  const p = course.pointAt(b.progress), way = b.vx * p.tx + b.vz * p.tz;
  if (flying(course, b) || way > 6) return;
  const k = course.RAMPS.find((r) => { const d = course.between(r.s, b.progress); return d > -14 && d < 4 && Math.abs(r.side) < 3; }), side = k ? k.side - (k.side < 0 ? -5.5 : 5.5) : 0, at = course.pointAt(b.progress, side);
  Object.assign(b, { x: at.x, z: at.z, y: snowOf(course).height(at.x, at.z), yaw: Math.atan2(at.tx, at.tz), vx: 0, vy: 0, vz: 0, spin: 0, helm: 0, side });
}

function drive(course: Course, b: Boat, control: number, tow: number) {
  const { gas, wheel, space, boost, back } = decode(control);
  if (back) putBack(course, b);
  const snow = snowOf(course), ground = snow.at(b.x, b.z), up = b.y > ground.y + LOFT, ice = snow.ice(b.x, b.z), deep = !up && loose(course, b), fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  let ahead = b.vx * fx + b.vz * fz, slide = b.vz * fx - b.vx * fz;
  const drift = !up && space && steers(wheel) && ahead > DRIFT.from;
  press(b, space, steers(wheel) ? wheel : 0, boost);
  if (!up) {
    const bite = 1 - 0.35 * ice, push = gas > 0 ? (TUNE.thrust + TUNE.tow * tow) * bite + TUNE.boost * boostPower(b) : gas < 0 ? (ahead > 0.5 ? -TUNE.brake * (1 - 0.6 * ice) : -TUNE.reverse) : 0;
    ahead += (push - ahead * Math.abs(ahead) * TUNE.drag - ahead * (TUNE.resist * (1 - 0.5 * ice) + (deep ? TUNE.powder * (1 - 0.45 * Math.min(1, Math.abs(ahead) / 26)) : 0))) * DT;
    // The part of the hill along the scooter pulls it down; standing still the track holds it.
    const along = ground.dx * fx + ground.dz * fz, across = ground.dz * fx - ground.dx * fz, still = gas === 0 && Math.abs(ahead) < 0.6;
    if (still) ahead *= 0.9; else ahead -= (along / Math.hypot(1, along)) * TUNE.hill * DT;
    slide -= (across / Math.hypot(1, across)) * TUNE.hill * 0.35 * DT;
  }
  const grip = up ? TUNE.air : drift ? DRIFT.grip + (DRIFT.icy - DRIFT.grip) * ice : (deep ? TUNE.loose : TUNE.grip) + (TUNE.icy - (deep ? TUNE.loose : TUNE.grip)) * ice, kept = slide * Math.exp(-grip * DT);
  if (drift) ahead += (Math.sqrt(ahead * ahead + slide * slide - kept * kept) - ahead) * DRIFT.carry;
  slide = kept;
  b.vx = fx * ahead - fz * slide; b.vz = fz * ahead + fx * slide;
  b.helm += (wheel - b.helm) * 8 * DT;
  const flow = Math.max(-1, Math.min(1, ahead / 6)), turn = -b.helm * TUNE.turn * (up ? TUNE.airTurn : (drift ? DRIFT.turn : 1) * (1 - (1 - TUNE.icyTurn) * ice)) * flow * (1 - TUNE.heavy * Math.min(1.4, Math.abs(ahead) / 30));
  b.spin += (turn - b.spin) * (up ? 2 : 7) * DT;
  b.yaw += b.spin * DT; b.x += b.vx * DT; b.z += b.vz * DT;
  if (b.boost > 0) b.boost--;
}

/** Follows the ground, leaves it over a crest and comes down on it again. */
function fall(course: Course, b: Boat) {
  // The walls beside the trail stop a scooter; they do not throw it into the air.
  const g = snowOf(course).at(b.x, b.z), rise = Math.min(g.dx * b.vx + g.dz * b.vz, roomOf(course, b) < 2.4 ? 1.5 : 9);
  b.vy -= TUNE.gravity * DT; b.y += b.vy * DT;
  if (b.y > g.y) {
    // The springs keep it down over small bumps.
    if (b.y < g.y + 0.05 && b.vy - rise < 0.45) { b.y = g.y; b.vy = rise; }
    return;
  }
  const into = rise - b.vy; b.y = g.y; b.vy = rise;
  if (into < 1.5) return;
  const speed = speedOf(b), fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), straight = speed > 6 && b.vx * fx + b.vz * fz > speed * 0.94;
  if (into > TUNE.soft) { const k = 1 - Math.min(0.35, (into - TUNE.soft) * TUNE.hard); b.vx *= k; b.vz *= k; }
  // Coming down softly on a slope with the skis straight ahead gives a push.
  else if (straight && into > 2.5) { b.vx += fx * TUNE.landing; b.vz += fz * TUNE.landing; }
}

/** Fish hang from lines over the trail. A bear that drives under one takes it. */
function catchFish(race: Race) {
  const order = ranking(race.boats).filter((n) => !race.boats[n]!.finish);
  race.fish.forEach((away, n) => {
    if (race.tick < away) return;
    const f = race.course.FISH[n]!.a; let least = Infinity, by: Boat | null = null;
    order.forEach((k, place) => { const b = race.boats[k]!, d = Math.hypot(b.x - f.x, b.z - f.z); if (b.fish < MOST_FISH && d < Math.min(least, reachOf(place, order.length))) { least = d; by = b; } });
    if (by) { (by as Boat).fish++; race.fish[n] = race.tick + FISH_AWAY; }
  });
}
export { REACH };

function cruise(course: Course, b: Boat, n: number) { const { gas, wheel } = decode(autopilot(course, b, (n - 3.5) * 1.7)); return encode(speedOf(b) > 11 ? 0 : gas, wheel); }

function step(race: Race, controls: readonly number[]): Bump[] {
  const bumps: Bump[] = [], { boats, course } = race;
  race.tick++;
  if (race.tick <= 0) return bumps;
  const before = boats.map((b) => b.progress), keys = boats.map((b, n) => (b.finish ? cruise(course, b, n) : controls[n] ?? IDLE)), tow = boats.map((_, n) => slipstream(race, n));
  boats.forEach((b, n) => drive(course, b, keys[n]!, tow[n]!));
  for (let i = 0; i < boats.length; i++) for (let j = i + 1; j < boats.length; j++) {
    if (boats[i]!.finish || boats[j]!.finish) continue;
    const power = hitBoats(boats[i]!, boats[j]!); if (power) bumps.push({ boat: i, power }, { boat: j, power });
  }
  boats.forEach((b, n) => {
    const { gas } = decode(keys[n]!), stone = hitIce(course, b, gas), power = Math.max(stone.power, follow(course, b, stone.held ? 0 : gas));
    fall(course, b);
    if (power) bumps.push({ boat: n, power });
    finishOf(race, b, before[n]!);
  });
  catchFish(race);
  return bumps;
}

export const SCOOTER: Rules = { step, flying, place: (course, b) => { b.y = snowOf(course).height(b.x, b.z); } };
