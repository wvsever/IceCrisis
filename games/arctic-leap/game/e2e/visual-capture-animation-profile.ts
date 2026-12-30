import type { DiagnosticView } from '../src/camera/diagnostic-view';
import type { AnimationScenario, buildAnimationPlan } from './visual-capture-animation-plan';

export const SIDE_ANIMATION_PROFILES = ['locomotion-side-left', 'locomotion-side-right'] as const;
export type AnimationProfile = 'full' | 'locomotion-qualification' | typeof SIDE_ANIMATION_PROFILES[number];
export const QUALIFICATION_TICKS = [0, 59, 60, 61, 62, 63, 64] as const;

/** A separate diagnostic framing, not new gameplay or full gait coverage. */
export function selectAnimationProfile(fullPlan: ReturnType<typeof buildAnimationPlan>, scenario: AnimationScenario, requested: string) {
  const profile: AnimationProfile = requested === 'full' || requested === 'locomotion-qualification' ||
    requested === 'locomotion-side-left' || requested === 'locomotion-side-right' ? requested :
    (() => { throw Error('Unsupported animation capture profile'); })();
  if (fullPlan.scenario !== scenario) throw Error('Animation scenario mismatch');
  if (profile !== 'full' && scenario !== 'locomotion') throw Error('Locomotion qualification requires locomotion scenario');
  const diagnosticView: DiagnosticView | undefined = profile === 'locomotion-side-left' ? 'left' :
    profile === 'locomotion-side-right' ? 'right' : undefined;
  if (profile === 'full') return { ...fullPlan, profile };
  const ticks = new Set<number>(QUALIFICATION_TICKS);
  const cases = fullPlan.cases.filter(c => ticks.has(c.tick));
  const checkpoints = fullPlan.checkpoints.filter(c => ticks.has(c.tick));
  if (cases.length !== ticks.size || checkpoints.length !== cases.length ||
      cases.some((c,i)=>c.tick!==QUALIFICATION_TICKS[i] || checkpoints[i]?.id!==c.id) ||
      fullPlan.tape.length < 64) throw Error('Missing locomotion qualification checkpoints');
  return { ...fullPlan, profile, ...(diagnosticView ? { diagnosticView } : {}),
    cases, checkpoints, tape: fullPlan.tape.slice(0, 64),
    groups: [{ id:'qualification-idle', frames:[cases[0]!.id] },
      { id:'idle-to-walk-acceleration', frames:cases.slice(1).map(c=>c.id) }] };
}
