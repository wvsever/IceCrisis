import { describe, expect, test } from 'vitest';
import { JUMP } from '../src/simulation/constants';
import { createGame, idleControls, stepGame } from '../src/simulation/simulation';
import { canonicalTape, compareReplays, divergence, requireGameplayBackend } from '../e2e/replay-contract';
import { makeCourse, makeFloe } from './helpers';

describe('GPU-10 replay qualification contract', () => {
  test('canonicalizes supported movement and rejects malformed tapes before execution', () => {
    const idle = idleControls();
    expect(canonicalTape([idle])).toEqual([idle]);
    const [forward] = canonicalTape([{ ...idle, moveX: 1, aimYaw: 0 }]);
    expect(forward!.aimYaw).toBe(Math.PI / 2);
    expect(forward!.moveX).toBe(1);
    expect(() => canonicalTape([])).toThrow('length');
    expect(() => canonicalTape([{ ...idle, moveX: 0.4 }])).toThrow('analog');
    expect(() => canonicalTape([{ ...idle, aimYaw: NaN }])).toThrow('non-finite');
    expect(() => canonicalTape([{ ...idle, aimPitch: JUMP.maxAngle + 0.01 }])).toThrow('pitch');
    expect(() => canonicalTape([{ ...idle, catch: 1 as unknown as boolean }])).toThrow('boolean');
  });

  test('fallback, probe-only success, lost or unidentified canvas cannot pass backend identity', () => {
    expect(() => requireGameplayBackend('webgpu', 'webgl2', 'webgl2', 'ready')).toThrow('mismatch');
    expect(() => requireGameplayBackend('webgpu', 'webgpu', 'unknown', 'ready')).toThrow('mismatch');
    expect(() => requireGameplayBackend('webgpu', 'webgpu', 'webgpu', 'lost')).toThrow('mismatch');
    expect(() => requireGameplayBackend('webgl2', 'webgl2', 'webgl2', 'ready')).not.toThrow();
    expect(() => requireGameplayBackend('webgpu', 'webgpu', 'webgpu', 'ready')).not.toThrow();
  });

  test('exact replay comparison rejects wrong inputs, missing ticks and changed state', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)]);
    const control = idleControls(), state = createGame(course);
    stepGame(course, state, control);
    const good = { controls: [control], trace: [state] };
    expect(compareReplays(good, structuredClone(good))).toBeNull();
    expect(compareReplays(good, { controls: [control], trace: [] })).toMatch(/length/);
    const bad = structuredClone(good);
    bad.trace[0]!.tick = 2;
    expect(compareReplays(good, bad)).toMatch(/tick sequence/);
    bad.trace[0]!.tick = 1;
    bad.trace[0]!.energy -= 1e-9;
    expect(compareReplays(good, bad)).toMatch(/energy/);
    expect(compareReplays(good, { ...good, controls: [{ ...control, charge: true }] })).toMatch(/charge/);
    expect(divergence(NaN, NaN)).not.toBeNull();
    expect(divergence(Infinity, Infinity)).not.toBeNull();
  });
});
