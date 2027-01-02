/**
 * A stage: a road ploughed over the frozen fjord, with the land around it, made from one of the courses in `courses.ts`.
 * The origin lies in the middle of the land; in the fjord of the Arctic Factory that is the point FJORD. North, up the fjord, is -z.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import { groundOf, type Area, type Ground } from '../../../../arctic-engine/sim/ground.ts';
import { ASPHALT, between, DEEP, ICE, LOOSE, PACKED, type Surface } from '../../../../arctic-engine/sim/car.ts';
import { notesOf, type Note } from '../../../../arctic-engine/sim/pace-notes.ts';
import { roadOf, type Road } from '../../../../arctic-engine/sim/road.ts';
import { FIRM, HALF, HEATH, looseAt, OLD_SNOW, SHOULDER, STONES } from './gravel.ts';
import { COURSES, LAND, type Course, type Hills, type CourseId } from './courses.ts';
import { INTERMEDIATE, type Level } from './levels.ts';
import { sceneryOf } from './scenery.ts';
import { solidOf, type Solid } from './solid.ts';
import type { Cavern } from './cavern.ts';
import { wallsOf, type Walls } from './snow-walls.ts';
import { bareOf, type Blowing } from './wind.ts';

export { LAND };
/** Where the origin of the stage lies in the landscape that the README names, in metres. */
export const FJORD = [35, -3740] as const;
/** Metres between the points of the heights. */ export const CELL = 1;
/** Half the width of the ploughed road, and metres from its middle to the foot of the snow bank. */
export const LANE = 3.6, EDGE = 5;
/** Metres from the middle of a bridge to its railings, to the edge of what a wheel can stand on, and from which a car has left it. */ export const RAIL = 3.6, DECK = 3.9, OFF = 6;
/** The same for a bridge that hangs on cables: a wider road, and behind its left railing a path, so the middle of the bridge lies to the left of that of the road. `outer`: the railings at the edges of the deck. */ export const HUNG = { rail: 4.6, deck: [-10.4, 7.4], off: 11.5, outer: [-10.1, 7.1], middle: -1.5 } as const;
/** Half the width of the asphalt, where there is some. */ export const TAR = 4.2;
/** Asphalt on which melt water stands. */ export const WET: Surface = { grip: 0.83, peak: 0.1, sliding: 0.8, drag: 0.014, plough: 0.0006 };
/** Height of the sea ice over the water. */ const SHEET = 0.45;
/** The way the wind blows, down the fjord, and its speed. */
export const WIND = { x: 0.28, z: 0.96, speed: 4.2 } as const;
/** Metres from the road from which a car is put back on it by itself, and the same where the land drops away beside it. */ export const LOST = 30, WALL = 15;
/** The icebreaker that lies frozen in beside the road: nothing is piled up there. */
export const SHIP = { x: 170, z: 410, clear: 62 } as const;

export interface Tunnel { readonly from: number; readonly to: number; /** Metres of concrete that stand out before its end. */ readonly hood: number; /** The cavern in it, and all sizes. */ readonly cavern: Cavern; dug(x: number, z: number): number }
export interface Stage {
  readonly id: CourseId; readonly name: string; /** One line for the menu. */ readonly about: string; /** Whose measurements it is made from, for the menu; empty for an invented road. */ readonly credit: string; readonly land: Area; /** Left out on the sea ice. */ readonly hills: Hills | undefined; readonly road: Road; /** What a car stands on, with the decks of the bridges. */ readonly ground: Ground; /** The land alone, which goes on under the bridges. */ readonly bed: Ground; /** From and to, in metres along the road. */ readonly bridges: readonly (readonly [from: number, to: number])[]; /** From and to, in metres along the road, where it lies in a mountain; and there how far a place is outside of what was dug out, below zero inside. */ readonly tunnel: Tunnel | null; /** Height of the land as it was before the tunnel was dug: what lies over it. */ over(x: number, z: number): number; /** The road is bare asphalt or gravel. */ readonly paved: boolean; /** It is gravel: how loose it lies at a place, 0 to 1. Null where there is none. */ readonly gravel: ((x: number, z: number) => number) | null; /** Half the width of the asphalt or gravel, and metres from the middle of the road to where the land or its bank begins. */ readonly half: number; readonly edge: number; /** Whether a place may lie within forty metres of the road. */ beside(x: number, z: number): boolean; /** Height of the middle of the road. */ level(s: number): number; readonly notes: readonly Note[];
  /** Metres along the road: where the clock starts, where a time is taken on the way, and where it stops. */ readonly start: number; readonly splits: readonly number[]; readonly finish: number;
  /** How hard it is: Intermediate, unless `atLevel` made another of it. */ readonly skill: Level;
  /** The slowest times for gold, silver and bronze, in ticks of the rules. */ readonly medals: readonly [number, number, number];
  /** Share of bare ice at a place. */ ice(x: number, z: number): number;
  /** Height of the water over or under a place, far below everything where there is none. */ water(x: number, z: number): number;
  /** Open water lies around the land, with its surface at 0. */ readonly sea: boolean; /** The bridges hang on cables. */ readonly hung: boolean; /** The road ends before the closed mouth of another tunnel. */ readonly shut: boolean; /** Metres from the middle of a bridge: as RAIL, DECK and OFF, or as HUNG. */ readonly across: { readonly rail: number; readonly deck: readonly [left: number, right: number]; readonly off: number };
  /** Wind that pushes the car, or null. */ readonly wind: Blowing | null;
  /** Arches and low walls of stone. */ readonly stone: boolean; /** Rails of steel where the land drops away. */ readonly guard: boolean; /** Guard stones, walls of concrete and a railing of steel stand in place of those walls. */ readonly fenced: boolean;
  /** The walls of snow between which the road lies, or null. */ readonly walls: Walls | null;
  /** Where the snow has gone from the land, 0 to 1, or null. */ readonly heath: ((x: number, z: number) => number) | null;
  /** What stands beside the road. */ readonly solid: Solid;
  /** Metres from the road from which a car is put back: LOST, and OFF beside a bridge, so nobody gets under one. */ lost(s: number): number;
  /** What a wheel stands on. */ surface(x: number, z: number): Surface;
}

function make(id: CourseId): Stage {
  const course: Course = COURSES.find((c) => c.id === id)!, road = roadOf(course.points), { length } = road, { land, hills, tar } = course, real = tar?.credit !== undefined, bridges = (tar?.bridges ?? []).map(([a, b]) => [a * length, b * length] as const);
  /** How far a place lies on a bridge, in metres from its nearer end; below zero before and after it. */
  const onBridge = (s: number) => bridges.reduce((most, [a, b]) => Math.max(most, Math.min(s - a, b - s)), -Infinity);
  const gravel = tar?.gravel, half = gravel ? HALF : TAR, edge = gravel ? SHOULDER : EDGE, across = tar?.hung ? HUNG : { rail: RAIL, deck: [-DECK, DECK] as const, off: OFF }, inside = tar?.tunnel && { from: tar.tunnel.from * length, to: tar.tunnel.to * length };
  const cavern = tar?.tunnel?.cavern, tunnel: Tunnel | null = inside && cavern ? { ...inside, cavern, hood: tar?.hung ? cavern.hood.deep : 0, dug(x, z) { const { s, far } = road.locate(x, z); return cavern.dugOf(x, z, s > inside.from && s < inside.to ? far : 1e3); } } : null;
  /** Metres to the tunnel along the road: below zero in it. */ const toTunnel = (s: number) => (inside ? Math.max(inside.from - s, s - inside.to) : Infinity);
  // The road climbs with the land, but evens out what is too steep or too uneven: every ten metres the mean of what lies within a hundred.
  const climb = tar ? null : hills ? Array.from({ length: Math.ceil(length / 10) + 2 }, (_, n) => { let sum = 0, all = 0; for (let d = -100; d <= 100; d += 5) { const p = road.pointAt(n * 10 + d), w = 1 - Math.abs(d) / 105; sum += w * hills.height(p.x, p.z); all += w; } return sum / all; }) : null;
  const climbed = (s: number) => { const list = tar?.heights ?? climb; return list ? through(list, tar ? Math.min(1, s / length) * (list.length - 1) : s / 10) : 0; };
  const through = (climb: readonly number[], at: number) => { const f = Math.max(0, at), i = Math.min(climb.length - 2, Math.floor(f)), u = Math.min(1, f - i), [a, b, c, d] = [climb[Math.max(0, i - 1)]!, climb[i]!, climb[i + 1]!, climb[Math.min(climb.length - 1, i + 2)]!]; return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))); };
  const swept = (s: number) => { let most = 0; for (const [a, b] of course.swept) most = Math.max(most, smooth(a * length - 8, a * length + 8, s) * (1 - smooth(b * length - 8, b * length + 8, s))); return most; };
  // Nothing lies on the asphalt of the real road.
  const level = (s: number) => { if (real) return climbed(s); let y = tar ? 0 : SHEET + 0.5; for (const [part, half, high] of course.rises) { const d = Math.abs(s - part * length) / half; if (d < 1) y += high * (1 - smooth(0, 1, d)); } return tar ? y + climbed(s) : y + (rolling(s * 0.06, 3, 21) - 0.5) * 0.24 + climbed(s); };
  const ice = (x: number, z: number) => {
    if (hills?.ocean || gravel) return 0;
    const { s, far } = road.locate(x, z); if (toTunnel(s) < 0 && far < 40) return 0;
    if (far < EDGE + 1) return swept(s) * (0.35 + 0.65 * smooth(0.28, 0.5, rolling(x * 0.13, z * 0.05, 31))) * (1 - smooth(LANE - 0.2, LANE + 1, far));
    // Clear ice between the drifts, farther out, and never on a shore.
    return smooth(course.clear, course.clear + 0.08, rolling(x * 0.022, z * 0.014, 32)) * smooth(EDGE + 14, EDGE + 26, far) * (hills?.lake ? smooth(1.2, 0.3, hills.height(x, z)) : 1);
  };
  const calm = real ? 0.3 : 1, stone = !!tar?.stone, guard = !!tar?.guard, sheer = stone || guard;
  /** The land without the road. */ const over = (x: number, z: number, far = road.locate(x, z).far) => {
    const along = x * WIND.x + z * WIND.z, across = z * WIND.x - x * WIND.z;
    // The land: drifts that lie along the wind, and ridges where the ice was pressed together under the snow.
    const ridge = 1 - Math.abs(rolling(across * 0.011 + 7, along * 0.006, 41) * 2 - 1), open = smooth(EDGE + 3, EDGE + 30, far), ship = hills ? 1 : smooth(SHIP.clear - 12, SHIP.clear + 20, Math.hypot(x - SHIP.x, (z - SHIP.z))), rim = smooth(4, 46, Math.min(x - land.x, land.x + land.w - x, z - land.z, land.z + land.h - z));
    const high = hills?.height(x, z) ?? 0; return (hills?.ocean || hills?.around ? 0 : SHEET) + calm * ((rolling(across * 0.045, along * 0.016, 42) * 1.5 + rolling(across * 0.16, along * 0.05, 43) * 0.45) * (0.45 + 0.55 * open) + smooth(0.8, 0.97, ridge) * course.ridges * open * rolling(x * 0.07, z * 0.07, 44)) * (0.2 + 0.8 * ship) * rim + high - (hills?.ocean?.(x, z) ?? 0);
  };
  const start = 20, finish = length - (tar?.rest ?? 70), clock = finish - start;
  // No wall at the gates and before the lodge.
  const walls = course.cut ? wallsOf(road, hills!.height, level, (s, way) => { const p = road.pointAt(s, way * 20); return Math.min(smooth(14, 40, s - start), smooth(40, 62, finish - s), ...[1, 2].map((k) => smooth(8, 22, Math.abs(start + (clock * k) / 3 - s))), ...(hills!.lodge ?? []).map((h) => smooth(34, 52, Math.hypot(h.x - p.x, h.z - p.z)))); }) : null;
  /** Whether a place may lie within forty metres of the road, looked up in squares: where it does not, the land is as it was, and nobody need look for the nearest place of the road. */
  const SQUARE = 20, squares = new Set<number>(), beside = (x: number, z: number) => squares.has(Math.floor(x / SQUARE) * 65536 + Math.floor(z / SQUARE)); for (const p of road.line) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) squares.add((Math.floor(p.x / SQUARE) + i) * 65536 + Math.floor(p.z / SQUARE) + j);
  /** Rows of guard stones, those of the register first. */
  const guards = gravel ? [...gravel.guards] as (readonly [number, number, number])[] : [], guarded = (s: number, way: number) => guards.some(([a, b, k]) => k === way && s > a - 2 && s < b + 2);
  // The register has not every row that photographs show. So more stand where the land falls away for at least twenty metres, and short gaps between two rows are closed.
  if (gravel) for (const way of [-1, 1]) {
    const falls = Array.from({ length: Math.floor(length / 5) }, (_, n) => { const p = road.pointAt(n * 5, way * 8); return guarded(n * 5, way) || climbed(n * 5) - hills!.height(p.x, p.z) > 2; });
    for (let n = 0, from = -1; n <= falls.length; n++) { if (falls[n] || (falls[n + 1] && from >= 0)) { if (from < 0) from = n; } else if (from >= 0) { if (n - from >= 5) for (let a = from * 5; a < n * 5; a += 5) if (!guarded(a + 2.5, way)) guards.push([a, a + 5, way]); from = -1; } }
  }
  const bed = groundOf(land, CELL, (x, z) => {
    const flat = hills?.plain?.(x, z); if (flat) return -flat;
    if (!tunnel && !beside(x, z)) return over(x, z, 1e3);
    const { s, side, far } = road.locate(x, z), way = side < 0 ? -1 : 1, wild = over(x, z, far), near = toTunnel(s);
    // What was dug out lies open from above here; a roof in the shape of the land covers it.
    if (tunnel) { const dug = near < 0 || near === 0 ? tunnel.dug(x, z) : Infinity; if (near <= 0 && dug < 7) { const floor = level(s) - 0.5; return floor + (wild - floor) * smooth(1.2, 6.8, dug); } }
    if (far > EDGE + 26) return wild;
    // Bends lean inwards a little. The sides are loose, and the plough has thrown up a wall.
    const deck = onBridge(s), blend = real ? 7 : 24 - 17 * smooth(70, 15, near), turned = road.bend(s) * (1 - smooth(-20, -4, deck)) * (tar && !real ? smooth(0, 30, near) : 1), own = level(s) - Math.max(-0.05, Math.min(0.05, turned * 1.6)) * Math.max(-7, Math.min(7, side)), rough = gravel ? (rolling(x * 0.62, z * 0.62, 45) - 0.5) * (0.05 + 0.1 * smooth(half - 0.3, edge, far)) : (rolling(x * 0.45, z * 0.45, 45) - 0.5) * (tar ? 0.15 * smooth(TAR, TAR + 1, far) : 0.03 + 0.12 * smooth(LANE - 0.6, LANE + 1, far));
    const wall = gravel ? 0 : smooth(EDGE - 1, EDGE + 1.4, far) * (0.95 + (rolling(s * 0.1, way * 9, 46) - 0.4) * 0.9) * (1 - smooth(EDGE + 2, EDGE + 7, far)) * smooth(0, 24, s) * (1 - smooth(length - 20, length, s)) * (1 - smooth(-45, -28, deck)) * smooth(2, 16, near) * (sheer ? 0.12 : walls || hills?.thawed ? 0.3 : 1);
    if (walls) {
      // The step itself is drawn and hit as a wall; behind its edge the land lies as high as the wall, and comes down to what was measured.
      const h = walls.high(s, way), face = walls.face(s, way), away = smooth(face + 4, face + 13 + 4 * h, far), base = own + rough + wall, high = base + (h - 0.08) * smooth(face + 2, face + 3.6, far); return h > 0 ? high + (wild - high) * away : base + (wild - base) * smooth(EDGE + 1.5, EDGE + 14, far);
    }
    // Under a bridge the road ends just below the deck, and the real land goes on.
    return own + rough - 0.5 * smooth(1.2, 2.8, deck) + wall + (wild - own) * Math.max(sheer ? smooth(EDGE + 0.5, EDGE + 4.2, far) : /* Under guard stones the road stands on a wall of stones without mortar, and the land begins at its foot. */ gravel ? (wild < own && guarded(s, way) ? smooth(edge + 0.7, edge + 2.6, far) : smooth(edge, edge + 6.5, far)) : smooth(EDGE + 1.5, EDGE + blend, far), smooth(1.2, 6, deck));
  });
  const ground: Ground = !bridges.length && !tunnel ? bed : {
    area: bed.area, cell: bed.cell, get grid() { return bed.grid; }, height: (x, z) => ground.at(x, z).y,
    at(x, z) { const { s, side, far, tx, tz } = road.locate(x, z); if (tunnel && toTunnel(s) < 0 ? tunnel.dug(x, z) > 0.6 : side < across.deck[0] || side > across.deck[1] || onBridge(s) < 0) { const land = bed.at(x, z), y = far > edge ? hills?.found?.planks(x, z) ?? 0 : 0; return y > 0 && y > land.y ? { y, dx: 0, dz: 0 } : land; } const rise = level(s + 0.5) - level(s - 0.5), up = (x: number, z: number, far = road.locate(x, z).far) => (tunnel && toTunnel(s) < 0 ? tunnel.cavern.kerbOf(x, z, far) : 0), own = up(x, z, far);
      // On the face of a kerb a wheel stands on a slope.
      const steep = own > 0 && own < (tunnel!.cavern.measured ? Infinity : tunnel!.cavern.kerb.high * 0.999) ? [(up(x + 0.02, z) - up(x - 0.02, z)) * 25, (up(x, z + 0.02) - up(x, z - 0.02)) * 25] as const : [0, 0] as const; return { y: level(s) + own, dx: rise * tx + steep[0], dz: rise * tz + steep[1] }; },
  };
  /** No heath in a bank of snow that the plough has left. */ const heath = walls && hills?.heath ? (x: number, z: number) => { const open = hills.heath!(x, z); if (!open || !beside(x, z)) return open; const { s, side, far } = road.locate(x, z); return open * (walls.high(s, side) > 0 ? smooth(11, 20, far) : 1); } : null;
  const surface = (x: number, z: number) => {
    const { s, side, far } = road.locate(x, z); if (tunnel && toTunnel(s) < 0 && tunnel.dug(x, z) < 1) return ASPHALT;
    if (gravel) { const on = between(between(FIRM, STONES, looseAt(s, side < 0 ? -far : far, road.bend(s))), HEATH, smooth(half - 0.1, half + 0.6, far)), old = far > half ? hills!.thawed?.(x, z) ?? 0 : 0; return between(on, OLD_SNOW, old * smooth(edge, edge + 0.8, far)); }
    if (hills?.found && far > edge) { const y = hills.found.planks(x, z); if (y > 0 && y > bed.height(x, z)) return PACKED; }
    if (tar?.hung && onBridge(s) > 0 && side > HUNG.deck[0] && side < HUNG.deck[1]) return ASPHALT; const on = between(between(tar ? ASPHALT : PACKED, LOOSE, tar ? smooth(TAR - 0.2, TAR + 0.2, far) : smooth(LANE - 0.7, LANE + 0.5, far)), DEEP, smooth(EDGE - 0.4, EDGE + 1.2, far)); if (hills?.thawed && !walls) return between(between(ASPHALT, HEATH, smooth(TAR - 0.2, TAR + 0.2, far)), OLD_SNOW, far > EDGE ? hills.thawed(x, z) * smooth(EDGE, EDGE + 0.8, far) : 0); if (walls) return far < TAR ? between(on, WET, walls.wet(s, side)) : between(on, LOOSE, far > EDGE ? heath!(x, z) : 0); return between(on, ICE, far > EDGE + 12 ? 0 : ice(x, z));
  };
  // How much of the wind reaches the road, every five metres.
  const { wind } = course; let reach: number[] | null = null;
  const blowing: Blowing | null = wind ? { ...wind, bare(s) { reach ??= Array.from({ length: Math.ceil(length / 5) + 2 }, (_, n) => bareOf(wind, road.pointAt(n * 5), level(n * 5), hills?.height ?? (() => 0))); const at = Math.max(0, Math.min(reach.length - 1.001, s / 5)), n = Math.floor(at); return reach[n]! + (reach[n + 1]! - reach[n]!) * (at - n); } } : null;
  // The notes read the smooth height, or every lump would be a crest.
  // Where one leg lies just above another, a gate goes on along the road until its posts stand clear of both.
  const free = (s: number): number => ([-1, 1].every((way) => { const p = road.pointAt(s, way * (EDGE + 1.6)); return road.locate(p.x, p.z).far > EDGE + 1.3; }) ? s : free(s + 10));
  const notes = notesOf(road, { height: level, speed: 27 }), splits = tar?.splits ? tar.splits.map((u) => u * length) : inside ? [inside.from - 45, Math.max(inside.to, ...bridges.map(([, b]) => b)) + 45] : [start + clock / 3, start + (clock * 2) / 3].map((s) => (sheer ? free(s) : s)), places = { road, ground, notes, edge, ...(gravel ? { guards } : {}), every: course.heaps, stones: !!hills && !hills.lake, start, splits, finish, bridges, rail: across.rail, ...(tar?.hung ? { outer: HUNG.outer } : {}), tunnel, shut: !!tar?.shut, drops: sheer ? (s: number, way: number) => { const p = road.pointAt(s, way * 11); return level(s) - hills!.height(p.x, p.z) > 2.2; } : null, ...(tar?.fences ? { fences: tar.fences.map(([a, b, way, made]) => [a * length, b * length, way, made] as const) } : {}), walls, level, ...(guard ? { thin: 0.1 } : {}), ...(walls ? { built: (x: number, z: number, far: number) => { const { s, side } = road.locate(x, z); return [-far - 2, 0, far + 2].some((d) => walls.high(s + d, side) > 0) || (hills!.lodge ?? []).some((h) => Math.hypot(h.x - x, h.z - z) < h.w / 2 + 6 + far); } } : {}), ...(hills?.found ? { built: (x: number, z: number, far: number) => hills.found!.houses.some((h) => Math.hypot(h.x - x, h.z - z) < Math.hypot(h.w, h.d) / 2 + 1.5 + far) || hills.found!.racks.some(([a, b]) => Math.hypot(a - x, b - z) < 5 + far) } : {}) };
  return { id, skill: INTERMEDIATE, land, hills, name: course.name, about: course.about, credit: tar?.credit ?? '', medals: [course.medals[0] * 60, course.medals[1] * 60, course.medals[2] * 60], road, ground, bed, bridges, tunnel, over, beside, level, paved: !!tar, gravel: gravel ? (x, z) => { const { s, side, far } = road.locate(x, z); return looseAt(s, side < 0 ? -far : far, road.bend(s)); } : null, half, edge, water: hills?.ocean ? () => 0 : hills?.lakes ? (x, z) => hills.lakes!.at(x, z) : () => -Infinity, sea: !!hills?.ocean, hung: !!tar?.hung, shut: !!tar?.shut, across, stone, guard, fenced: !!tar?.fences, walls, heath, lost: (s) => (onBridge(s) > 0 ? across.off : sheer ? WALL : LOST), notes, start, splits, finish, ice, surface, wind: blowing, solid: solidOf(places, hills && ((near) => sceneryOf(places, land, hills, near))) };
}
const made = new Map<CourseId, Stage>();
/** Each is made once, when somebody first asks for it. */
export function stage(id: CourseId = COURSES[0].id): Stage { let s = made.get(id); if (!s) made.set(id, s = make(id)); return s; }
