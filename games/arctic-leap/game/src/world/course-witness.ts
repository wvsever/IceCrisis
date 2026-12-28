import { BEAR, DT, JUMP, RECOVERY } from '../simulation/constants';
import { directionToWorld, floePose, type Course } from '../simulation/course';
import { climbTarget, createGame, idleControls, previewJump, stepGame, timeOf, type Controls, type GameEvent, type GameState } from '../simulation/simulation';
import { edgeInfo, FLOE_SHAPES } from '../simulation/shapes';

/** A bounded, offline solver; never used to drive a player or to alter the simulation. */
export const WITNESS_VERSION = 1;
const MAX_TICKS = 240 / DT;
const CHARGE_TICKS = Math.ceil(JUMP.chargeTime / DT);
const MAX_CENTER_TICKS = Math.ceil(8 / (BEAR.runSpeed * DT));
const MAX_FLIGHT_TICKS = Math.ceil(3 / DT);
const MAX_RECOVERY_TICKS = Math.ceil((RECOVERY.energy + RECOVERY.climbTime) / DT);

interface Launch { ticks: number; yaw: number; pitch: number; inset: number }
export interface CourseWitness {
  version: typeof WITNESS_VERSION;
  seed: number;
  recovery: boolean;
  controls: Controls[];
  landed: number[];
  outcome: GameState['outcome'];
  minimumEnergy: number;
  minimumLandingInset: number | null;
  splashes: number;
  climbs: number;
  problem: string | null;
}

/** Find a legal discrete charge from the present state by advancing a separate probe with controls.
 * The target pose is only a search hint; eligibility is decided by the full authoritative preview.
 */
function findLaunch(course: Course, state: GameState, target: number, water = false): Launch | null {
  const probe = structuredClone(state), from = course.floes[state.bear.floe]!;
  let best: Launch | null = null;
  for (let ticks = 1; ticks <= CHARGE_TICKS; ticks++) {
    stepGame(course, probe, { ...idleControls(), charge: true });
    if (ticks % 3 !== 0 && ticks !== CHARGE_TICKS) continue;
    const goal = floePose(course.floes[target]!, timeOf(probe) + 1.2);
    const heading = Math.atan2(goal.x - probe.bear.position.x, goal.z - probe.bear.position.z);
    const yaws = water ? [heading + Math.PI, heading + Math.PI / 2, heading - Math.PI / 2] : [heading, heading - 0.1, heading + 0.1];
    for (const yaw of yaws) for (const pitch of [JUMP.defaultAngle, JUMP.minAngle, JUMP.maxAngle]) {
      const prediction = previewJump(course, probe, yaw, pitch);
      if (!prediction) continue;
      if (water) {
        if (prediction.verdict !== 'water') continue;
        const center = floePose(from, timeOf(probe) + prediction.flightTime);
        const distance = Math.hypot(prediction.end.x - center.x, prediction.end.z - center.z);
        // Keep the intended recovery close enough to test swimming, not exhaustion.
        if (distance < 3.5 || distance > 5) continue;
        return { ticks, yaw, pitch, inset: 0 };
      }
      if (prediction.floe !== target || prediction.verdict !== 'safe') continue;
      if (!best || prediction.inset > best.inset) best = { ticks, yaw, pitch, inset: prediction.inset };
    }
    if (best && best.inset >= 1) return best;
  }
  return best;
}

/** Independently replay the actual input tape from the ordinary spawn. */
export function replayCourseWitness(course: Course, controls: readonly Controls[]) {
  const state = createGame(course), landed = [state.bear.floe];
  let minimumEnergy = state.energy, minimumLandingInset: number | null = null, splashes = 0, climbs = 0;
  let consumed = 0;
  for (const control of controls) {
    if (state.outcome || consumed >= MAX_TICKS) break;
    stepGame(course, state, control);
    consumed++;
    minimumEnergy = Math.min(minimumEnergy, state.energy);
    for (const event of state.events) {
      if (event.type === 'land') {
        landed.push(event.floe);
        minimumLandingInset = Math.min(minimumLandingInset ?? Infinity, event.inset);
      } else if (event.type === 'splash') splashes++;
      else if (event.type === 'climb') climbs++;
    }
  }
  return { state, consumed, landed, minimumEnergy, minimumLandingInset, splashes, climbs };
}

/** Produce an uninterrupted tape from the actual spawn, with no teleport, clock edit or charge injection.
 * A failed search is an inconclusive witness, not a proof of impossibility.
 */
export function buildCourseWitness(course: Course, recovery = false): CourseWitness {
  const state = createGame(course), controls: Controls[] = [];
  let problem: string | null = null;
  const tick = (partial: Partial<Controls> = {}): readonly GameEvent[] => {
    if (controls.length >= MAX_TICKS || state.outcome) return [];
    const control = { ...idleControls(), ...partial };
    controls.push(control);
    stepGame(course, state, control);
    return state.events;
  };
  const launch = (plan: Launch) => {
    for (let i = 0; i < plan.ticks; i++) tick({ charge: true });
    tick({ aimYaw: plan.yaw, aimPitch: plan.pitch });
    for (let i = 0; i < MAX_FLIGHT_TICKS && state.bear.mode === 'air'; i++) tick();
  };
  const center = (id: number) => {
    for (let i = 0; i < MAX_CENTER_TICKS; i++) {
      if (state.bear.mode !== 'ice' || state.bear.floe !== id) return false;
      const { x, z } = state.bear.local;
      const distance = Math.hypot(x, z);
      if (distance <= BEAR.runSpeed * DT) return true;
      const delta = directionToWorld(floePose(course.floes[id]!, timeOf(state)), -x / distance, -z / distance);
      tick({ moveX: delta.x, moveZ: delta.z });
    }
    return false;
  };
  if (recovery) {
    const plan = findLaunch(course, state, 1, true);
    if (!plan) problem = 'no bounded deliberate miss found';
    else {
      launch(plan);
      for (let i = 0; i < MAX_RECOVERY_TICKS && !state.outcome; i++) {
        if (state.bear.mode === 'ice') break;
        if (state.bear.mode === 'climb') { tick(); continue; }
        if (state.bear.mode !== 'swim') break;
        if (climbTarget(course, state) === 0) { tick({ climb: true }); continue; }
        const goal = floePose(course.floes[0]!, timeOf(state));
        const dx = goal.x - state.bear.position.x, dz = goal.z - state.bear.position.z;
        const distance = Math.hypot(dx, dz);
        if (distance <= 1e-8) break;
        tick({ moveX: dx / distance, moveZ: dz / distance });
      }
      if (state.bear.mode !== 'ice' || state.bear.floe !== 0 ||
          edgeInfo(FLOE_SHAPES[course.floes[0]!.model].outline, state.bear.local.x, state.bear.local.z).inset < JUMP.uncertainMargin)
        problem = 'failed to recover safely onto spawn floe';
    }
  }
  for (let i = 0; !problem && i + 1 < course.floes.length; i++) {
    if (!center(i)) { problem = `could not reach centre of floe ${i}`; break; }
    const plan = findLaunch(course, state, i + 1);
    if (!plan) { problem = `no bounded input launch from ${i} to ${i + 1}`; break; }
    launch(plan);
    if (state.bear.mode !== 'ice' || state.bear.floe !== i + 1) { problem = `unexpected landing from ${i}`; break; }
  }
  const replay = replayCourseWitness(course, controls);
  if (!problem && (replay.state.outcome !== 'arrived' || replay.consumed !== controls.length)) problem = 'incomplete replay';
  if (!problem && recovery && (replay.splashes !== 1 || replay.climbs !== 1)) problem = 'missing deliberate recovery events';
  return { version: WITNESS_VERSION, seed: course.seed, recovery, controls, landed: replay.landed, outcome: replay.state.outcome,
    minimumEnergy: replay.minimumEnergy, minimumLandingInset: replay.minimumLandingInset, splashes: replay.splashes, climbs: replay.climbs, problem };
}
