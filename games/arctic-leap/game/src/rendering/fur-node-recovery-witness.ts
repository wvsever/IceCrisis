import { DT, RECOVERY } from '../simulation/constants';
import { createGame, previewJump, stepGame, timeOf, type Controls } from '../simulation/simulation';
import { buildCourseWitness } from '../world/course-witness';
import { generateCourse } from '../world/generate';
import { CoatHistory } from '../../../../../arctic-engine/creatures/fur-weather.ts';
import { BearAnimation } from './animation';
import type { Object3D } from 'three';
import type { NodeBearCoat } from './fur-node-coat';

export const COAT_RECOVERY_STAGES = ['crouch', 'flight', 'swim', 'climb', 'recovered'] as const;
export type CoatRecoveryStage = typeof COAT_RECOVERY_STAGES[number];

/** Test-only presentation witness. Reuses the authoritative control tape and
 * simulation without state injection. Not the full SceneView or a benchmark.
 * Each intermediate tick reaches the same weather history and clip sampler
 * that gameplay uses, even when no picture is requested.
 */
export function createCoatRecoveryWitness(model: Object3D, coat: NodeBearCoat) {
  const course = generateCourse(2), witness = buildCourseWitness(course, true);
  if (witness.problem) throw Error('Recovery tape: ' + witness.problem);
  const plan = createGame(course), controls: Controls[] = [], expected: string[] = [];
  const ticks = new Map<CoatRecoveryStage, number>();
  for (const control of witness.controls) {
    stepGame(course, plan, control);
    controls.push(control);
    expected.push(JSON.stringify(plan));
    const b = plan.bear;
    if (b.mode === 'ice' && b.charge >= 0) ticks.set('crouch', plan.tick);
    if (b.mode === 'air' && !ticks.has('flight') && b.velocity.y <= 0) ticks.set('flight', plan.tick);
    if (b.mode === 'swim') ticks.set('swim', plan.tick);
    if (b.mode === 'climb' && !ticks.has('climb') && b.climb.time >= RECOVERY.climbTime * 0.5)
      ticks.set('climb', plan.tick);
    if (ticks.has('climb') && b.mode === 'ice') { ticks.set('recovered', plan.tick); break; }
  }
  if (plan.bear.floe !== 0 || plan.outcome || controls.length >= 1200 ||
      COAT_RECOVERY_STAGES.some(stage => !ticks.has(stage))) throw Error('Incomplete coat recovery tape');

  const state = createGame(course), history = new CoatHistory(), animation = new BearAnimation(model);
  let index = 0;
  const events: string[] = [];
  return {
    seed: course.seed,
    get state() { return state; },
    advance(stage: CoatRecoveryStage) {
      const target = ticks.get(stage);
      if (target === undefined || target < state.tick) throw Error('Out-of-order coat recovery stage');
      while (state.tick < target) {
        const control = controls[index]!;
        if (!control.charge && !control.cancel && state.bear.charge >= 0) {
          const jump = previewJump(course, state, control.aimYaw, control.aimPitch);
          if (jump) animation.release(jump.floe < 0 ? Infinity : jump.flightTime);
        }
        stepGame(course, state, control);
        const snapshot = JSON.stringify(state);
        if (snapshot !== expected[index++]) throw Error('Authoritative replay diverged at ' + state.tick);
        if (!history.advance(state)) throw Error('Weather history missed tick ' + state.tick);
        events.push(...state.events.map(event => event.type));
        const b = state.bear;
        model.position.set(b.position.x, b.position.y, b.position.z);
        model.rotation.y = b.yaw;
        animation.update(b, Math.hypot(b.velocity.x, b.velocity.z), DT, timeOf(state));
        coat.weather(history.sample());
        model.updateMatrixWorld(true);
        if (snapshot !== JSON.stringify(state)) throw Error('Coat presentation mutated gameplay state');
      }
      const b = state.bear;
      return { stage, tick: state.tick, mode: b.mode, charge: b.charge, floe: b.floe,
        energy: state.energy, outcome: state.outcome, events: events.slice(), weather: history.sample(),
        position: { ...b.position }, stateUnchanged: true };
    },
  };
}
