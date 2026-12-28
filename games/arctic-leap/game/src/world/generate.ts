import { DT } from '../simulation/constants';
import { fishPose, floePose, floeTop, toLocal, toWorld, type Course, type Fish, type Floe } from '../simulation/course';
import { createRandom, headingOf, type Point } from '../simulation/math';
import { edgeInfo, FLOE_SHAPES } from '../simulation/shapes';
import { predictJump, type JumpPrediction } from '../simulation/simulation';

export const DEFAULT_SEED = 20261227;
export const FLOE_COUNT = 10;

/** Open water kept between any two floes, and the widest gap a hop may ever have. */
export const GAP = { min: 1.2, max: 3.3 };
/** Floes this far apart cannot come close: twice the largest radius (3.1 m) and drift (0.5 m), plus the minimum gap. */
const FAR_APART = 8.5;
/** Every hop is checked at this spacing over this many seconds of drift. */
const CHECK = { seconds: 240, gapStep: 0.5, jumpStep: 4 };

const worldOutline = (floe: Floe, t: number): Point[] => {
  const pose = floePose(floe, t);
  return FLOE_SHAPES[floe.model].outline.map((p) => toWorld(pose, p.x, p.z));
};

function nearestOnEdge(outline: Point[], p: Point): Point {
  let best = outline[0]!, distance = Infinity;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!, ex = b.x - a.x, ez = b.z - a.z;
    const f = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez)));
    const q = { x: a.x + ex * f, z: a.z + ez * f }, d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d < distance) { distance = d; best = q; }
  });
  return best;
}

/** Closest points of two separate floes at time `t`. */
export function gapBetween(a: Floe, b: Floe, t: number): { distance: number; from: Point; to: Point } {
  const pa = worldOutline(a, t), pb = worldOutline(b, t);
  let best = { distance: Infinity, from: pa[0]!, to: pb[0]! };
  const consider = (from: Point, to: Point) => {
    const distance = Math.hypot(from.x - to.x, from.z - to.z);
    if (distance < best.distance) best = { distance, from, to };
  };
  for (const p of pa) consider(p, nearestOnEdge(pb, p));
  for (const p of pb) consider(nearestOnEdge(pa, p), p);
  return best;
}

/** `middle` is where the jump crosses the middle of the gap. */
export interface Hop { from: Point; yaw: number; charge: number; middle: Point; prediction: JumpPrediction }

/** A comfortable jump from floe to floe at time `t`, found with the game's own jump code; null if there is none. */
export function findHop(course: Course, from: Floe, to: Floe, t: number, pitch = Math.PI / 4): Hop | null {
  const gap = gapBetween(from, to, t), pose = floePose(from, t), goal = floePose(to, t);
  const yaw = headingOf(goal.x - gap.from.x, goal.z - gap.from.z);
  // Take off just inside the edge.
  const local = toLocal(pose, gap.from.x, gap.from.z), edge = edgeInfo(FLOE_SHAPES[from.model].outline, local.x, local.z);
  const start = toWorld(pose, local.x + edge.nx * 0.15, local.z + edge.nz * 0.15);
  const half = ((gap.from.x + gap.to.x) / 2 - start.x) * Math.sin(yaw) + ((gap.from.z + gap.to.z) / 2 - start.z) * Math.cos(yaw);
  // Fish leap here: a good jump passes over it, and it stays clear of the ice.
  const middle = { x: start.x + Math.sin(yaw) * half, z: start.z + Math.cos(yaw) * half };
  let best: Hop | null = null;
  // Landing depth has a single peak, so search downwards and stop once past it.
  for (let step = 10; step >= 0; step--) {
    const charge = step / 10, prediction = predictJump(course, t, from, { x: start.x, y: floeTop(from), z: start.z }, charge, yaw, pitch);
    if (prediction.floe !== to.id || prediction.verdict !== 'safe') { if (best) break; continue; }
    if (best && prediction.inset <= best.prediction.inset) break;
    best = { from: start, yaw, charge, middle, prediction };
  }
  return best;
}

/** Furthest a fish may leap from that point while the floes drift. */
const FISH_OFF_LINE = 0.65;

/** Water kept between the middle of a fish and the edge the bear can stand on. */
const FISH_CLEARANCE = 0.1;

/** Why a course is unusable, or null when every floe stays separate and every hop stays possible in both directions. */
export function courseProblem(course: Course): string | null {
  const { floes } = course;
  for (let t = 0; t <= CHECK.seconds; t += CHECK.gapStep) {
    for (let i = 0; i < floes.length; i++) for (let j = i + 1; j < floes.length; j++) {
      const a = floes[i]!, b = floes[j]!;
      if (j > i + 1 && Math.hypot(a.anchor.x - b.anchor.x, a.anchor.z - b.anchor.z) > FAR_APART) continue;
      const { distance } = gapBetween(a, b, t);
      if (distance < GAP.min) return `floes ${i} and ${j} come too close`;
      if (j === i + 1 && distance > GAP.max) return `gap ${i} to ${j} becomes too wide`;
    }
  }
  for (let t = 0; t <= CHECK.seconds; t += CHECK.jumpStep) {
    for (let i = 0; i + 1 < floes.length; i++) {
      const hop = findHop(course, floes[i]!, floes[i + 1]!, t), fish = course.fish[i];
      if (!hop) return `no jump from ${i} to ${i + 1}`;
      if (fish && Math.hypot(hop.middle.x - fish.center.x, hop.middle.z - fish.center.z) > FISH_OFF_LINE) return `fish ${i} leaps out of reach`;
      if (!findHop(course, floes[i + 1]!, floes[i]!, t)) return `no jump back from ${i + 1} to ${i}`;
    }
  }
  for (const fish of course.fish) for (let t = 0; t <= CHECK.seconds; t += 6 * DT) {
    const p = fishPose(fish, t);
    for (const floe of floes) {
      const local = toLocal(floePose(floe, t), p.x, p.z);
      if (edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z).inset > -FISH_CLEARANCE) return `fish ${fish.id} hits floe ${floe.id}`;
    }
  }
  return null;
}

/**
 * A second chance in the same gap: the same path half a cycle later, so the two never leap together or meet under water.
 * Made from the first fish without drawing random numbers, so a seed keeps its course.
 */
const followUp = (first: Fish, _: number, all: readonly Fish[]): Fish => ({ ...first, id: first.id + all.length, offset: (first.offset + first.period / 2) % first.period });

/** Builds a course floe by floe, keeping only additions that pass the full check. */
export function generateCourse(seed: number, count = FLOE_COUNT): Course {
  const random = createRandom(seed), between = (lo: number, hi: number) => lo + (hi - lo) * random();
  const sway = (amplitude: number, periodLo: number, periodHi: number) =>
    ({ amplitude, rate: (2 * Math.PI) / between(periodLo, periodHi), phase: between(0, 2 * Math.PI) });
  const makeFloe = (id: number, anchor: Point): Floe => ({
    id, anchor,
    model: random() < 0.5 ? 'ice-floe-a' : 'ice-floe-b',
    heading: between(-Math.PI, Math.PI),
    driftX: sway(between(0.15, 0.4), 11, 19),
    driftZ: sway(between(0.1, 0.3), 11, 19),
    turn: sway(between(0.05, 0.16), 14, 24),
  });

  let floes = [makeFloe(0, { x: 0, z: 0 })], fish: Fish[] = [];
  let bearing = 0;
  for (let id = 1; id < count; id++) {
    let accepted = false;
    for (let attempt = 0; attempt < 300 && !accepted; attempt++) {
      const last = floes[id - 1]!, turn = Math.max(-0.6, Math.min(0.6, bearing * 0.5 + between(-0.45, 0.45))), distance = between(6.6, 8.6);
      const floe = makeFloe(id, { x: last.anchor.x + Math.sin(turn) * distance, z: last.anchor.z + Math.cos(turn) * distance });
      const pairFloes = [{ ...last, id: 0 }, { ...floe, id: 1 }], period = between(3.6, 4.8);
      const open: Course = { seed, floes: pairFloes, fish: [] }, center = { x: 0, z: 0 }, samples = 12;
      let missing = false;
      // The average meeting point while the two floes drift.
      for (let i = 0; i < samples && !missing; i++) {
        const hop = findHop(open, pairFloes[0]!, pairFloes[1]!, i * 5.3);
        if (!hop) { missing = true; continue; }
        center.x += hop.middle.x / samples;
        center.z += hop.middle.z / samples;
      }
      if (missing) continue;
      const crossing: Fish = {
        id: id - 1, gap: id - 1,
        center,
        heading: turn + (random() < 0.5 ? 1 : -1) * (Math.PI / 2),
        span: between(1.1, 1.5), period, offset: between(0, period),
      };
      // Only the new pair can introduce a problem that the previous check did not cover, apart from overlaps with older floes.
      const older = floes.slice(0, -1).some((f) => gapBetween(f, floe, 0).distance < GAP.min + 1.5);
      if (older) continue;
      const pair: Course = { seed, floes: pairFloes, fish: [{ ...crossing, id: 0, gap: 0 }] };
      if (courseProblem(pair)) continue;
      floes = [...floes, floe];
      fish = [...fish, crossing];
      bearing = turn;
      accepted = true;
    }
    if (!accepted) throw new Error(`Seed ${seed}: no reachable place for floe ${id}`);
  }
  return { seed, floes, fish: [...fish, ...fish.map(followUp)] };
}
