/** VPT-01E catalogue only. No runtime presentation or shared-engine changes. */
import { LIGHT_NAMES, type LightName } from '../src/rendering/light-names';
import type { QualityName } from '../src/rendering/quality';
import type { CameraProfile } from '../src/camera/profiles';
import { generateCourse } from '../src/world/generate';
import { buildCourseWitness } from '../src/world/course-witness';
import { buildCatchWitness } from './catch-witness';
import { canonicalTape } from './replay-contract';
import { planVisualCheckpoints } from './replay-visuals';
import { createGame, idleControls, stepGame, type Controls } from '../src/simulation/simulation';
import type { CaptureCase } from './visual-capture-contract';

export const ENV_CATALOGUE_VERSION = 1;
export const ENV_QUALITIES = ['low', 'medium', 'high'] as const satisfies readonly QualityName[];
export interface EnvironmentSlice {
  id: string;
  seed: number;
  light: LightName;
  quality: QualityName;
  camera: CameraProfile;
  scenario: 'landscape' | 'catch' | 'recovery';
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
  } else {
    if (slice.scenario === 'catch') tape = buildCatchWitness(course);
    else {
      const witness = buildCourseWitness(course, true);
      if (witness.problem) throw Error('Recovery witness failed: ' + witness.problem);
      tape = [];
      const state = createGame(course);
      let climbed = false;
      for (const control of witness.controls) {
        stepGame(course, state, control);
        tape.push(control);
        if (state.bear.mode === 'climb') climbed = true;
        if (climbed && state.bear.mode === 'ice') break;
      }
      if (!climbed || state.bear.mode !== 'ice' || state.bear.floe !== 0)
        throw Error('Missing complete recovery witness');
    }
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
