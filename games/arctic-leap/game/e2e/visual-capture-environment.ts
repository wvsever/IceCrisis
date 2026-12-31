/** VPT-01E catalogue only. No runtime presentation or shared-engine changes. */
import { LIGHT_NAMES, type LightName } from '../src/rendering/light-names';
import type { QualityName } from '../src/rendering/quality';
import type { CameraProfile } from '../src/camera/profiles';
import { DT, FISH } from '../src/simulation/constants';
import { fishPose, floePose, type Course } from '../src/simulation/course';
import { generateCourse } from '../src/world/generate';
import { buildCourseWitness } from '../src/world/course-witness';
import { buildCatchWitness } from './catch-witness';
import { canonicalTape, divergence } from './replay-contract';
import { planVisualCheckpoints } from './replay-visuals';
import { createGame, idleControls, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import type { CaptureCase } from './visual-capture-contract';

export const ENV_CATALOGUE_VERSION = 1;
export const ENV_QUALITIES = ['low', 'medium', 'high'] as const satisfies readonly QualityName[];
export interface EnvironmentSlice {
  id: string;
  seed: number;
  light: LightName;
  quality: QualityName;
  camera: CameraProfile;
  scenario: 'landscape' | 'catch' | 'recovery' | 'drift' | 'fish-leap' | 'splash' | 'wake';
}
const seed = 20261227;
export const ENV_SLICES: readonly EnvironmentSlice[] = [
  ...LIGHT_NAMES.flatMap(light => ENV_QUALITIES.map(quality => ({
    id: 'landscape-' + light + '-' + quality, seed, light, quality,
    camera: 'wide' as const, scenario: 'landscape' as const,
  }))),
  { id: 'gameplay-daylight-medium', seed, light: 'daylight', quality: 'medium', camera: 'steady', scenario: 'landscape' },
  { id: 'gameplay-catch-daylight-medium', seed, light: 'daylight', quality: 'medium', camera: 'steady', scenario: 'catch' },
  { id: 'gameplay-recovery-daylight-medium', seed: 2, light: 'daylight', quality: 'medium', camera: 'steady', scenario: 'recovery' },
  ...(['daylight', 'aurora'] as const).flatMap(light => (['low', 'medium'] as const).map(quality => ({
    id: 'drift-' + light + '-' + quality, seed, light, quality, camera: 'wide' as const, scenario: 'drift' as const,
  }))),
  { id: 'fish-leap-daylight-medium', seed, light: 'daylight', quality: 'medium', camera: 'wide', scenario: 'fish-leap' },
  { id: 'splash-daylight-medium', seed: 2, light: 'daylight', quality: 'medium', camera: 'steady', scenario: 'splash' },
  { id: 'wake-daylight-medium', seed: 2, light: 'daylight', quality: 'medium', camera: 'steady', scenario: 'wake' },
];

export function environmentSlice(id: string): EnvironmentSlice {
  const found = ENV_SLICES.find(slice => slice.id === id);
  if (!found) throw Error('Unknown environmental capture slice: ' + id);
  return found;
}

/** Intended inspection targets, not a claim that the feature is visible or correct.
 * A reviewer must inspect the original pixels and report occlusion/absence. */
export const LANDSCAPE_TARGETS = ['ocean waves and ripples', 'water reflection and refraction',
  'submerged ice', 'ice-edge foam', 'snow and ice materials', 'ice cracks and translucent edges',
  'drifting floes', 'icebergs', 'glacial walls and mountains', 'distant scenery', 'atmospheric haze',
  'shadows and ambient illumination', 'snowfall', 'breath', 'character readability'] as const;

export const ENV_UNSUPPORTED = [
  { id: 'night-without-aurora', reason: 'No independent polar-night-without-aurora light profile; aurora includes polar night.' },
  { id: 'waterline-underwater-closeup', reason: 'No qualified environmental diagnostic camera or underwater view in shared capture interface.' },
  { id: 'ice-edge-material-closeup', reason: 'Gameplay camera cannot guarantee a specific ice edge, crack or submerged feature is in frame.' },
  { id: 'controlled-weather-effects', reason: 'No independent deterministic weather or effect activation control in capture settings; inspect naturally occurring effects.' },
] as const;

export interface EnvironmentalCase extends CaptureCase {
  targets: readonly string[];
  labels: readonly string[];
  /** Simulation-derived inspection witness, not proof of on-screen visibility. */
  witness?: { fishId: number; phase: 'leap'; height: number } |
    { floeId: number; x: number; z: number; yaw: number } |
    { mode: 'ice' | 'air' | 'swim' | 'climb'; events: readonly string[]; speed: number };
}

function recoveryTape(course: Course) {
  const witness = buildCourseWitness(course, true);
  if (witness.problem) throw Error('Recovery witness failed: ' + witness.problem);
  const tape: Controls[] = [];
  const state = createGame(course);
  let climbed = false;
  for (const control of witness.controls) {
    if (tape.length >= 1200) throw Error('Recovery witness exceeds budget');
    stepGame(course, state, control);
    tape.push(control);
    if (state.bear.mode === 'climb') climbed = true;
    if (climbed && state.bear.mode === 'ice') break;
  }
  if (!climbed || state.bear.mode !== 'ice' || state.bear.floe !== 0)
    throw Error('Missing complete recovery witness');
  return tape;
}

/** One uncaught first-gap fish; select three distinct above-water phases of
 * the same leap, not arbitrary ticks or different fish. */
export function fishLeapWindow(course: Course) {
  const fish = course.fish.find(item => item.gap === 0);
  if (!fish) throw Error('Missing first-gap fish');
  const limit = Math.ceil(2 * fish.period / DT);
  for (let tick = 0; tick <= limit; tick++) {
    const pose = fishPose(fish, tick * DT);
    if (pose.phase !== 'leap' || pose.elapsed > DT) continue;
    const ticks = [0.25, 0.5, 0.75].map(fraction => tick + Math.round(fraction * FISH.leapTime / DT));
    const poses = ticks.map(t => fishPose(fish, t * DT));
    if (poses.every(p => p.phase === 'leap' && p.y > 0) &&
        poses[0]!.elapsed < poses[1]!.elapsed && poses[1]!.elapsed < poses[2]!.elapsed &&
        poses[1]!.y > poses[0]!.y && poses[1]!.y > poses[2]!.y)
      return ticks.map((t, i) => ({ tick: t, fishId: fish.id, height: poses[i]!.y }));
  }
  throw Error('No complete above-water fish leap window');
}

export function planEnvironment(slice: EnvironmentSlice) {
  const course = generateCourse(slice.seed);
  let tape: Controls[];
  let cases: EnvironmentalCase[];
  if (slice.scenario === 'landscape') {
    tape = Array.from({ length: 2 }, () => idleControls());
    cases = [
      { id: 'env-spawn-clean', tick: 0, hud: false, targets: LANDSCAPE_TARGETS, labels: ['spawn'] },
      { id: 'env-spawn-gameplay', tick: 0, hud: true, targets: ['integrated gameplay composition', 'character readability'], labels: ['spawn'] },
      { id: 'env-tick-2-clean', tick: 2, hud: false, targets: LANDSCAPE_TARGETS, labels: ['advanced frame'] },
    ];
  } else if (slice.scenario === 'drift') {
    // Two seconds of ordinary game time; deliberately not a full drift period.
    tape = Array.from({ length: 120 }, () => idleControls());
    const floe = course.floes[1];
    if (!floe) throw Error('Missing neighbouring floe');
    cases = [0, 60, 120].map((tick, i) => {
      const { x, z, yaw } = floePose(floe, tick * DT);
      return { id: 'env-drift-' + i, tick, hud: false, labels: ['fixed-time motion sample'],
        targets: ['drifting floes', 'ocean waves and ripples', 'ice-edge foam', 'reflections', 'snowfall', 'breath'],
        witness: { floeId: floe.id, x, z, yaw } };
    });
  } else if (slice.scenario === 'fish-leap') {
    const window = fishLeapWindow(course);
    tape = Array.from({ length: window.at(-1)!.tick }, () => idleControls());
    cases = window.map(({ tick, fishId, height }, i) => ({
      id: 'env-fish-' + ['rise', 'apex', 'fall'][i], tick, hud: false,
      labels: ['same-fish above-water leap'],
      targets: ['flying fish', 'water reflection', 'fish readability against water'],
      witness: { fishId, phase: 'leap', height },
    }));
  } else if (slice.scenario === 'splash' || slice.scenario === 'wake') {
    tape = recoveryTape(course);
    const state = createGame(course), states = [structuredClone(state)];
    for (const control of canonicalTape(tape)) {
      stepGame(course, state, control);
      states.push(structuredClone(state));
    }
    const speed = (s: typeof state) => Math.hypot(s.bear.velocity.x, s.bear.velocity.z);
    const splash = states.find(s => s.events.some(e => e.type === 'splash'));
    if (!splash || splash.tick < 2) throw Error('Missing water-entry event');
    const middle = states.find(s => s.tick > splash.tick + 4 &&
      [s.tick - 4, s.tick, s.tick + 4].every(t => states[t]?.bear.mode === 'swim' && speed(states[t]!) > 0.01));
    if (slice.scenario === 'wake' && !middle) throw Error('Missing sustained swimming witness');
    const ticks = slice.scenario === 'splash' ? [splash.tick - 2, splash.tick, splash.tick + 2] :
      [middle!.tick - 4, middle!.tick, middle!.tick + 4];
    cases = ticks.map((tick, i) => {
      const sample = states[tick];
      if (!sample || sample.tick !== tick) throw Error('Missing effect checkpoint');
      return { id: 'env-' + slice.scenario + '-' + i, tick, hud: false,
        labels: [slice.scenario === 'splash' ? 'water-entry event window' : 'moving-swim window'],
        targets: slice.scenario === 'splash' ? ['splashes', 'water entry', 'ripples'] : ['wakes', 'ripples', 'water interaction'],
        witness: { mode: sample.bear.mode, events: sample.events.map(e => e.type), speed: speed(sample) } };
    });
  } else {
    tape = slice.scenario === 'catch' ? buildCatchWitness(course) : recoveryTape(course);
    const checkpoints = planVisualCheckpoints(course, tape, slice.scenario);
    const requested = slice.scenario === 'catch' ? ['airborne', 'catch', 'landing'] :
      ['water-entry', 'swimming', 'climbing'];
    cases = requested.map(label => {
      const checkpoint = checkpoints.find(point => point.labels.includes(label));
      if (!checkpoint) throw Error('Missing environmental checkpoint: ' + label);
      return { id: 'env-' + label, tick: checkpoint.tick, hud: true, labels: checkpoint.labels,
        targets: slice.scenario === 'catch' ? ['flying fish', 'integrated gameplay composition', 'character readability'] :
          ['splashes and wakes', 'water interaction', 'character readability'] };
    });
  }
  const lastTick = Math.max(...cases.map(item => item.tick));
  if (lastTick > 1400 || cases.length > 3) throw Error('Environmental capture exceeds bounded slice');
  return { course, cases, tape: canonicalTape(tape.slice(0, lastTick)) };
}

/** Bind inspection targets to the captured browser course and actual checkpoint
 * state, rather than copying the planned witness into the observed ledger.
 * These are simulation observations, not proof of rendered geometry or pixels. */
export function observeEnvironmentCase(item: EnvironmentalCase, course: Course, state: GameState) {
  const fail = (why: string): never => { throw Error('Environmental checkpoint ' + item.id + ': ' + why); };
  if (state.tick !== item.tick) fail('observed tick mismatch');
  const planned = item.witness;
  let observed: NonNullable<EnvironmentalCase['witness']> | null = null;
  if (planned && 'fishId' in planned) {
    const fish = course.fish.find(f => f.id === planned.fishId);
    if (!fish || state.caught[planned.fishId] !== false) return fail('missing or already caught fish');
    const pose = fishPose(fish, state.tick * DT);
    if (pose.phase !== 'leap' || !(pose.y > 0)) return fail('fish not above water during leap');
    observed = { fishId: fish.id, phase: 'leap', height: pose.y };
  } else if (planned && 'floeId' in planned) {
    const floe = course.floes.find(f => f.id === planned.floeId);
    if (!floe) return fail('missing drifting floe');
    const { x, z, yaw } = floePose(floe, state.tick * DT);
    observed = { floeId: floe.id, x, z, yaw };
  } else if (planned && 'mode' in planned) {
    observed = { mode: state.bear.mode, events: state.events.map(e => e.type),
      speed: Math.hypot(state.bear.velocity.x, state.bear.velocity.z) };
    if (item.id.startsWith('env-wake-') && (observed.mode !== 'swim' || !(observed.speed > 0.01)))
      fail('no moving-swim witness');
    if (item.id === 'env-splash-1' && !observed.events.includes('splash')) fail('missing splash event');
  } else if (['env-airborne','env-catch','env-landing','env-water-entry','env-swimming','env-climbing'].includes(item.id)) {
    observed = { mode: state.bear.mode, events: state.events.map(e => e.type),
      speed: Math.hypot(state.bear.velocity.x, state.bear.velocity.z) };
    const modes: Record<string, string> = { 'env-airborne': 'air', 'env-swimming': 'swim', 'env-climbing': 'climb' };
    const events: Record<string, string> = { 'env-catch': 'catch', 'env-landing': 'land', 'env-water-entry': 'splash' };
    const mode = modes[item.id], event = events[item.id];
    if ((mode && observed.mode !== mode) || (event && !observed.events.includes(event)))
      fail('missing actual scenario phase or event');
    if (!Number.isFinite(observed.speed)) fail('invalid observed speed');
  }
  if (planned) {
    const mismatch = divergence(observed, planned, 'witness');
    if (mismatch) fail(mismatch);
  }
  return observed;
}
