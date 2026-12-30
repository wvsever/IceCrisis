import type { Course } from '../src/simulation/course';
import { canonicalCourseIdentity, COURSE_IDENTITY_VERSION } from '../src/simulation/course-identity';
import { createGame, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import { courseProfile } from '../src/world/generate';
import { canonicalTape, divergence, MAX_REPLAY_TICKS, requireReplayCourse } from './replay-contract';
import { sha256 } from './runtime-evidence.mjs';

export const CAPTURE_REPLAY_WITNESS_VERSION = 1;

export interface ReplayCaptureCheckpoint {
  id: string;
  tick: number;
  stateSha256: string;
  frame: { state: GameState };
}

interface ReplayCaptureBinding {
  courseSha256: string;
  tapeSha256: string;
  captures: readonly ReplayCaptureCheckpoint[];
}

const hash = (value: unknown) => sha256(JSON.stringify(value));

/** Recompute expected states from the independent course and the recorded
 * capture tape, never from a browser-observed checkpoint. The adapter passes
 * its canonical tape to driveTape, which canonicalizes it on entry once more.
 * Mirror that existing input contract explicitly, including the spawn-only case.
 */
export function buildCaptureReplayWitness(seed: number, plannedCourse: Course,
    observedCourse: Course, tape: readonly Controls[], binding: ReplayCaptureBinding) {
  if (!Number.isSafeInteger(seed) || seed <= 0 || plannedCourse.seed !== seed)
    throw Error('Capture replay requested seed mismatch');
  requireReplayCourse(observedCourse, plannedCourse);
  if (hash(observedCourse) !== binding.courseSha256 || hash(tape) !== binding.tapeSha256)
    throw Error('Capture replay raw course or tape digest mismatch');
  if (tape.length > MAX_REPLAY_TICKS || !binding.captures.length || binding.captures.length > 64)
    throw Error('Invalid capture replay bounds');

  const oracleTape = tape.length ? canonicalTape(tape) : [];
  const oracle = createGame(plannedCourse), ids = new Set<string>();
  const checkpoints = binding.captures.map(capture => {
    const { id, tick } = capture;
    if (!id || ids.has(id) || !Number.isSafeInteger(tick) || tick < oracle.tick || tick > oracleTape.length)
      throw Error('Invalid or duplicate replay checkpoint: ' + id);
    ids.add(id);
    while (oracle.tick < tick) {
      const previous = oracle.tick;
      stepGame(plannedCourse, oracle, oracleTape[previous]!);
      if (oracle.tick !== previous + 1) throw Error('Independent capture replay stopped at tick ' + previous);
    }
    const observed = capture.frame.state;
    if (observed.tick !== tick || observed.bear.floe !== oracle.bear.floe ||
        observed.score.fish !== oracle.score.fish || observed.score.points !== oracle.score.points ||
        observed.score.metres !== oracle.score.metres || observed.score.streak !== oracle.score.streak)
      throw Error('Capture replay discrete checkpoint mismatch: ' + id);
    const mismatch = divergence(observed, oracle, 'state');
    if (mismatch) throw Error('Capture replay checkpoint ' + id + ': ' + mismatch);
    if (hash(observed) !== capture.stateSha256) throw Error('Capture replay observed state digest mismatch: ' + id);
    return { id, tick, plannedStateSha256: hash(oracle), observedStateSha256: capture.stateSha256 };
  });
  if (oracle.tick !== oracleTape.length) throw Error('Capture replay tape extends beyond final checkpoint');
  const profile = courseProfile(seed);
  return {
    schema: CAPTURE_REPLAY_WITNESS_VERSION, seed, profile,
    courseIdentity: { schema: COURSE_IDENTITY_VERSION,
      plannedSha256: sha256(canonicalCourseIdentity(plannedCourse, profile)),
      observedSha256: sha256(canonicalCourseIdentity(observedCourse, profile)) },
    plannedCourse: structuredClone(plannedCourse), observedCourse: structuredClone(observedCourse),
    tape: structuredClone(tape), oracleTapeSha256: hash(oracleTape), checkpoints,
  };
}

export type CaptureReplayWitness = ReturnType<typeof buildCaptureReplayWitness>;

/** Offline verification: the caller supplies the course independently regenerated
 * from the requested seed at the exact checkout, not witness.plannedCourse.
 * Recompute exact receipts under the same runtime; do not treat different
 * floating-point encodings as proof of geometric divergence.
 */
export function verifyCaptureReplayWitness(seed: number, independentlyGenerated: Course,
    witness: CaptureReplayWitness, binding: ReplayCaptureBinding): void {
  if (witness.schema !== CAPTURE_REPLAY_WITNESS_VERSION) throw Error('Unsupported capture replay witness schema');
  const expected = buildCaptureReplayWitness(seed, independentlyGenerated, witness.observedCourse, witness.tape, binding);
  const mismatch = divergence(witness, expected, 'replayWitness', 0);
  if (mismatch) throw Error('Capture replay witness mismatch: ' + mismatch);
}
