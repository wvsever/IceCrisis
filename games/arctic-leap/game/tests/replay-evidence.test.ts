import { describe, expect, test } from 'vitest';
import { inventoryDigest, sha256 } from '../e2e/runtime-evidence.mjs';
import { compareBackendEvidence, firstMismatch } from '../e2e/replay-evidence.mjs';
import { idleControls, createGame, type GameState, type GameEvent } from '../src/simulation/simulation';
import { makeCourse, makeFloe } from './helpers';

// Synthetic comparator fixtures only: not evidence of a WebGPU run or real gameplay.
function fixture(backend: 'webgl2' | 'webgpu', scenario: 'catch' | 'recovery' = 'catch') {
  const course = { ...makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)]), seed: 2,
    fish: [{ id: 0, gap: 0, center: { x: 0, z: 3.5 }, heading: 0, span: 1.2, period: 4, offset: 0 }] };
  const initial = createGame(course);
  const at = { x: 0, y: 1, z: 0 };
  const events: GameEvent[] = scenario === 'catch' ?
    [{ type: 'launch', position: at }, { type: 'catch', position: at, fish: 0, points: 10 }, { type: 'land', position: at, floe: 1, inset: 1 }] :
    [{ type: 'launch', position: at }, { type: 'splash', position: at }, { type: 'climb', position: at }];
  const modes = scenario === 'catch' ? ['ice','air','air','ice','ice'] as const : ['ice','air','swim','climb','ice'] as const;
  const trace: GameState[] = modes.map((mode, i) => {
    const s = structuredClone(initial);
    s.tick = i + 1;
    s.bear.mode = mode;
    s.bear.floe = mode === 'ice' ? (scenario === 'catch' && i >= 3 ? 1 : 0) : -1;
    s.events = i >= 1 && i <= 3 ? [events[i - 1]!] : [];
    if (scenario === 'catch' && i >= 2) { s.caught[0] = true; s.score.fish = 1; s.score.streak = 1; s.score.points = 10; }
    return s;
  });
  const plannedTape = trace.map((_, i) => ({ ...idleControls(), catch: scenario === 'catch' && i >= 2 }));
  const files = [{ path: 'index.html', bytes: 1, sha256: sha256('a') }], commit = 'a'.repeat(40);
  return { schema: 2, replayContractVersion: 1, commit, seed: course.seed, quality: 'low',
    actualBackend: backend, browser: 'test-browser', host: { platform: 'linux', architecture: 'x64' },
    build: { status: 'hashed-static-build', commit, lockfileSha256: sha256('lock'), digest: inventoryDigest(files), files },
    identity: { course, aim: { yaw: 0, pitch: Math.PI / 4 }, viewport: { width: 640, height: 360, devicePixelRatio: 1 },
      userAgent: 'test-agent', canvasContext: backend, graphics: { backend, phase: 'ready' } },
    initial, restarted: structuredClone(initial), plannedTape, actualControls: structuredClone(plannedTape), trace,
    events: trace.flatMap(s => s.events.map(event => ({ tick: s.tick, event }))),
  };
}

describe('GPU-10 offline cross-backend receipt comparison', () => {
  test.each(['catch','recovery'] as const)('matches a complete synthetic %s scenario without claiming hardware execution', scenario => {
    const result = compareBackendEvidence(fixture('webgl2', scenario), fixture('webgpu', scenario), scenario);
    expect(result.disposition).toBe('matching-recorded-gameplay-traces');
    expect(result.ticks).toBe(5);
    expect(result.limitations.join(' ')).toContain('No WebGPU device');
  });
  test('refuses fallback, absent actual context and non-ready graphics', () => {
    const gl = fixture('webgl2'), gpu = fixture('webgpu');
    expect(() => compareBackendEvidence(gl, gl, 'catch')).toThrow('backend');
    gpu.identity.canvasContext = 'webgl2';
    expect(() => compareBackendEvidence(gl, gpu, 'catch')).toThrow('backend');
    gpu.identity.canvasContext = 'webgpu';
    gpu.identity.graphics.phase = 'lost';
    expect(() => compareBackendEvidence(gl, gpu, 'catch')).toThrow('backend');
  });
  test('rejects stale builds and mismatched environment before trace comparison', () => {
    const gl = fixture('webgl2'), gpu = fixture('webgpu');
    gpu.build.files[0]!.sha256 = sha256('changed');
    expect(() => compareBackendEvidence(gl, gpu, 'catch')).toThrow('digest');
    gpu.build.digest = inventoryDigest(gpu.build.files);
    expect(() => compareBackendEvidence(gl, gpu, 'catch')).toThrow('build.digest');
    const other = fixture('webgpu');
    other.identity.viewport.devicePixelRatio = 2;
    expect(() => compareBackendEvidence(gl, other, 'catch')).toThrow('viewport');
    other.identity.viewport.devicePixelRatio = 1;
    other.commit = 'b'.repeat(40);
    expect(() => compareBackendEvidence(gl, other, 'catch')).toThrow('HEAD_SHA');
  });
  test('detects partial, reordered or changed gameplay evidence', () => {
    const gl = fixture('webgl2'), gpu = fixture('webgpu');
    gpu.trace.pop();
    expect(() => compareBackendEvidence(gl, gpu, 'catch')).toThrow('Incomplete');
    const reordered = fixture('webgpu');
    reordered.trace[1]!.tick = 1;
    expect(() => compareBackendEvidence(gl, reordered, 'catch')).toThrow('tick sequence');
    const changed = fixture('webgpu');
    changed.trace[2]!.energy -= 1e-9;
    expect(() => compareBackendEvidence(gl, changed, 'catch')).toThrow('trace.2.energy');
    const input = fixture('webgpu');
    input.actualControls[0]!.charge = true;
    expect(() => compareBackendEvidence(gl, input, 'catch')).toThrow('actualControls.0.charge');
    const restart = fixture('webgpu');
    restart.restarted.score.points = 1;
    expect(() => compareBackendEvidence(gl, restart, 'catch')).toThrow('restart');
    const missing = fixture('webgpu');
    missing.events.pop();
    expect(() => compareBackendEvidence(gl, missing, 'catch')).toThrow('events');
  });
  test('first divergence is key-order independent and rejects nonfinite numbers', () => {
    expect(firstMismatch({ a: 1, b: 2 }, { b: 2, a: 1 })).toBeNull();
    expect(firstMismatch(NaN, NaN)).toBe('value');
    expect(firstMismatch([1, 2], [1, 3])).toBe('value.1');
  });
});
