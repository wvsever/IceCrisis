import { describe, expect, test } from 'vitest';
import { createGame, idleControls, stepGame } from '../src/simulation/simulation';
import { sha256 } from '../e2e/runtime-evidence.mjs';
import { buildCaptureReplayWitness, verifyCaptureReplayWitness } from '../e2e/capture-replay-witness';
import { makeCourse, makeFloe } from './helpers';
import { compareMatchedCaptureReplays, type MatchedReplayReceipt } from '../e2e/capture-replay-match';

const seed = 20261227;
const hash = (value: unknown) => sha256(JSON.stringify(value));

function fixture() {
  const planned = { ...makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)]), seed,
    fish: [{ id: 0, gap: 0, center: { x: 0, z: 3.5 }, heading: 0, span: 1.2, period: 4, offset: 0 }] };
  const observed = structuredClone(planned);
  const tape = [idleControls(), idleControls(), idleControls()];
  const state = createGame(observed);
  const shot = (id: string) => ({ id, tick: state.tick, stateSha256: hash(state), frame: { state: structuredClone(state) } });
  const captures = [shot('spawn'), shot('spawn-alt')];
  for (const control of tape) stepGame(observed, state, control);
  captures.push(shot('last'));
  const binding = { courseSha256: hash(observed), tapeSha256: hash(tape), captures };
  return { planned, observed, tape, binding };
}

describe('VPT-01I retained independent capture replay witness', () => {
  test('replays the recorded tape independently, including multiple cases at one tick', () => {
    const { planned, observed, tape, binding } = fixture();
    const witness = buildCaptureReplayWitness(seed, planned, observed, tape, binding);
    expect(witness.checkpoints.map(c => c.tick)).toEqual([0, 0, 3]);
    expect(witness.checkpoints.every(c => c.plannedStateSha256 === c.observedStateSha256)).toBe(true);
    expect(witness.courseIdentity.plannedSha256).toBe(witness.courseIdentity.observedSha256);
    expect(() => verifyCaptureReplayWitness(seed, planned, JSON.parse(JSON.stringify(witness)), binding)).not.toThrow();
    const spawnOnly = { ...binding, tapeSha256: hash([]), captures: binding.captures.slice(0, 2) };
    expect(buildCaptureReplayWitness(seed, planned, observed, [], spawnOnly).checkpoints).toHaveLength(2);
  });

  test('rejects course substitution, tape substitution and modified checkpoint state even with a recomputed hash', () => {
    const { planned, observed, tape, binding } = fixture();
    const changed = structuredClone(observed);
    changed.fish[0]!.center.x += 0.02;
    expect(() => buildCaptureReplayWitness(seed, planned, changed, tape,
      { ...binding, courseSha256: hash(changed) })).toThrow('course.fish.0.center.x');
    expect(() => buildCaptureReplayWitness(seed, planned, observed,
      [{ ...tape[0]!, charge: true }, ...tape.slice(1)], binding)).toThrow('digest mismatch');
    const bad = structuredClone(binding);
    bad.captures[2]!.frame.state.energy -= 0.1;
    bad.captures[2]!.stateSha256 = hash(bad.captures[2]!.frame.state);
    expect(() => buildCaptureReplayWitness(seed, planned, observed, tape, bad)).toThrow('state.energy');
    const wrongHash = structuredClone(binding);
    wrongHash.captures[0]!.stateSha256 = '0'.repeat(64);
    expect(() => buildCaptureReplayWitness(seed, planned, observed, tape, wrongHash)).toThrow('state digest mismatch');
  });

  test('rejects duplicate or missing final checkpoint and fabricated planned digest', () => {
    const { planned, observed, tape, binding } = fixture();
    expect(() => buildCaptureReplayWitness(seed, planned, observed, tape,
      { ...binding, captures: [binding.captures[0]!, binding.captures[0]!, binding.captures[2]!] })).toThrow('duplicate replay checkpoint');
    expect(() => buildCaptureReplayWitness(seed, planned, observed, tape,
      { ...binding, captures: binding.captures.slice(0, 2) })).toThrow('extends beyond final checkpoint');
    const witness = buildCaptureReplayWitness(seed, planned, observed, tape, binding);
    witness.checkpoints[0]!.plannedStateSha256 = '0'.repeat(64);
    expect(() => verifyCaptureReplayWitness(seed, planned, witness, binding)).toThrow('plannedStateSha256');
  });

  test('separates exact state hashes from the unchanged numerical equivalence contract', () => {
    const { planned, observed, tape, binding } = fixture();
    const changed = structuredClone(binding);
    changed.captures[2]!.frame.state.bear.position.x += 1e-10;
    changed.captures[2]!.stateSha256 = hash(changed.captures[2]!.frame.state);
    const witness = buildCaptureReplayWitness(seed, planned, observed, tape, changed);
    expect(witness.checkpoints[2]!.plannedStateSha256).not.toBe(witness.checkpoints[2]!.observedStateSha256);
    const fractional = structuredClone(binding);
    fractional.captures[2]!.frame.state.score.points += 1e-10;
    fractional.captures[2]!.stateSha256 = hash(fractional.captures[2]!.frame.state);
    expect(() => buildCaptureReplayWitness(seed, planned, observed, tape, fractional)).toThrow('discrete checkpoint mismatch');
  });
});

describe('VPT-01I matched capture replay comparison', () => {
  const head = 'a'.repeat(40), digest = 'b'.repeat(64);
  function pair() {
    const { planned, observed, tape, binding } = fixture();
    const cases = binding.captures.map(({ id, tick }) => ({ id, tick, hud: false }));
    const make = (backend: 'webgl2' | 'webgpu'): MatchedReplayReceipt => ({
      ...structuredClone(binding), status: 'captured', checkout: head, commit: head,
      settings: { seed, backend, quality: 'low', light: 'daylight', camera: 'steady', viewport: { width: 640, height: 360 },
        dpr: 1, model: { stage: 'legacy-approved', revision: digest, sha256: digest } },
      browser: 'test-browser', userAgent: 'test-agent', host: { platform: 'linux', architecture: 'x64' },
      stageManifestSha256: digest, courseProfile: 'legacy-v1',
      build: { status: 'hashed-static-build', commit: head, digest, lockfileSha256: digest }, assets: { digest },
      replayWitness: buildCaptureReplayWitness(seed, planned, observed, tape, binding),
      captures: binding.captures.map(c => ({ ...structuredClone(c), hud: false,
        frame: { ...structuredClone(c.frame), context: backend, graphics: { backend, phase: 'ready' } } })),
    });
    return { planned, cases, gl: make('webgl2'), gpu: make('webgpu') };
  }
  test('matches complete independently selected cases without requiring pixel equality', () => {
    const { planned, cases, gl, gpu } = pair();
    expect(compareMatchedCaptureReplays(head, planned, cases, gl, gpu)).toMatchObject({
      disposition: 'matching-recorded-capture-replays', ticks: 3, cases, backends: ['webgl2', 'webgpu'] });
  });
  test('rejects fallback, stale builds, different model and substituted cases', () => {
    const { planned, cases, gl, gpu } = pair();
    const fallback = structuredClone(gpu);
    fallback.captures[0]!.frame.context = 'webgl2';
    expect(() => compareMatchedCaptureReplays(head, planned, cases, gl, fallback)).toThrow('backend mismatch');
    const stale = structuredClone(gpu);
    stale.build.commit = 'c'.repeat(40);
    expect(() => compareMatchedCaptureReplays(head, planned, cases, gl, stale)).toThrow('HEAD_SHA');
    const model = structuredClone(gpu);
    model.settings.model.sha256 = 'c'.repeat(64);
    expect(() => compareMatchedCaptureReplays(head, planned, cases, gl, model)).toThrow('settings.model.sha256');
    expect(() => compareMatchedCaptureReplays(head, planned, cases.slice(0, 2), gl, gpu)).toThrow('case inventory');
  });
  test('rejects matched-looking but altered checkpoint and tape receipts', () => {
    const { planned, cases, gl, gpu } = pair();
    const changed = structuredClone(gpu);
    changed.replayWitness.checkpoints[0]!.plannedStateSha256 = '0'.repeat(64);
    expect(() => compareMatchedCaptureReplays(head, planned, cases, gl, changed)).toThrow('plannedStateSha256');
    const bad = structuredClone(gpu);
    bad.tapeSha256 = '0'.repeat(64);
    expect(() => compareMatchedCaptureReplays(head, planned, cases, gl, bad)).toThrow('digest mismatch');
  });
});
