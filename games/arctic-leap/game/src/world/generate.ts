import { DT } from '../simulation/constants';
import { fishPose, floePose, floeTop, toLocal, toWorld, type Course, type Fish, type Floe } from '../simulation/course';
import { createRandom, headingOf, type Point } from '../simulation/math';
import { edgeInfo, FLOE_MODELS, FLOE_SHAPES, type FloeModel } from '../simulation/shapes';
import { predictJump, type JumpPrediction } from '../simulation/simulation';

export const DEFAULT_SEED = 20261227;
export const FLOE_COUNT = 10;
/** The course that a player gets who asks for none. */
export const LAUNCH_SEED = 20261230;
const PROFILES = ['legacy-v1', 'curved-v2', 'varied-v3'] as const;
export type CourseProfile = (typeof PROFILES)[number];
export const isCourseProfile = (value: unknown): value is CourseProfile => PROFILES.includes(value as CourseProfile);
/** The original default seed remains the reproducible ten-floe baseline, and every other seed keeps the course it had before there were more kinds of floe. */
export const courseProfile = (seed: number): CourseProfile => seed === DEFAULT_SEED ? 'legacy-v1' : seed === LAUNCH_SEED ? 'varied-v3' : 'curved-v2';

/** Open water kept between any two floes, and the widest gap a hop may ever have. */
export const GAP = { min: 1.2, max: 3.3 };
/** Conservative swept radius from the authoritative collision outline and both drift amplitudes. */
const sweptRadius = (f: Floe) => Math.max(...FLOE_SHAPES[f.model].outline.map(p => Math.hypot(p.x, p.z)))
  + Math.hypot(f.driftX.amplitude, f.driftZ.amplitude);
/** Every hop is checked at this spacing over this many seconds of drift. */
const CHECK = { seconds: 240, gapStep: 0.5, jumpStep: 4 };

const worldOutline = (floe: Floe, t: number): Point[] => {
  const pose = floePose(floe, t);
  return FLOE_SHAPES[floe.model].outline.map((p) => toWorld(pose, p.x, p.z));
};

/** Spares the slow `Math.hypot` where it cannot matter. The margin is far above rounding, so close calls still get the exact measure. */
const clearlyFarther = (dx: number, dz: number, distance: number) => dx * dx + dz * dz > distance * distance * (1 + 1e-9);

// Numerically equivalent closest-point candidates must retain traversal order.
// Node and Chromium can round hypot/trigonometry differently by a few ULPs;
// selecting a different point on parallel edges changes the fish path materially.
const CLOSEST_POINT_TIE_METRES = 1e-10;
const strictlyCloser = (distance: number, previous: number) => distance < previous - CLOSEST_POINT_TIE_METRES;

function nearestOnEdge(outline: Point[], p: Point): Point {
  let best = outline[0]!, distance = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!, b = outline[(i + 1) % outline.length]!, ex = b.x - a.x, ez = b.z - a.z;
    const f = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez)));
    const x = a.x + ex * f, z = a.z + ez * f, dx = x - p.x, dz = z - p.z;
    if (clearlyFarther(dx, dz, distance)) continue;
    const d = Math.hypot(dx, dz);
    if (strictlyCloser(d, distance)) { distance = d; best = { x, z }; }
  }
  return best;
}

/** Convex collision outlines: overlap and containment have zero gap, even if no vertex touches an edge. */
function overlaps(a: Point[], b: Point[]): boolean {
  return !separated(a, b) && !separated(b, a);
}

/** Whether a line along one of the edges of `polygon` keeps the two apart. */
function separated(polygon: Point[], other: Point[]): boolean {
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i]!, q = polygon[(i + 1) % polygon.length]!, nx = q.z - p.z, nz = p.x - q.x;
    let low = Infinity, high = -Infinity, otherLow = Infinity, otherHigh = -Infinity;
    for (const v of polygon) { const d = v.x * nx + v.z * nz; if (d < low) low = d; if (d > high) high = d; }
    for (const v of other) { const d = v.x * nx + v.z * nz; if (d < otherLow) otherLow = d; if (d > otherHigh) otherHigh = d; }
    if (high < otherLow || otherHigh < low) return true;
  }
  return false;
}

/** Closest points of two separate floes at time `t`; intersecting outlines have zero gap. */
export function gapBetween(a: Floe, b: Floe, t: number): { distance: number; from: Point; to: Point } {
  const pa = worldOutline(a, t), pb = worldOutline(b, t);
  if (overlaps(pa, pb)) return { distance: 0, from: pa[0]!, to: pb[0]! };
  let best = { distance: Infinity, from: pa[0]!, to: pb[0]! };
  const consider = (from: Point, to: Point) => {
    if (clearlyFarther(from.x - to.x, from.z - to.z, best.distance)) return;
    const distance = Math.hypot(from.x - to.x, from.z - to.z);
    if (strictlyCloser(distance, best.distance)) best = { distance, from, to };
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
      if (j > i + 1 && Math.hypot(a.anchor.x - b.anchor.x, a.anchor.z - b.anchor.z) > sweptRadius(a) + sweptRadius(b) + GAP.min) continue;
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
  for (const fish of course.fish) {
    // A metre beyond everything the ice can reach, the fish is clear of it at any time.
    const near = floes.filter((f) => Math.hypot(f.anchor.x - fish.center.x, f.anchor.z - fish.center.z) <= sweptRadius(f) + fish.span / 2 + 1);
    for (let t = 0; t <= CHECK.seconds; t += 6 * DT) {
      const p = fishPose(fish, t);
      for (const floe of near) {
        const local = toLocal(floePose(floe, t), p.x, p.z);
        if (edgeInfo(FLOE_SHAPES[floe.model].outline, local.x, local.z).inset > -FISH_CLEARANCE) return `fish ${fish.id} hits floe ${floe.id}`;
      }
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
class CoursePlacementError extends Error {}

export function generateCourse(seed: number, count = FLOE_COUNT, profile: CourseProfile = courseProfile(seed)): Course {
  if (profile === 'legacy-v1') return buildCourse(seed, count, profile, seed);
  if (!Number.isSafeInteger(seed) || !Number.isInteger(count) || count < 2 || count > 10) throw new RangeError(`${profile} requires an integer seed and 2–10 floes`);
  // Retry complete candidates, never silently return a legacy or partially validated course.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const candidate = buildCourse(seed, count, profile, (seed ^ Math.imul(attempt, 0x9e3779b1)) >>> 0);
      if (!courseProblem(candidate)) return candidate;
    } catch (error) {
      if (!(error instanceof CoursePlacementError)) throw error;
    }
  }
  throw new Error(`Seed ${seed}: no complete validated ${profile} course`);
}

/** The same course with ice that drifts and turns `pace` times as fast. Only some courses stay possible: check the result with `courseProblem`. */
export function quicken(course: Course, pace: number): Course {
  if (pace === 1) return course;
  const faster = (sway: Floe['turn']) => ({ ...sway, rate: sway.rate * pace });
  return { ...course, floes: course.floes.map((f) => ({ ...f, driftX: faster(f.driftX), driftZ: faster(f.driftZ), turn: faster(f.turn) })) };
}

/** The kinds of floe in the order of a varied course: all five come by before one returns, and never the same one twice in a row. */
function variedModels(count: number, random: () => number): FloeModel[] {
  const out: FloeModel[] = [];
  while (out.length < count) {
    const round = [...FLOE_MODELS];
    for (let i = round.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [round[i], round[j]] = [round[j]!, round[i]!]; }
    if (round[0] === out.at(-1)) round.push(round.shift()!);
    out.push(...round);
  }
  return out;
}

/** Moves a floe along the line from the one before it until this much water lies between the two at the start. A long floe reaches further when it points along the line than when it lies across it. */
function atGap(last: Floe, floe: Floe, turn: number, gap: number): Floe {
  const at = (distance: number): Floe => ({ ...floe, anchor: { x: last.anchor.x + Math.sin(turn) * distance, z: last.anchor.z + Math.cos(turn) * distance } });
  let near = 0, far = 14;
  for (let i = 0; i < 24; i++) {
    const middle = (near + far) / 2;
    if (gapBetween(last, at(middle), 0).distance < gap) near = middle; else far = middle;
  }
  return at(far);
}

function buildCourse(seed: number, count: number, profile: CourseProfile, streamSeed: number): Course {
  const random = createRandom(streamSeed), between = (lo: number, hi: number) => lo + (hi - lo) * random();
  const sway = (amplitude: number, periodLo: number, periodHi: number) =>
    ({ amplitude, rate: (2 * Math.PI) / between(periodLo, periodHi), phase: between(0, 2 * Math.PI) });
  const models = profile === 'varied-v3' ? variedModels(count, random) : null;
  const makeFloe = (id: number, anchor: Point): Floe => ({
    id, anchor,
    model: models?.[id] ?? (random() < 0.5 ? 'ice-floe-a' : 'ice-floe-b'),
    heading: between(-Math.PI, Math.PI),
    driftX: sway(between(0.15, 0.4), 11, 19),
    driftZ: sway(between(0.1, 0.3), 11, 19),
    turn: sway(between(0.05, 0.16), 14, 24),
  });

  let floes = [makeFloe(0, { x: 0, z: 0 })], fish: Fish[] = [];
  let bearing = 0;
  // Fixed seed-derived shape phase; do not consume additional draws in legacy-v1.
  const phase = profile === 'curved-v2' ? (seed >>> 0) % 2 * Math.PI : profile === 'varied-v3' ? between(0, 2 * Math.PI) : 0;
  for (let id = 1; id < count; id++) {
    let accepted = false;
    for (let attempt = 0; attempt < 300 && !accepted; attempt++) {
      const last = floes[id - 1]!;
      const progress = (id - 1) / Math.max(1, count - 2);
      const turn = profile === 'legacy-v1'
        ? Math.max(-0.6, Math.min(0.6, bearing * 0.5 + between(-0.45, 0.45)))
        : Math.max(-1, Math.min(1, 0.82 * Math.sin(phase + id * 0.95) + between(-0.18, 0.18)));
      // Increasing spacing preference, not a change to the authoritative jump rules.
      const distance = profile === 'legacy-v1' ? between(6.6, 8.6)
        : between(6.6 + 0.45 * progress, 7.8 + 0.8 * progress);
      const placed = makeFloe(id, { x: last.anchor.x + Math.sin(turn) * distance, z: last.anchor.z + Math.cos(turn) * distance });
      // Five sizes need a rule for the water between them, not between their centres. Later gaps are a little wider.
      const floe = profile === 'varied-v3' ? atGap(last, placed, turn, between(1.75 + 0.2 * progress, 2.3 + 0.35 * progress)) : placed;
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
    if (!accepted) throw new CoursePlacementError(`Seed ${seed}: no reachable place for floe ${id}`);
  }
  return { seed, floes, fish: [...fish, ...fish.map(followUp)] };
}
