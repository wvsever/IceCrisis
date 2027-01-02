/**
 * How hard the game is. Intermediate is the game as it always was: its rules, times and ghosts do not change. The others differ from it only in the numbers here. Pure.
 */
import { RALLY_CAR, type CarSpec } from '../../../../arctic-engine/sim/car.ts';
import type { Stage } from './stage.ts';

export type LevelId = 'beginner' | 'intermediate' | 'expert';
export interface Level {
  readonly id: LevelId; readonly name: string; /** For the menu. */ readonly about: string;
  readonly car: CarSpec; /** How much better the tyres hold, on everything. */ readonly hold: number;
  /** Seconds for being put back on the road. */ readonly penalty: number;
  /** How much of a blow breaks the engine and the steering, and the share of that which is left after being put back. */ readonly breaks: number; readonly left: number;
  /** The help for keys and thumbs (`help.ts`): share of the grip up to which the gas is left alone, and how much of the missing wheel is added. Null: there is none. */ readonly help: { readonly dares: number; readonly adds: number } | null;
  /** The times for gold, silver and bronze, as shares of those of the stage. */ readonly medals: readonly [number, number, number];
}
export const LEVELS: readonly [Level, Level, Level] = [
  { id: 'beginner', name: 'Beginner', about: 'The tyres hold better, blows break little, and more help with steering and braking. Back on the road costs 2 seconds.', car: RALLY_CAR, hold: 1.15, penalty: 2, breaks: 0.3, left: 0, help: { dares: 0.62, adds: 0.7 }, medals: [1.05, 1.08, 1.25] },
  { id: 'intermediate', name: 'Intermediate', about: 'The car as it is, with help that you can switch off. Back on the road costs 5 seconds.', car: RALLY_CAR, hold: 1, penalty: 5, breaks: 1, left: 0.5, help: { dares: 0.68, adds: 0.45 }, medals: [1, 1, 1] },
  { id: 'expert', name: 'Expert', about: 'No help, and the car catches few slides by itself. Blows break more and stay broken. Back on the road costs 10 seconds.', car: { ...RALLY_CAR, help: 0.25 }, hold: 1, penalty: 10, breaks: 1.6, left: 1, help: null, medals: [0.97, 0.96, 0.95] },
];
export const INTERMEDIATE = LEVELS[1];
/** The level of that name, or Intermediate. */
export const levelOf = (id: string | null | undefined): Level => LEVELS.find((l) => l.id === id) ?? INTERMEDIATE;
/** The same stage at a level. */
export function atLevel(stage: Stage, level: Level): Stage {
  if (level === stage.skill) return stage; if (stage.skill !== INTERMEDIATE) throw new Error('Start from the stage as it was made.');
  const { surface, medals } = stage, { hold } = level;
  return { ...stage, skill: level, medals: [0, 1, 2].map((n) => Math.round((medals[n]! * level.medals[n]!) / 60) * 60) as [number, number, number], surface: hold === 1 ? surface : (x, z) => { const on = surface(x, z); return { ...on, grip: on.grip * hold }; } };
}
