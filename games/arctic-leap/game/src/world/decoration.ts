import { floePose, toLocal, type Course } from '../simulation/course';
import { createRandom, headingOf, lerp, wrapAngle, type Point } from '../simulation/math';
import { edgeInfo, FLOE_SHAPES, type FloeModel } from '../simulation/shapes';

/**
 * Where the scenery stands. It has no part in the rules: nothing here collides, and the course never reads it.
 * It draws from its own random stream, so it can change without changing any course.
 * Raise the global version only for an intentional change to every stream; use a
 * component version when revising just one part of the composition.
 */
export const DECORATION_VERSION = 1;
export const HORIZON_COMPOSITION_VERSION = 2;

/** Drifting ice surrounds this many floes from the start: the whole course. */
export const DRIFT_ICE_FLOES = Infinity;

/** Distances that keep scenery away from play, in metres. */
export const CLEARANCE = {
  /** From the widest reach of a drifting floe. */
  floe: 4,
  /** From the straight line of a jump, to each side. */
  hop: 4,
  /** From the circle in which a fish swims. */
  fish: 2.5,
  /** Icebergs, from the line through the floes; the camera trails the bear by 5.4 m. */
  berg: 7,
  /** Closer to the route than this, a piece of ice stays under `smallSize`. */
  small: 12,
  smallSize: 0.4,
} as const;

/** Highest that drifting ice may reach above flat water; all of a floe to land on lies about as high. */
export const ICE_TOP = 0.25;
/** Radius of a circle around each floe model, lip included. A and B share one, so that their courses keep their scenery. */
export const FLOE_RADIUS: Record<FloeModel, number> = { 'ice-floe-a': 3.1, 'ice-floe-b': 3.1, 'ice-floe-c': 3.2, 'ice-floe-d': 2.75, 'ice-floe-e': 3.35 };
/** Radius of a circle around the iceberg model at its natural size. */
const BERG_RADIUS = 13.5;
const PIECES_PER_FLOE = 40;

export interface IcePiece {
  /** 0 or 1: which of the two shapes. */
  readonly shape: number;
  readonly x: number; readonly z: number;
  /** Width, and height of the highest point above the water when level. */
  readonly size: number; readonly height: number;
  readonly yaw: number; readonly tilt: number; readonly tiltTowards: number;
  readonly sway: number; readonly rate: number; readonly phase: number;
  /** 0 is clear blue, 1 is grey-white. */
  readonly tone: number;
}
export interface NearBerg { readonly x: number; readonly z: number; readonly yaw: number; readonly scale: readonly [number, number, number]; readonly radius: number }
export type BergKind = 'table' | 'peaks' | 'wedge' | 'dome';
export interface FarBerg { readonly kind: BergKind; readonly x: number; readonly z: number; readonly yaw: number; readonly width: number; readonly depth: number; readonly height: number; readonly seed: number }
/** Bearings are headings: zero is +Z, positive towards +X. `half` is half the width of the arc. */
export interface Arc { readonly bearing: number; readonly half: number }
export interface Horizon { readonly seed: number; readonly calm: number; readonly glaciers: readonly Arc[]; readonly headlands: readonly Arc[] }

export interface Decoration {
  /** In random order, so that the first part of the list is an even thinning of the whole. */
  readonly ice: readonly IcePiece[];
  readonly nearBergs: readonly NearBerg[];
  readonly farBergs: readonly FarBerg[];
  readonly horizon: Horizon;
  /** On the last floe, in its own coordinates, beside the usual landing. */
  readonly flag: Point;
}

/** Distance from a point to the line through the floes. */
export function routeDistance(course: Course, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < course.floes.length; i++) best = Math.min(best, hopDistance(course, i, x, z));
  return best;
}

function hopDistance(course: Course, i: number, x: number, z: number): number {
  const a = course.floes[i]!.anchor, b = course.floes[i + 1]!.anchor, dx = b.x - a.x, dz = b.z - a.z;
  const u = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a.x - dx * u, z - a.z - dz * u);
}

/** Free water between a circle and everything the player uses, less the required clearance; negative is too close. */
export function spare(course: Course, x: number, z: number, radius: number): number {
  let best = Infinity;
  for (const f of course.floes) best = Math.min(best, Math.hypot(x - f.anchor.x, z - f.anchor.z) - FLOE_RADIUS[f.model] - Math.hypot(f.driftX.amplitude, f.driftZ.amplitude) - CLEARANCE.floe);
  for (const f of course.fish) best = Math.min(best, Math.hypot(x - f.center.x, z - f.center.z) - f.span / 2 - CLEARANCE.fish);
  return Math.min(best, routeDistance(course, x, z) - CLEARANCE.hop) - radius;
}

export interface IcePose { x: number; y: number; z: number; yaw: number; tilt: number; tiltTowards: number }
const BOB = 0.02;

/** Position of a piece at a game time. `y` is the height of its own waterline. */
export function icePose(p: IcePiece, t: number): IcePose {
  const a = p.rate * t + p.phase;
  return {
    x: p.x + p.sway * Math.sin(a), z: p.z + p.sway * Math.sin(a * 0.73 + 1.9),
    y: BOB * Math.sin(t * (1.5 - p.size * 0.5) + p.phase * 3),
    yaw: p.yaw + 0.35 * Math.sin(a * 0.6 + 0.7),
    tilt: p.tilt * (0.8 + 0.2 * Math.sin(t * 1.1 + p.phase * 5)), tiltTowards: p.tiltTowards,
  };
}

/** Highest point the piece can ever reach. */
export const iceTop = (p: IcePiece) => p.height + (p.size / 2) * Math.sin(p.tilt) + BOB;

export function decorate(course: Course, iceFloes = DRIFT_ICE_FLOES): Decoration {
  // One stream per part, so that adding a piece of ice does not move a mountain.
  const stream = (part: number, version = DECORATION_VERSION) => createRandom(Math.imul(course.seed ^ 0x5ce9e12f, 0x9e3779b1) + Math.imul(part, 0x632be5ab) + version);
  const last = course.floes.at(-1)!, before = course.floes.at(-2) ?? last, first = course.floes[0]!;
  const arrival = headingOf(last.anchor.x - before.anchor.x, last.anchor.z - before.anchor.z);
  const along = headingOf(last.anchor.x - first.anchor.x, last.anchor.z - first.anchor.z);
  return {
    ice: placeIce(course, iceFloes, stream(1)),
    nearBergs: placeNearBergs(course, along, arrival, stream(2)),
    farBergs: placeFarBergs(course, along, arrival, stream(3)),
    horizon: placeHorizon(along, stream(4, HORIZON_COMPOSITION_VERSION)),
    flag: placeFlag(course, arrival),
  };
}

function placeIce(course: Course, floes: number, random: () => number): IcePiece[] {
  const between = (lo: number, hi: number) => lo + (hi - lo) * random(), pieces: IcePiece[] = [];
  const count = Math.min(floes, course.floes.length);
  const add = (x: number, z: number, size: number) => {
    const sway = between(0.1, 0.35), reach = size * 0.75 + sway;
    if (spare(course, x, z, reach) < 0) return false;
    if (routeDistance(course, x, z) - reach < CLEARANCE.small) size = Math.min(size, CLEARANCE.smallSize * between(0.6, 0.98));
    if (pieces.some((p) => Math.hypot(p.x - x, p.z - z) < (p.size + size) * 0.6 + p.sway * 0.6)) return false;
    const tilt = between(0.06, 0.3) * (1 - size * 0.45);
    pieces.push({
      shape: random() < 0.5 ? 0 : 1, x, z, size, tilt, sway,
      height: Math.min(size * between(0.28, 0.5), ICE_TOP - BOB - (size / 2) * Math.sin(tilt) - 0.004),
      yaw: between(-Math.PI, Math.PI), tiltTowards: between(-Math.PI, Math.PI),
      rate: (2 * Math.PI) / between(24, 45), phase: between(0, 2 * Math.PI), tone: random(),
    });
    return true;
  };
  for (let i = 0; i < count; i++) {
    const floe = course.floes[i]!.anchor, wanted = (i + 1) * PIECES_PER_FLOE;
    // Broken ice gathers in loose bands: a larger piece with smaller ones downwind.
    for (let attempt = 0; attempt < 400 && pieces.length < wanted; attempt++) {
      const angle = between(-Math.PI, Math.PI), reach = 7.5 + 22 * random() ** 2.1, size = lerp(0.35, 0.9, random() ** 1.6);
      const x = floe.x + Math.sin(angle) * reach, z = floe.z + Math.cos(angle) * reach;
      if (!add(x, z, size)) continue;
      const wind = between(-0.5, 0.5) + 0.9, around = Math.floor(between(4, 15));
      for (let n = 0; n < around && pieces.length < wanted; n++) {
        const away = between(0.4, 4.2), side = between(-0.9, 0.9);
        add(x + Math.sin(wind) * away + Math.cos(wind) * side, z + Math.cos(wind) * away - Math.sin(wind) * side, lerp(0.15, 0.45, random() ** 1.1));
      }
    }
  }
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j]!, pieces[i]!];
  }
  return pieces;
}

/** Width of the quiet view behind the finish flag, to each side of the last jump. */
export const CALM = 0.24;

function placeNearBergs(course: Course, along: number, arrival: number, random: () => number): NearBerg[] {
  const between = (lo: number, hi: number) => lo + (hi - lo) * random(), bergs: NearBerg[] = [];
  const start = course.floes[0]!.anchor, end = course.floes.at(-1)!.anchor, side = random() < 0.5 ? 1 : -1;
  // From, metres ahead, metres to the side, size: large beyond the finish, one abeam, one behind the start.
  type Range = readonly [number, number];
  const wanted: readonly (readonly [Point, Range, Range, Range])[] = [
    [end, [48, 72], [30, 46], [1.25, 1.6]], [end, [16, 34], [-46, -28], [0.6, 0.85]],
    [start, [14, 34], [50, 70], [0.75, 1.05]], [start, [-72, -46], [-34, -8], [1.05, 1.4]],
  ];
  for (const [from, ahead, aside, size] of wanted) for (let attempt = 0; attempt < 160; attempt++) {
    const a = between(...ahead) + (attempt % 60) * 0.4 * Math.sign(ahead[0]), s = side * (attempt < 60 ? 1 : -1) * (between(...aside) + (attempt % 60) * 0.5 * Math.sign(aside[0])), scale = between(...size);
    const x = from.x + Math.sin(along) * a + Math.cos(along) * s, z = from.z + Math.cos(along) * a - Math.sin(along) * s, radius = BERG_RADIUS * scale;
    if (routeDistance(course, x, z) < radius + CLEARANCE.berg || bergs.some((b) => Math.hypot(b.x - x, b.z - z) < b.radius + radius + 8)) continue;
    const off = Math.abs(wrapAngle(headingOf(x - end.x, z - end.z) - arrival)), wide = Math.asin(Math.min(1, radius / Math.hypot(x - end.x, z - end.z)));
    if (off < CALM + wide) continue;
    // Mirrored and stretched, one model gives several outlines.
    bergs.push({ x, z, radius, yaw: between(-Math.PI, Math.PI), scale: [scale * between(0.8, 1) * (bergs.length % 2 ? -1 : 1), scale * between(0.75, 1.25), scale * between(0.85, 1)] });
    break;
  }
  return bergs;
}

function placeFarBergs(course: Course, along: number, arrival: number, random: () => number): FarBerg[] {
  const between = (lo: number, hi: number) => lo + (hi - lo) * random(), bergs: FarBerg[] = [], kinds: BergKind[] = ['table', 'peaks', 'wedge', 'dome'];
  const end = course.floes.at(-1)!.anchor, middle = course.floes[Math.floor(course.floes.length / 2)]!.anchor;
  // Uneven groups around the whole view.
  const groups = [0.55, -0.75, 1.75, -1.9, 2.9].map((b) => along + b + between(-0.22, 0.22));
  for (let n = 0; n < 13; n++) for (let attempt = 0; attempt < 40; attempt++) {
    const bearing = groups[Math.floor(random() ** 1.3 * groups.length)]! + between(-0.42, 0.42), distance = lerp(180, 450, random() ** 0.8);
    const x = middle.x + Math.sin(bearing) * distance, z = middle.z + Math.cos(bearing) * distance;
    const height = between(7, 13) + between(0, 17) * (distance / 450), kind = kinds[n % kinds.length]!;
    const width = height * (kind === 'table' ? between(3, 5) : kind === 'dome' ? between(2, 3) : between(1.4, 2.4));
    if (Math.abs(wrapAngle(headingOf(x - end.x, z - end.z) - arrival)) < CALM + width / distance) continue;
    if (bergs.some((b) => Math.abs(wrapAngle(headingOf(b.x - middle.x, b.z - middle.z) - bearing)) < 0.05)) continue;
    bergs.push({ kind, x, z, height, width, depth: width * between(0.5, 0.8), yaw: between(-Math.PI, Math.PI), seed: Math.floor(random() * 1e6) });
    break;
  }
  return bergs;
}

/**
 * Three distinct coastal arrangements: a broken fjord, a broad glacial coast,
 * and separated glacier tongues. Keep the route-facing vista quiet, with
 * larger landmarks to either side and less regular spacing around the horizon.
 * The renderer still receives exactly three glacier and four headland arcs.
 */
const HORIZON_LAYOUTS = [
  { glaciers: [[-0.98, 0.36], [2.75, 0.50], [1.35, 0.20]], headlands: [[0.86, 0.13], [-1.52, 0.17], [1.85, 0.22], [-2.35, 0.12]] },
  { glaciers: [[1.14, 0.48], [-2.65, 0.32], [-1.35, 0.25]], headlands: [[-0.87, 0.13], [1.90, 0.20], [2.65, 0.22], [-1.95, 0.15]] },
  { glaciers: [[-1.25, 0.53], [1.80, 0.38], [2.95, 0.22]], headlands: [[0.90, 0.16], [-0.86, 0.12], [-2.05, 0.23], [2.45, 0.16]] },
] as const;

export function placeHorizon(along: number, random: () => number): Horizon {
  const between = (lo: number, hi: number) => lo + (hi - lo) * random();
  const seed = Math.floor(random() * 1e6);
  const layout = HORIZON_LAYOUTS[Math.floor(random() * HORIZON_LAYOUTS.length)]!;
  const arc = ([bearing, half]: readonly [number, number]): Arc => ({
    bearing: wrapAngle(along + bearing + between(-0.15, 0.15)), half: half * between(0.85, 1.15),
  });
  return { seed, calm: along, glaciers: layout.glaciers.map(arc), headlands: layout.headlands.map(arc) };
}

function placeFlag(course: Course, arrival: number): Point {
  const floe = course.floes.at(-1)!, pose = floePose({ ...floe, driftX: { ...floe.driftX, amplitude: 0 }, driftZ: { ...floe.driftZ, amplitude: 0 }, turn: { ...floe.turn, amplitude: 0 } }, 0);
  // Ahead and to the left: the bear lands near the middle, and the camera looks over its left shoulder.
  const heading = arrival + 0.75;
  for (let reach = 2.2; ; reach -= 0.05) {
    const p = toLocal(pose, pose.x + Math.sin(heading) * reach, pose.z + Math.cos(heading) * reach);
    if (reach <= 1 || edgeInfo(FLOE_SHAPES[floe.model].outline, p.x, p.z).inset >= 0.35) return p;
  }
}
