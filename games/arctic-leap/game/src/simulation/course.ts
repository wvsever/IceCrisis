import { FISH, GRAVITY } from './constants';
import { lerp, type Point, type Vec3 } from './math';
import { FLOE_SHAPES, type FloeModel } from './shapes';

interface Sway { amplitude: number; rate: number; phase: number }

export interface Floe {
  readonly id: number;
  readonly model: FloeModel;
  readonly anchor: Point;
  readonly heading: number;
  readonly driftX: Sway;
  readonly driftZ: Sway;
  readonly turn: Sway;
}

export interface Fish {
  readonly id: number;
  /** The gap it leaps over: 0 is the one after the first floe. A gap gives one catch, however many fish it has. */
  readonly gap: number;
  /** Middle of the leap; the fish crosses the gap along `heading`. */
  readonly center: Point;
  readonly heading: number;
  readonly span: number;
  readonly period: number;
  readonly offset: number;
}

export interface Course { readonly seed: number; readonly floes: readonly Floe[]; readonly fish: readonly Fish[] }

export interface FloePose { x: number; z: number; yaw: number; cos: number; sin: number }

const sway = (s: Sway, t: number) => s.amplitude * Math.sin(s.rate * t + s.phase);
const swayRate = (s: Sway, t: number) => s.amplitude * s.rate * Math.cos(s.rate * t + s.phase);

/** Floe motion is a closed function of time, so a prediction uses exactly the motion the game will show. */
export function floePose(floe: Floe, t: number): FloePose {
  const yaw = floe.heading + sway(floe.turn, t);
  return { x: floe.anchor.x + sway(floe.driftX, t), z: floe.anchor.z + sway(floe.driftZ, t), yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
}

export const toWorld = (p: FloePose, x: number, z: number): Point =>
  ({ x: p.x + x * p.cos + z * p.sin, z: p.z - x * p.sin + z * p.cos });

export function toLocal(p: FloePose, x: number, z: number): Point {
  const dx = x - p.x, dz = z - p.z;
  return { x: dx * p.cos - dz * p.sin, z: dx * p.sin + dz * p.cos };
}

export const directionToWorld = (p: FloePose, x: number, z: number): Point =>
  ({ x: x * p.cos + z * p.sin, z: -x * p.sin + z * p.cos });

/** Velocity of the ice under a world position, including rotation. */
export function floeVelocityAt(floe: Floe, t: number, x: number, z: number): Point {
  const p = floePose(floe, t), spin = swayRate(floe.turn, t);
  return { x: swayRate(floe.driftX, t) + spin * (z - p.z), z: swayRate(floe.driftZ, t) - spin * (x - p.x) };
}

const RADIUS = Object.fromEntries(Object.entries(FLOE_SHAPES).map(([model, { outline }]) => [model, Math.max(...outline.map((p) => Math.hypot(p.x, p.z)))])) as Record<FloeModel, number>;
/** Whether a place is so far from a floe that no part of it ever comes within `margin` of it. Asked for every floe in every tick of a jump, so without the slow `Math.hypot`. */
export function outOfReach(f: Floe, x: number, z: number, margin: number): boolean {
  const dx = x - f.anchor.x, dz = z - f.anchor.z, reach = RADIUS[f.model] + Math.abs(f.driftX.amplitude) + Math.abs(f.driftZ.amplitude) + margin;
  return dx * dx + dz * dz > reach * reach;
}
/** How far from its anchor any part of a floe can ever come: its collision outline and both drift amplitudes. */
export const sweptRadius = (f: Floe) => RADIUS[f.model] + Math.hypot(f.driftX.amplitude, f.driftZ.amplitude);

export const floeTop = (floe: Floe) => FLOE_SHAPES[floe.model].top;

/** How many fish can be caught. */
export const catchable = (course: Course) => new Set(course.fish.map((f) => f.gap)).size;

export type FishPhase = 'swim' | 'cue' | 'leap';
/** `elapsed` counts the seconds since the last leap began. */
export interface FishPose extends Vec3 { phase: FishPhase; yaw: number; pitch: number; cue: number; elapsed: number }

/** Leap, then swim back under water to the start; `cue` runs from 0 to 1 just before the next leap. */
export function fishPose(fish: Fish, t: number): FishPose {
  const u = (((t + fish.offset) % fish.period) + fish.period) % fish.period;
  const dx = Math.sin(fish.heading), dz = Math.cos(fish.heading);
  const at = (s: number, y: number) => ({ x: fish.center.x + dx * s * fish.span, y, z: fish.center.z + dz * s * fish.span });
  if (u < FISH.leapTime) {
    const up = (GRAVITY * FISH.leapTime) / 2, vy = up - GRAVITY * u;
    return { ...at(u / FISH.leapTime - 0.5, FISH.startDepth + up * u - (GRAVITY * u * u) / 2),
      phase: 'leap', yaw: fish.heading, pitch: Math.atan2(vy, fish.span / FISH.leapTime), cue: 0, elapsed: u };
  }
  const swim = (u - FISH.leapTime) / (fish.period - FISH.leapTime);
  const cue = Math.max(0, (u - (fish.period - FISH.cueTime)) / FISH.cueTime);
  const depth = lerp(FISH.startDepth, FISH.swimDepth, Math.sin(Math.PI * swim));
  return { ...at(0.5 - swim, depth), phase: cue > 0 ? 'cue' : 'swim', yaw: fish.heading + Math.PI, pitch: 0, cue, elapsed: u };
}
