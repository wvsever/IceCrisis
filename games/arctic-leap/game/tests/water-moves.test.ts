import { describe, expect, test, vi } from 'vitest';
import { DT } from '../src/simulation/constants';
import { fishPose } from '../src/simulation/course';
import { createGame, stepGame, type GameState } from '../src/simulation/simulation';
import { buildCourseWitness } from '../src/world/course-witness';
import { generateCourse } from '../src/world/generate';
import { foamTexture } from '../src/rendering/foam-texture';
import { DAYLIGHT, LIGHTS, nightFill, OVERCAST, GOLDEN_HOUR, AURORA } from '../src/rendering/light';
import type { NativeCompute } from '../src/rendering/native-compute';
import { waterLight } from '../src/rendering/ocean-palette';
import { WATER_CELL, WATER_CELLS, WaterCompute, waterCorner } from '../src/rendering/water-compute';
import { PUSHES, WaterEvents } from '../src/rendering/water-events';

const course = generateCourse(2);
/** Into the water and out again. */
const states = (() => {
  const state = createGame(course), all: GameState[] = [];
  for (const control of buildCourseWitness(course, true).controls) {
    stepGame(course, state, control);
    all.push(structuredClone(state));
    if (all.length > 60 && state.bear.mode === 'ice' && all.some((s) => s.bear.mode === 'climb')) break;
  }
  return all;
})();

describe('what moves the water', () => {
  test('the bear splashes once, strokes while it swims, heaves as it climbs, and does the same in a replay', () => {
    const run = () => { const events = new WaterEvents(course); return states.map((s) => events.step(s, 0)); };
    const found = run(), first = states.findIndex((s) => s.bear.mode === 'swim');
    expect(found.slice(0, first).flat()).toEqual([]);
    const { x, z } = states[first]!.bear.position;
    expect(found[first]![0]).toMatchObject({ x, z, push: -9 });
    expect(found.flat().filter((p) => p.push === -9)).toHaveLength(1);
    expect(states.flatMap((s, i) => (s.bear.mode === 'climb' ? found[i]! : [])).filter((p) => p.foam >= 0.2)).toHaveLength(3);
    for (const p of found.flat()) expect(Object.values(p).every(Number.isFinite) && p.radius >= 2 * WATER_CELL).toBe(true);
    for (const tick of found) expect(tick.length).toBeLessThanOrEqual(PUSHES);
    expect(run()).toEqual(found);
  });

  test('a fish near the bear moves it as it breaks out and as it falls back, a caught one never', () => {
    const fish = course.fish.find((f) => f.gap === 0)!, state = createGame(course), events = new WaterEvents({ ...course, fish: [fish] }), signs: number[] = [];
    const count = Math.ceil(fish.period / DT);
    for (let i = 0; i < count; i++) for (const p of events.step({ ...state, tick: i + 1 })) {
      signs.push(Math.sign(p.push));
      expect(fishPose(fish, (i + 1) * DT)).toMatchObject({ x: p.x, z: p.z });
    }
    expect([...signs].sort()).toEqual([-1, 1]);
    const caught = [...state.caught]; caught[fish.id] = true;
    for (let i = 0; i < count; i++) expect(events.step({ ...state, caught, tick: i + 1 })).toEqual([]);
  });
});

describe('the moving water', () => {
  const service = () => {
    const submitTsl = vi.fn(), registerTsl = vi.fn();
    return { submitTsl, registerTsl, compute: { submitTsl, registerTsl } as unknown as NativeCompute, sent: () => submitTsl.mock.calls.map(([id]) => id as string) };
  };
  test('takes one step for each tick, however the ticks are spread over the pictures, and none in a pause', () => {
    const s = service(), water = new WaterCompute(s.compute, course);
    expect(s.registerTsl.mock.calls.map(([id, , bytes]) => [id, bytes])).toEqual([['water-step', WATER_CELLS ** 2 * 32], ['water-show', WATER_CELLS ** 2 * 8]]);
    water.prepare(1);
    expect(s.sent()).toEqual([]);
    for (const state of states.slice(0, 3)) water.advance(state);
    water.prepare(0.5);
    expect(s.sent()).toEqual(['water-step', 'water-step', 'water-step', 'water-show']);
    for (let i = 0; i < 5; i++) water.prepare(0.5);
    expect(s.submitTsl).toHaveBeenCalledTimes(4);
    water.prepare(0.8);
    expect(s.sent().slice(4)).toEqual(['water-show']);
    water.reset();
    expect(water.snapshot()).toMatchObject({ waiting: 0, live: false, corner: null });
    water.prepare(0.8);
    expect(s.submitTsl).toHaveBeenCalledTimes(5);
    water.dispose();
  });
  test('never keeps more ticks waiting than leave a trace', () => {
    const s = service(), water = new WaterCompute(s.compute, course);
    for (let i = 0; i < 1000; i++) water.advance(states[i % states.length]!);
    expect(water.snapshot().waiting).toBe(240);
    water.dispose();
  });
  test('the window moves by whole cells and keeps the bear inside', () => {
    for (const at of [0, 0.04, -0.04, 13.37, -200.01]) {
      const [x, z] = waterCorner(at, at);
      expect([x, z].every(Number.isInteger)).toBe(true);
      expect((at - x * WATER_CELL) / (WATER_CELLS * WATER_CELL)).toBeCloseTo(0.5, 1);
      expect((at - z * WATER_CELL) / (WATER_CELLS * WATER_CELL)).toBeGreaterThan(0.3);
    }
  });
});

describe('the light on the water', () => {
  const sum = (c: readonly number[]) => c.reduce((a, b) => a + b, 0);
  test('leaves the day as it was painted and follows the light of the other times', () => {
    waterLight(DAYLIGHT).body.forEach((v) => expect(v).toBeCloseTo(1, 12));
    expect(waterLight(DAYLIGHT)).toMatchObject({ direct: 1, sun: 1 });
    for (const light of Object.values(LIGHTS)) {
      const { body, foam } = waterLight(light);
      expect([...body, ...foam].every((v) => Number.isFinite(v) && v > 0)).toBe(true);
      if (light !== DAYLIGHT) { expect(sum(body)).toBeLessThan(2.4); expect(sum(foam)).toBeLessThan(sum(waterLight(DAYLIGHT).foam) * 0.7); }
    }
    // Under a closed sky no side of a wave is the sunny one; a low sun colours what stands up from the water.
    expect(waterLight(OVERCAST).direct).toBeLessThan(0.3);
    const [r, , b] = waterLight(GOLDEN_HOUR).foam, day = waterLight(DAYLIGHT).foam;
    expect(r / b).toBeGreaterThan(1.2 * (day[0] / day[2]));
    expect(waterLight(AURORA).body).toEqual(nightFill(AURORA));
  });
});

test('thinner foam covers less of the water, evenly down to nothing, and the picture repeats and never changes', () => {
  const texture = foamTexture(64), { data } = texture.image as { data: Uint8Array }, share = (over: number) => { let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i]! > over * 255) n++; return n / 4096; };
  for (const over of [0.2, 0.5, 0.8]) expect(share(over)).toBeCloseTo(1 - over, 1);
  expect(foamTexture(64).image.data).toEqual(data);
  texture.dispose();
});
