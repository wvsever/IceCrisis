import type { Course } from '../src/simulation/course';
import { createGame, idleControls, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import { buildCourseWitness } from '../src/world/course-witness';
import { buildCatchWitness } from './catch-witness';
import { canonicalTape } from './replay-contract';
import type { CaptureCase } from './visual-capture-contract';

export const ANIMATION_PROTOCOL = 1;
export const ANIMATION_SCENARIOS = ['locomotion', 'catch', 'recovery'] as const;
export type AnimationScenario = typeof ANIMATION_SCENARIOS[number];
export const animationSeed = (scenario: AnimationScenario) => scenario === 'recovery' ? 2 : 20261227;
export const MAX_ANIMATION_TICKS = 1500;
export const MAX_ANIMATION_FRAMES = 64;

function trace(course: Course, inputs: readonly Controls[]) {
  const tape = canonicalTape(inputs);
  if (tape.length > MAX_ANIMATION_TICKS) throw Error('Animation tape exceeds budget');
  const state = createGame(course), states = [structuredClone(state)];
  for (const control of tape) {
    stepGame(course, state, control);
    if (state.tick !== states.length || state.outcome) throw Error('Animation replay ended prematurely');
    states.push(structuredClone(state));
  }
  return { tape, states };
}

function requireState(state: GameState | undefined, label: string): GameState {
  if (!state) throw Error('Missing animation witness: ' + label);
  return state;
}

function recoveryInputs(course: Course) {
  const witness = buildCourseWitness(course, true);
  if (witness.problem) throw Error('Recovery witness failed: ' + witness.problem);
  const state = createGame(course), inputs: Controls[] = [];
  let climbed = false;
  for (const control of witness.controls) {
    if (inputs.length >= 1200) throw Error('Recovery witness exceeds budget');
    stepGame(course, state, control);
    inputs.push(control);
    if (state.bear.mode === 'climb') climbed = true;
    if (climbed && state.bear.mode === 'ice') break;
  }
  if (!climbed || state.bear.mode !== 'ice' || state.bear.floe !== 0)
    throw Error('Missing completed recovery to spawn');
  // Keep the bear still after climbing: the ordinary renderer may perform its
  // wet-coat shake. Do not inject a shake pose or claim it occurred from timing alone.
  inputs.push(...Array.from({ length: 125 }, () => idleControls()));
  const original = trace(course, inputs);
  const launch = requireState(original.states.find(s => s.events.some(e => e.type === 'launch')), 'launch');
  // Insert an actual early snap in the deliberate water-entry replay. Require
  // a witnessed cooldown without a catch, then preserve the recovery outcome.
  for (let tick = launch.tick + 1; tick <= launch.tick + 12; tick++) {
    if (original.states[tick - 1]?.bear.mode !== 'air') break;
    const candidate = original.tape.map((control, i) => ({ ...control, catch: i === tick - 1 }));
    const replay = trace(course, candidate);
    if (replay.states[tick]!.bear.catchCooldown > 0 &&
        replay.states.every(s => s.score.fish === 0 && !s.events.some(e => e.type === 'catch')) &&
        replay.states.at(-1)!.bear.mode === 'ice' && replay.states.at(-1)!.bear.floe === 0)
      return { inputs: candidate, missTick: tick };
  }
  throw Error('No verified missed snap in recovery witness');
}

export function buildAnimationPlan(course: Course, scenario: AnimationScenario) {
  if (course.seed !== animationSeed(scenario)) throw Error('Unexpected animation course seed');
  const inputs: Controls[] = [];
  const append = (count: number, patch: Partial<Controls> = {}) => {
    inputs.push(...Array.from({ length: count }, () => ({ ...idleControls(), ...patch })));
  };
  let missTick: number | undefined;
  if (scenario === 'locomotion') {
    append(60);
    append(120, { moveZ: 1, walk: true });
    append(30, { moveZ: 1 });
    append(24, { moveX: -1, aimYaw: -Math.PI / 2 });
    append(30);
  } else if (scenario === 'catch') {
    inputs.push(...buildCatchWitness(course));
    append(18);
  } else {
    const recovery = recoveryInputs(course);
    inputs.push(...recovery.inputs);
    missTick = recovery.missTick;
  }
  const { tape, states } = trace(course, inputs);
  const cases: CaptureCase[] = [];
  const groups: { id: string; frames: string[] }[] = [];
  const byTick = new Map<number, string>();
  // Share an original across overlapping windows. Stable IDs are tick based
  // within the versioned scenario; group names identify review intent.
  const group = (id: string, ticks: readonly number[]) => {
    if (!ticks.length || ticks.some((tick, i) => !Number.isInteger(tick) || tick < 0 ||
        tick >= states.length || (i > 0 && tick <= ticks[i - 1]!))) throw Error('Incomplete animation window: ' + id);
    const frames = ticks.map(tick => {
      let name = byTick.get(tick);
      if (!name) {
        name = 'animation-' + scenario + '-' + String(tick).padStart(5, '0');
        byTick.set(tick, name);
        cases.push({ id: name, tick, hud: false });
      }
      return name;
    });
    groups.push({ id, frames });
  };
  const window = (id: string, tick: number, before = 2, after = 3) =>
    group(id, Array.from({ length: before + after + 1 }, (_, i) => tick - before + i));
  const event = (type: string) => requireState(states.find(s => s.events.some(e => e.type === type)), type).tick;
  const middle = (mode: GameState['bear']['mode']) => {
    const matches = states.filter(s => s.bear.mode === mode);
    return requireState(matches[Math.floor(matches.length / 2)], mode).tick;
  };
  if (scenario === 'locomotion') {
    if (states.some(s => s.bear.mode !== 'ice' || s.bear.floe !== 0)) throw Error('Locomotion left starting ice');
    group('idle-breathing', [0, 15, 30, 45, 60]);
    window('idle-to-walk-acceleration', 61);
    group('walking-gait-paw-contact', [75, 90, 105, 120, 135, 150, 165, 180]);
    window('walk-to-run-transition', 181);
    group('running-gait-paw-contact', [187, 193, 199, 205, 210]);
    window('turn-weight-transfer', 211);
    group('turn-follow-through', [219, 225, 234]);
    window('deceleration-to-idle', 235);
    group('settled-idle', [250, 264]);
  } else {
    const launch = event('launch');
    window('crouch-to-quadrupedal-launch', launch, 4, 4);
    group('jump-preparation', [Math.max(0, launch - 10), launch - 1]);
    window('airborne-posture', middle('air'), 1, 2);
    if (scenario === 'catch') {
      const caught = event('catch'), land = event('land');
      if (states.at(-1)!.score.fish !== 1 || states.at(-1)!.bear.floe !== 1) throw Error('Catch witness mismatch');
      window('successful-fish-catching', caught, 3, 4);
      window('landing-compression-paw-contact', land, 4, 6);
      group('landing-recovery', [land + 10, land + 18]);
    } else {
      const splash = event('splash'), climb = event('climb');
      const recovered = requireState(states.find(s => s.tick > climb && s.bear.mode === 'ice'), 'climb completion').tick;
      window('missed-fish-catching', missTick!, 1, 3);
      window('water-entry', splash, 3, 3);
      window('swimming-strokes', middle('swim'), 1, 3);
      window('climb-grip-transition', climb, 2, 4);
      group('climb-contact', [climb + 10, climb + 20, middle('climb'), recovered - 2].filter((v,i,a) => i === 0 || v > a[i-1]!));
      window('climb-completion', recovered, 1, 3);
      group('wet-fur-recovery-shake-window', [recovered + 18, recovered + 24, recovered + 32, recovered + 40,
        recovered + 48, recovered + 56, recovered + 72, recovered + 90, recovered + 112, recovered + 125]);
    }
  }
  cases.sort((a,b) => a.tick - b.tick);
  if (cases.length > MAX_ANIMATION_FRAMES) throw Error('Animation frame budget exceeded: ' + cases.length);
  return { protocol: ANIMATION_PROTOCOL, scenario, seed: course.seed, cases, groups, tape: tape.slice(0, cases.at(-1)!.tick),
    checkpoints: cases.map(c => ({ id: c.id, tick: c.tick, mode: states[c.tick]!.bear.mode,
      events: states[c.tick]!.events.map(e => e.type), scoreFish: states[c.tick]!.score.fish,
      catchCooldown: states[c.tick]!.bear.catchCooldown })) };
}
