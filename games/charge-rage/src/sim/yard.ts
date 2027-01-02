/**
 * The car park: where everything stands that a truck can hit, how high the snow lies and how well tyres hold. One list for the rules and for the picture. Pure.
 * The origin is the middle of the paving, +z points to the office and +x to the gate. The layout of the Arctic Factory scene has the same places; a test there compares them.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import { between, DEEP, ICE, PACKED, type Surface } from '../../../../arctic-engine/sim/car.ts';
import { groundOf, type Ground } from '../../../../arctic-engine/sim/ground.ts';
import { Solid, type Body as Standing } from '../../../../arctic-engine/sim/solid.ts';

/** Where the origin lies in the landscape that the README names, in metres, and how high the foot of the office is over the sea. */
export const SITE = [35, -3740] as const, LEVEL = 3.4;
/**
 * The yard falls from the gate to its far end, `rise` metres for each metre of x, as far as `end`. It is as high as the office at x = `zero`, where the drive to the garage leaves it, level within `half` metres of that and from z = `drive` on.
 * Between `wall0` and `wall1` the snow goes up to the foot of the office, farther out the more a place lies beyond x = -`beside`, and from `far0` to `far1` the land beyond gets level again.
 */
export const FALL = { rise: 0.05, zero: 18.15, end: 36, wall0: 18.9, wall1: 22.2, beside: 17, far0: 42, far1: 88, half: 2.1, drive: 17.5, ease: 4 } as const;
/** How high the paving and the land round it lie over the sea. */
export const level = (x: number, z: number) => LEVEL + FALL.rise * (Math.max(-FALL.end, Math.min(FALL.end, x)) - FALL.zero) * smooth(FALL.wall1 + Math.max(0, -x - FALL.beside), FALL.wall0, z) * smooth(FALL.far1, FALL.far0, Math.max(Math.abs(x), Math.abs(z + 3))) * smooth(0, FALL.ease, Math.max(Math.abs(x - FALL.zero) - FALL.half, FALL.drive - z));
/** The paving, as its borders. */ export const PAVING = { x0: -31, z0: -25, x1: 31, z1: 19 } as const;
/** The chargers: place, and the way their face looks, in degrees as the Arctic Factory counts them. */
export const CHARGERS = [[-6, 16, 0], [6, 16, 0], [-18, -19, 180], [0, -20, 180], [18, -19, 180], [-25, 2, 270]] as const;
/**
 * The garage lies in the cellar of the office. Its drive leaves the paving at z = 19, turns a quarter to the left and ends at the door, at x = `door`.
 * `z`: its middle at the door; `x`: where the turn ends; `r`: how wide the turn is; `deep`: how far the floor lies under the foot of the office.
 */
export const DRIVE = { door: 9, z: 24.05, x: 13.2, r: 4.95, half: 1.95, end: 19, deep: 1.65 } as const;
const BAY = [9, 26, 12.6, 29.5] as const, TURN = DRIVE.x - DRIVE.door, LONG = TURN + (DRIVE.r * Math.PI) / 2, TURNS = DRIVE.z - DRIVE.r;
/** Where a place lies on the drive: how far from the door along it, and how far beside its middle, above zero on the outer side; null off it. `more`: how far beyond its edge still counts. */
export function onDrive(x: number, z: number, more = 0): { s: number; w: number } | null {
  let s = x - DRIVE.door, w = z - DRIVE.z; if (x > DRIVE.x) { const dx = x - DRIVE.x, dz = z - TURNS; w = Math.hypot(dx, dz) - DRIVE.r; s = TURN + DRIVE.r * Math.atan2(dx, Math.max(0, dz)) + Math.max(0, -dz); }
  return Math.abs(w) <= DRIVE.half + more && s >= -more && z >= DRIVE.end - more ? { s, w } : null;
}
/** A place on the drive, the other way about. */
export const driveAt = (s: number, w = 0): [number, number] => { const a = Math.max(0, Math.min(Math.PI / 2, (s - TURN) / DRIVE.r)), r = DRIVE.r + w; return s < TURN ? [DRIVE.door + s, DRIVE.z + w] : [DRIVE.x + r * Math.sin(a), TURNS + r * Math.cos(a)]; };
/** How high the drive lies over the foot of the office. */
export const slope = (s: number) => -DRIVE.deep * (1 - smooth(3.4, LONG, s));
const LAND = { x: -150, z: -130, w: 300, h: 290 } as const, CELL = 0.5, SHEET = 0.45;
export const WIND = { x: 0.82, z: -0.57, speed: 3.4 } as const;

/** Where the egg-shaped cooker stands on the terrace of the office, as x, y, z. Whoever cooks stands on its far side. */
export const EGG = [-2.2, LEVEL + 4.6, 23.45] as const;

export type Kind = 'charger' | 'bank' | 'wall' | 'hedge';
export interface Body extends Standing { readonly kind: Kind }
const list = (): Body[] => {
  const all: Body[] = [], add = (kind: Kind, x0: number, z0: number, x1: number, z1: number, r: number, top: number) => { all.push({ id: all.length, kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, ax: (x1 - x0) / 2, az: (z1 - z0) / 2, r, top: Math.max(level(x0, z0), level(x1, z1)) + top }); };
  for (const [x, z] of CHARGERS) add('charger', x, z, x, z, 0.17, 1.45);
  add('bank', -31, -25.9, 31, -25.9, 0.9, 0.9); add('bank', -32, -25, -32, 20, 0.9, 0.9); add('bank', 32, -25, 32, 20, 0.9, 0.9); add('bank', -31, 20, -15.6, 20, 0.9, 0.9); add('bank', 21.9, 20, 32, 20, 0.9, 0.9);
  add('wall', -15, 22.7, 8.35, 22.7, 0.65, 4); add('wall', 8.5, 22.3, 8.5, 26, 0.5, 4);
  // The walls of the drive with the hedges on them, as a row of posts round the turn.
  for (let n = 0; n <= 18; n++) { const s = (LONG * n) / 18; for (const w of [-1, 1]) { const [x, z] = driveAt(s, w * (DRIVE.half + 0.45)); if (w < 0 || s > 3.9) add('hedge', x, z, x, z, 0.42, 1.4); } } return all;
};

const inside = (x: number, z: number) => Math.max(PAVING.x0 - x, x - PAVING.x1, PAVING.z0 - z, z - PAVING.z1);
/** Snow on the paving in metres: below zero the wind has swept it bare. */
const lies = (x: number, z: number) => (rolling(x * 0.13, z * 0.24, 61) * 0.62 + rolling(x * 0.62, z * 0.8, 62) * 0.38 - 0.51) * 0.3 + smooth(-3.5, 0, inside(x, z)) * 0.12;
function high(x: number, z: number) {
  const out = inside(x, z), rim = Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.h - z), base = level(x, z), plain = base + 0.06 + (rolling(x * 0.09, z * 0.06, 63) - 0.35) * 0.22 * smooth(4, 16, out) + (rolling(x * 0.045, z * 0.03, 64) - 0.5) * 1.3 * smooth(75, 105, Math.hypot(x, z - 10)), land = SHEET + (plain - SHEET) * smooth(2, 38, rim);
  const y = out < 1.2 ? base + Math.max(-0.07, Math.min(0.07, lies(x, z))) * (1 - smooth(0, 1.2, out)) + 0.06 * smooth(0, 1.2, out) : land;
  // The snow on the drive lies a hand below what the Arctic Factory has built there; where nothing is built it is the drive.
  const on = onDrive(x, z, 0.3); if (on) return Math.min(y, LEVEL + slope(on.s) - 0.06);
  return x > BAY[0] - 0.2 && x < BAY[2] && z > BAY[1] - 0.2 && z < BAY[3] ? LEVEL - DRIVE.deep - 0.06 : y;
}

/** What a yard is made of for the rules, and for the picture. */
export interface Yard { /** The snow. */ readonly ground: Ground; /** What the wheels stand on: the snow, or the paving where that is higher. */ readonly floor: Pick<Ground, 'at' | 'height'>; readonly solid: Solid<Body>; readonly chargers: readonly Body[]; surface(x: number, z: number): Surface; /** How far a place lies beyond the paving, below zero on it. */ beyond(x: number, z: number): number }
/** Snow that is driven hard, half of it polished. */
const YARD = between(PACKED, ICE, 0.45);
function make(): Yard {
  const ground = groundOf(LAND, CELL, high), all = list();
  const at = (x: number, z: number) => { const g = ground.at(x, z), on = onDrive(x, z); if (on) { const y = LEVEL + slope(on.s), ahead = (slope(on.s + 0.05) - slope(on.s - 0.05)) / 0.1, [ax, az] = driveAt(on.s - 0.05), [bx, bz] = driveAt(on.s + 0.05), long = Math.hypot(bx - ax, bz - az) || 1; return { y, dx: (ahead * (bx - ax)) / long, dz: (ahead * (bz - az)) / long }; } const y = level(x, z); return g.y < y && inside(x, z) < 0 ? { y, dx: (level(x + 0.1, z) - level(x - 0.1, z)) / 0.2, dz: (level(x, z + 0.1) - level(x, z - 0.1)) / 0.2 } : g; };
  return { ground, floor: { at, height: (x, z) => at(x, z).y }, solid: new Solid(all, 3.1), chargers: all.filter((b) => b.kind === 'charger'), beyond: inside, surface: (x, z) => (onDrive(x, z) ? PACKED : between(YARD, DEEP, smooth(0, 1.5, inside(x, z)))) };
}
let made: Yard | null = null;
export const yard = (): Yard => (made ??= make());

/** The places where a run can begin: x, z and heading. The seed of a day picks one. */
const STARTS = [[20, -5.5, -Math.PI / 2], [-16, -5.5, Math.PI / 2], [10, 3, Math.PI], [-10, 6, Math.PI * 0.75]] as const;
export const startOf = (seed: number) => STARTS[((Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0) % STARTS.length)]!;
