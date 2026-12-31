import type { ReliefPrints } from '../../../../arctic-engine/ice/relief-prints.ts';
import { Mesh } from 'three';
import { describe, expect, test, vi } from 'vitest';
import { Effects } from '../src/rendering/effects';
import { BURSTS, flakesIn } from '../src/rendering/effects/burst-kinds';
import { createGameEffects } from '../src/rendering/effects/node-factory';
import { DAYLIGHT, LIGHTS } from '../src/rendering/light';
import type { NativeCompute } from '../../../../arctic-engine/gpu/compute/native-compute.ts';
import { floePose } from '../src/simulation/course';
import { createGame } from '../src/simulation/simulation';
import { defaultCourse } from './helpers';

const service = () => {
  const submitTsl = vi.fn(), bytes: number[] = [];
  const compute = { capabilities: { maxStorageBufferBindingSize: 2 ** 27, maxBufferSize: 2 ** 28, maxComputeWorkgroupsPerDimension: 65535 },
    registerTsl: (_id: string, _node: unknown, n: number) => { bytes.push(n); }, submitTsl } as unknown as NativeCompute;
  return { compute, submitTsl, bytes };
};
const LEVELS = ['low', 'medium', 'high'] as const, at = { x: 0, y: 0.26, z: 0 };

describe('the effects of the game on WebGPU', () => {
  test.each(LEVELS)('%s: one dispatch per event, one draw call per system, and nothing for each drop on the processor', (quality) => {
    const course = defaultCourse(), { compute, submitTsl, bytes } = service(), effects = new Effects(course, quality, undefined, DAYLIGHT, createGameEffects(compute, quality, DAYLIGHT));
    const meshes = effects.group.children.filter((o): o is Mesh => o instanceof Mesh);
    expect(meshes).toHaveLength(5);
    expect(bytes.reduce((a, b) => a + b)).toBe(BURSTS[quality].capacity * 64 + flakesIn(quality, 'daylight') * 16);
    const after = (act: () => void) => { const before = submitTsl.mock.calls.length; act(); return submitTsl.mock.calls.length - before; };
    expect(after(() => effects.handle({ type: 'splash', position: at, speed: 7 }, 1))).toBe(1);
    expect(after(() => effects.handle({ type: 'fish-out', position: at, fish: 0 }, 1))).toBe(1);
    expect(after(() => effects.handle({ type: 'land', position: at, yaw: 0, floe: 0, speed: 6, inset: 1 }, 1))).toBe(1);
    expect(after(() => effects.handle({ type: 'step', position: at, yaw: 0, paw: 'FL', floe: 0, running: true }, 1))).toBe(1);
    expect(after(() => effects.handle({ type: 'stroke', position: { x: 1000, y: 0, z: 1000 }, yaw: 0, paw: 'FL' }, 1))).toBe(1);
    expect(effects.air.alive(1.1)).toBe(0);
    expect(effects.foam.alive(1.2)).toBeGreaterThan(0);
    effects.dispose();
  });

  test('a wet, shaking and breathing bear is moved by the graphics card too, and a pause adds nothing', () => {
    const course = defaultCourse(), { compute, submitTsl } = service(), effects = new Effects(course, 'high', undefined, DAYLIGHT, createGameEffects(compute, 'high', DAYLIGHT));
    const { bear } = createGame(course), bursts = () => submitTsl.mock.calls.filter(([id]) => id === 'ar10-bursts').length;
    const update = (t: number, shake = 0) => effects.update(t, course.floes.map((f) => floePose(f, t)), at, 0, at, { ...bear, charge: -1 }, shake);
    effects.handle({ type: 'climb', position: at, yaw: 0, floe: 0 }, 5);
    effects.handle({ type: 'climbed', position: at, yaw: 0, floe: 0 }, 5);
    update(5);
    const before = bursts();
    for (let i = 1; i <= 36; i++) update(5 + i / 60, i / 60);
    const during = bursts();
    expect(during).toBeGreaterThan(before + 5);
    expect(effects.breaths).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) update(5.6, 0.6);
    expect(bursts()).toBe(during);
    expect(effects.air.alive(5.6)).toBe(0);
    effects.dispose();
  });

  test('paw prints can be left to the snow', () => {
    const added: unknown[] = [], tracks = { add: (track: unknown) => { added.push(track); }, reset() {} } as unknown as ReliefPrints;
    const course = defaultCourse(), effects = new Effects(course, 'high', undefined, LIGHTS.aurora, createGameEffects(service().compute, 'high', LIGHTS.aurora, tracks));
    expect(effects.group.children.filter((o) => o instanceof Mesh)).toHaveLength(4);
    effects.handle({ type: 'land', position: at, yaw: 0, floe: 0, speed: 6, inset: 1 }, 1);
    expect(effects.prints.alive(2)).toBe(0);
    expect(added).toHaveLength(4);
    effects.dispose();
  });
});
