import { DT } from '../src/simulation/constants';
import { floePose, floeTop, toLocal, type Course, type Fish, type Floe } from '../src/simulation/course';
import type { Point } from '../src/simulation/math';
import type { FloeModel } from '../src/simulation/shapes';
import { createGame, idleControls, stepGame, type Controls, type GameEvent, type GameState } from '../src/simulation/simulation';
import { DEFAULT_SEED, generateCourse } from '../src/world/generate';

let cached: Course | undefined;
export const defaultCourse = () => (cached ??= generateCourse(DEFAULT_SEED));

const still = { amplitude: 0, rate: 0, phase: 0 };
export const makeFloe = (id: number, x: number, z: number, extra: Partial<Floe> = {}): Floe =>
  ({ id, model: 'ice-floe-a' as FloeModel, anchor: { x, z }, heading: 0, driftX: still, driftZ: still, turn: still, ...extra });
export const makeCourse = (floes: Floe[], fish: Fish[] = []): Course => ({ seed: 0, floes, fish });

/** Puts the bear on a floe at a world position. */
export function standAt(course: Course, state: GameState, floe: number, p: Point) {
  const f = course.floes[floe]!, pose = floePose(f, state.tick * DT);
  Object.assign(state.bear, { mode: 'ice', floe, local: toLocal(pose, p.x, p.z), position: { x: p.x, y: floeTop(f), z: p.z } });
}

/** Steps until `done`, collecting events. */
export function run(course: Course, state: GameState, controls: Partial<Controls>, ticks: number, done?: () => boolean): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks && !done?.(); i++) {
    stepGame(course, state, { ...idleControls(), ...controls });
    events.push(...state.events);
  }
  return events;
}

export const newGame = (course: Course) => createGame(course);
