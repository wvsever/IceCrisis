import type { Course } from '../src/simulation/course';
import { JUMP } from '../src/simulation/constants';
import { wrapAngle } from '../src/simulation/math';
import { stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import type { GraphicsBackend } from '../src/rendering/graphics';

export const REPLAY_CONTRACT_VERSION = 1;
export const CONTROL_TOLERANCE = 1e-8;
export const MAX_REPLAY_TICKS = 14_400;

/** The DOM driver supports stationary and unit forward motion with a synthetic drag,
 * plus the five discrete controls. Reject unsupported analog movement before starting.
 */
export function canonicalTape(tape: readonly Controls[]): Controls[] {
  if (!tape.length || tape.length > MAX_REPLAY_TICKS) throw new Error('Invalid replay tape length');
  return tape.map((control, index) => {
    const fail = (why: string): never => { throw new Error('Replay tick ' + (index + 1) + ': ' + why); };
    const { moveX, moveZ, aimYaw, aimPitch, walk, charge, cancel, catch: snap, climb } = control;
    if (![moveX, moveZ, aimYaw, aimPitch].every(Number.isFinite)) fail('non-finite input');
    if (![walk, charge, cancel, snap, climb].every(v => typeof v === 'boolean')) fail('non-boolean discrete input');
    if (aimPitch < JUMP.minAngle || aimPitch > JUMP.maxAngle) fail('unsupported aim pitch');
    const magnitude = Math.hypot(moveX, moveZ);
    if (magnitude !== 0 && Math.abs(magnitude - 1) > CONTROL_TOLERANCE) fail('unsupported analog movement');
    const yaw = wrapAngle(magnitude === 0 ? aimYaw : Math.atan2(moveX, moveZ));
    return { moveX: magnitude === 0 ? 0 : Math.sin(yaw), moveZ: magnitude === 0 ? 0 : Math.cos(yaw),
      aimYaw: yaw, aimPitch, walk, charge, cancel, catch: snap, climb };
  });
}

/** Numeric tolerance is explicit; non-finite quantities, types and structure never compare equal. */
export function divergence(a: unknown, b: unknown, path = 'state', tolerance = CONTROL_TOLERANCE): string | null {
  if (typeof a === 'number' && typeof b === 'number') {
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tolerance
      ? null : path + ': ' + a + ' != ' + b;
  }
  if (a === b && (a === null || typeof a !== 'object')) return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object'
    || Array.isArray(a) !== Array.isArray(b)) return path + ': different value or type';
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return path + ': different array length';
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  if (Object.keys(left).length !== Object.keys(right).length) return path + ': different field count';
  for (const key of Object.keys(left)) {
    if (!Object.hasOwn(right, key)) return path + '.' + key + ': missing field';
    const found = divergence(left[key], right[key], path + '.' + key, tolerance);
    if (found) return found;
  }
  return null;
}

/** Validate the static course against an independently generated expectation before
 * accepting a browser replay. The existing oracle tolerance is unchanged; raw
 * evidence hashes still bind the exact serialized course bytes, not this comparison.
 */
export function requireReplayCourse(actual: Course, expected: Course): void {
  if (actual.seed !== expected.seed) throw new Error('Replay course seed mismatch: ' + actual.seed + ' != ' + expected.seed);
  const mismatch = divergence(actual, expected, 'course');
  if (mismatch) throw new Error('Replay course mismatch: ' + mismatch);
  // Identifiers and gap assignments are discrete; the continuous numerical
  // tolerance must not permit fractional identifiers or altered array order.
  for (const [i, floe] of actual.floes.entries()) {
    if (floe.id !== expected.floes[i]!.id)
      throw new Error('Replay course mismatch: course.floes.' + i + '.id');
  }
  for (const [i, fish] of actual.fish.entries()) {
    if (fish.id !== expected.fish[i]!.id)
      throw new Error('Replay course mismatch: course.fish.' + i + '.id');
    if (fish.gap !== expected.fish[i]!.gap)
      throw new Error('Replay course mismatch: course.fish.' + i + '.gap');
  }
}

/** Advance solely from the independent plan. A reconstructed browser control
 * is evidence to compare, not a substitute input to the oracle.
 */
export function advanceReplayOracle(course: Course, oracle: GameState, planned: Controls,
    observedControl: Controls, observedState: GameState): void {
  const next = oracle.tick + 1;
  const inputMismatch = divergence(observedControl, planned, 'control');
  if (inputMismatch) throw new Error('Replay input tick ' + next + ': ' + inputMismatch);
  if (observedState.tick !== next) throw new Error('Invalid observed replay tick: expected ' + next + ', got ' + observedState.tick);
  stepGame(course, oracle, planned);
  if (oracle.tick !== next) throw new Error('Replay oracle did not advance to tick ' + next);
  const mismatch = divergence(observedState, oracle);
  if (mismatch) throw new Error('Replay state tick ' + next + ': ' + mismatch);
}

/** A probe or fallback cannot substitute for the actual gameplay canvas. This
 * checks context identity only; WebGPU device/pipeline receipts are separate.
 */
export function requireGameplayBackend(expected: GraphicsBackend, reported: string, context: string, phase: string) {
  if (phase !== 'ready' || reported !== expected || context !== expected)
    throw new Error('Gameplay backend mismatch: expected ' + expected + ', reported ' + reported
      + ', canvas ' + context + ', phase ' + phase);
}

/** Same-browser replay equivalence uses exact values, not the oracle tolerance.
 * Reject missing ticks and truncated traces before comparing states.
 */
export function compareReplays(a: { controls: readonly Controls[]; trace: readonly GameState[] },
  b: { controls: readonly Controls[]; trace: readonly GameState[] }): string | null {
  if (!a.controls.length || a.controls.length !== a.trace.length || b.controls.length !== b.trace.length
    || a.controls.length !== b.controls.length) return 'Incomplete or unequal replay lengths';
  for (let i = 0; i < a.controls.length; i++) {
    if (a.trace[i]!.tick !== i + 1 || b.trace[i]!.tick !== i + 1) return 'Invalid tick sequence at ' + (i + 1);
    const input = divergence(a.controls[i], b.controls[i], 'controls[' + i + ']', 0);
    if (input) return input;
    const state = divergence(a.trace[i], b.trace[i], 'trace[' + i + ']', 0);
    if (state) return state;
  }
  return null;
}
