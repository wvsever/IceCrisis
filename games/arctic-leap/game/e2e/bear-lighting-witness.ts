import { floePose, type Course } from '../src/simulation/course';
import { DT } from '../src/simulation/constants';
import type { GameState } from '../src/simulation/simulation';
import { LIGHTS, snowLight } from '../src/rendering/light';
import type { LightName } from '../src/rendering/light-names';
import { estimateBearSnowCoverage, type BearLightingFrame } from '../src/rendering/bear-snow-bounce';

const MODE = {ice:1, climb:0.7, air:0.5, swim:0.1} as const;
const near = (a: number, b: number) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= 1e-8;

/** Validate presented receipts using the exact rendered origin/time, course
 * poses recomputed in Node, and an independent scalar response formula.
 * This does not claim per-fragment energy or measured floe albedo. */
export function requireBearLightingFrame(value: BearLightingFrame | null, state: GameState, course: Course,
  profile: LightName, previous?: BearLightingFrame): BearLightingFrame {
  const fail = (why: string): never => { throw Error('PB-10F tick ' + state.tick + ': ' + why); };
  if (!value) return fail('missing presented coat input');
  const f = value, light = LIGHTS[profile], night = light.night?.bounce ?? null;
  if (f.tick !== state.tick || f.mode !== state.bear.mode || f.profile !== light.name) fail('wrong frame identity');
  if (![f.origin.x,f.origin.y,f.origin.z,f.time,f.seconds].every(Number.isFinite) || f.seconds < 0 ||
      f.time < Math.max(0,state.tick-1)*DT-1e-8 || f.time > state.tick*DT+1e-8) fail('invalid render inputs');
  if (f.nightMultiplier !== night) fail('wrong lighting policy');
  let coverage: number | null = null;
  if (night === null) {
    coverage = estimateBearSnowCoverage(f.origin, course.floes, course.floes.map(floe => floePose(floe,f.time)));
    if (f.coverage === null || !near(f.coverage,coverage)) fail('coverage differs from rendered pose');
  } else if (f.coverage !== null) fail('night must not apply daytime coverage');
  const target = MODE[f.mode] * (coverage === null ? 1 : Math.min(0.75,coverage)/0.5);
  if (!near(f.target,target)) fail('incorrect target');
  if (previous && (f.previous === null || !near(f.previous,previous.smoothed))) fail('smoothing history discontinuity');
  if (!previous && state.tick === 0 && f.previous !== null) fail('stale smoothing history at spawn');
  const start = f.previous ?? (night === null ? target : 1);
  const weight = night === null ? 1-Math.exp(-5*f.seconds) : Math.min(1,5*f.seconds);
  const smoothed = start+(target-start)*weight;
  if (!near(f.smoothed,smoothed) || f.smoothed < 0 || f.smoothed > 1.5+1e-8) fail('incorrect smoothed contribution');
  if (!near(f.applied.strength,smoothed*(night??1))) fail('coat uniform differs from smoothed value');
  const ground = snowLight(light).toArray();
  if (f.applied.ground.length !== 3 || !ground.every((v,i)=>near(v,f.applied.ground[i]!))) fail('ground radiance differs');
  return f;
}

export function summarizeBearLighting(frames: readonly BearLightingFrame[]) {
  if (!frames.length) throw Error('Missing PB-10F frame evidence');
  return (['ice','air','swim','climb'] as const).flatMap(mode => {
    const group = frames.filter(f=>f.mode===mode);
    if (!group.length) return [];
    const range = (values: number[]) => ({ min: Math.min(...values), max: Math.max(...values) });
    return [{mode, frames:group.length, target:range(group.map(f=>f.target)), applied:range(group.map(f=>f.applied.strength))}];
  });
}
