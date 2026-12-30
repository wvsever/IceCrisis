import { InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import { describe, expect, test } from 'vitest';
import type { Moment } from '../src/feedback/moments';
import { floePose, floeTop, toLocal, toWorld, type FloePose } from '../src/simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { createGame } from '../src/simulation/simulation';
import { Effects, EFFECTS } from '../src/rendering/effects';
import { Pool } from '../src/rendering/effects/pool';
import { defaultCourse, makeCourse, makeFloe } from './helpers';

const LEVELS = ['low', 'medium', 'high'] as const;
const origin = { x: 0, y: 0, z: 0 };
const splash: Moment = { type: 'splash', position: origin, speed: 7 };
const poses = (time: number): FloePose[] => defaultCourse().floes.map((f) => floePose(f, time));
const contents = (pool: Pool) => ['from', 'go', 'look', 'more'].map((name) => pool.geometry.getAttribute(name)).filter(Boolean).map((a) => [...a!.array]);

describe('pool', () => {
  test('reuses the oldest quad and never grows', () => {
    const pool = new Pool(4, ['from', 'go']);
    expect([0, 1, 2, 3, 4, 5].map((t) => pool.add(t, 10))).toEqual([0, 1, 2, 3, 0, 1]);
    expect(pool.alive(5)).toBe(4);
    expect(pool.read(0, 0)[3]).toBe(4);
    expect(pool.geometry.instanceCount).toBe(4);
  });

  test('knows when there is nothing left to draw', () => {
    const pool = new Pool(2, ['from', 'go']);
    expect(pool.busy(0)).toBe(false);
    pool.add(1, 2);
    expect(pool.busy(2.9)).toBe(true);
    expect(pool.busy(3)).toBe(false);
    pool.add(4, 2);
    pool.clear();
    expect(pool.busy(4.5)).toBe(false);
    expect(pool.alive(4.5)).toBe(0);
  });
});

describe('effects', () => {
  test.each(LEVELS)('%s: a splash fits in the pool, starts with the event and is gone within two seconds and a bit', (level) => {
    const effects = new Effects(defaultCourse(), level);
    effects.handle(splash, 10);
    expect(effects.air.alive(9.99)).toBe(0);
    expect(effects.air.alive(10.1)).toBe(EFFECTS[level].splash);
    expect(effects.foam.alive(10.2)).toBe(EFFECTS[level].splashFoam);
    expect(effects.air.busy(12.2) || effects.foam.busy(12.2)).toBe(false);
  });

  test.each(LEVELS)('%s: counts breaths for the sound, even where none is drawn, but not while the bear aims or flies', (level) => {
    const effects = new Effects(defaultCourse(), level), { bear } = createGame(defaultCourse());
    const wait = (from: number, change: Partial<typeof bear>) => { const before = effects.breaths; for (let t = from; t < from + 20; t += 0.1) effects.update(t, poses(t), origin, 0, origin, { ...bear, ...change }); return effects.breaths - before; };
    expect(wait(0, {})).toBeGreaterThan(4);
    expect(wait(20, { charge: 0.5 })).toBe(0);
    expect(wait(40, { mode: 'air' })).toBe(0);
    expect(wait(60, { mode: 'swim' })).toBeGreaterThan(6);
    effects.reset();
    expect(effects.breaths).toBe(0);
  });

  test('lower levels draw less, and Low has no snowfall or breath', () => {
    for (const key of ['air', 'foam', 'prints', 'splash', 'fish', 'kick', 'drips', 'breath', 'flakes'] as const) {
      expect(EFFECTS.low[key]).toBeLessThan(EFFECTS.medium[key]);
      expect(EFFECTS.medium[key]).toBeLessThan(EFFECTS.high[key]);
    }
    expect(EFFECTS.low.flakes + EFFECTS.low.breath).toBe(0);
  });

  test.each(LEVELS)('%s: at most four draw calls and 2,400 triangles, none of them casting shadows', (level) => {
    const meshes: Mesh[] = [];
    new Effects(defaultCourse(), level).group.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
    expect(meshes.length).toBeLessThanOrEqual(4);
    expect(meshes.reduce((sum, m) => sum + (m.geometry as InstancedBufferGeometry).instanceCount * 2, 0)).toBeLessThanOrEqual(2400);
    expect(meshes.some((m) => m.castShadow)).toBe(false);
  });

  test('the same run gives the same effects, also after a restart', () => {
    const play = (effects: Effects) => {
      effects.handle(splash, 1);
      effects.handle({ type: 'land', position: { x: 0, y: 0.26, z: 0 }, yaw: 1, floe: 0, speed: 6, inset: 1 }, 2);
      return [contents(effects.air), contents(effects.foam), contents(effects.prints)];
    };
    const a = new Effects(defaultCourse(), 'medium'), first = play(a);
    expect(play(new Effects(defaultCourse(), 'medium'))).toEqual(first);
    a.reset();
    expect(a.air.alive(1.1)).toBe(0);
    expect(play(a)).toEqual(first);
  });

  test('a print lies under its paw, on top of the ice, and rides on the drifting floe', () => {
    const floe = makeFloe(0, 3, 4, { heading: 0.8, driftX: { amplitude: 0.4, rate: 0.5, phase: 0 }, turn: { amplitude: 0.15, rate: 0.4, phase: 1 } });
    const course = makeCourse([floe]), effects = new Effects(course, 'high'), time = 7, paw = { x: 3.6, y: floeTop(floe), z: 4.5 };
    effects.handle({ type: 'step', position: paw, yaw: 0.5, paw: 'FL', floe: 0, running: false }, time);
    const [x, y, z] = effects.prints.read(0, 0), back = toWorld(floePose(floe, time), x, z);
    expect(back.x).toBeCloseTo(paw.x, 5);
    expect(back.z).toBeCloseTo(paw.z, 5);
    expect(y - floeTop(floe)).toBeGreaterThan(0);
    expect(y - floeTop(floe)).toBeLessThan(0.02);
    // It appears when the paw leaves, not while it still stands there.
    expect(effects.prints.alive(time + 0.1)).toBe(0);
    expect(effects.prints.alive(time + 1)).toBe(1);
  });

  test('no print hangs over the edge of the ice', () => {
    const floe = makeFloe(0, 0, 0), effects = new Effects(makeCourse([floe]), 'high'), shape = FLOE_SHAPES[floe.model];
    let kept = 0;
    for (let i = 0; i < 90; i++) {
      const position = { x: -3.5 + (i % 10) * 0.75, y: shape.top, z: -3 + Math.floor(i / 10) * 0.75 }, inside = edgeInfo(shape.outline, position.x, position.z).inset > 0.04;
      effects.handle({ type: 'step', position, yaw: 0, paw: 'HR', floe: 0, running: false }, 1);
      if (inside) kept++;
      expect(effects.prints.alive(3)).toBe(kept);
      if (!kept) continue;
      const [x, , z] = effects.prints.read(kept - 1, 0), local = toLocal(floePose(floe, 1), x, z);
      expect(edgeInfo(shape.outline, local.x, local.z).inset).toBeGreaterThan(0);
    }
    expect(kept).toBeGreaterThan(20);
  });

  test('a wet bear drips for a while and then stops; a pause adds nothing', () => {
    const course = defaultCourse(), effects = new Effects(course, 'high'), { bear } = createGame(course), at = bear.position;
    effects.handle({ type: 'climb', position: origin, yaw: 0, floe: 0 }, 5);
    effects.handle({ type: 'climbed', position: at, yaw: 0, floe: 0 }, 5);
    const update = (time: number) => effects.update(time, poses(time), at, 0, at, { ...bear, charge: 0.5 });
    for (let t = 5; t < 7; t += 0.1) update(t);
    const during = effects.air.alive(6.9), before = contents(effects.air);
    expect(during).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) update(6.9);
    expect(contents(effects.air)).toEqual(before);
    for (let t = 7; t < 12; t += 0.1) update(t);
    expect(effects.air.alive(11.9)).toBe(0);
  });

  test('a climbing bear pushes snow away and leaves prints, on the floe that it climbs', () => {
    const course = defaultCourse(), { bear } = createGame(course), on = 2, floe = course.floes[on]!;
    const outline = FLOE_SHAPES[floe.model].outline, edge = outline.reduce((a, b) => (b.z < a.z ? b : a)), to = { x: edge.x, z: edge.z + 0.5 }, from = { x: edge.x, z: edge.z - 0.45 };
    const climb = (count: number) => {
      const effects = new Effects(course, 'high');
      effects.handle({ type: 'climb', position: bear.position, yaw: 0, floe: on }, 0);
      const seen: number[] = [];
      for (let i = 0; i <= count; i++) {
        const time = i / 60, pose = floePose(floe, time), place = toWorld(pose, to.x, to.z), at = { x: place.x, y: floeTop(floe), z: place.z };
        effects.update(time, poses(time), at, 0, at, { ...bear, mode: 'climb', floe: on, climb: { time, from, to } });
        seen.push(effects.prints.alive(time));
      }
      return { effects, seen };
    };
    const { effects, seen } = climb(100);
    expect(seen[10]).toBe(0);
    // A print shows once its paw has left it, the last three as the bear walks on. Of the eight places three are too close to this edge for a print.
    expect(seen.at(-1)).toBe(2);
    const prints = effects.prints.alive(2.1);
    expect(prints).toBe(5);
    for (let i = 0; i < prints; i++) {
      const [x, , z] = effects.prints.read(i, 0);
      expect(edgeInfo(outline, x!, z!).inset).toBeGreaterThan(0);
      expect(Math.abs(x! - edge.x)).toBeLessThan(0.3);
      expect(effects.prints.read(i, 1)[0]).toBe(on);
    }
    expect(contents(climb(100).effects.air)).toEqual(contents(effects.air));
  });

  test('water pours off a climbing bear, beside the ice onto the water and over the ice onto the ice', () => {
    const course = defaultCourse(), effects = new Effects(course, 'high'), { bear } = createGame(course), floe = course.floes[0]!, pose = floePose(floe, 0);
    const top = floeTop(floe), edge = FLOE_SHAPES[floe.model].outline.reduce((a, b) => (b.z < a.z ? b : a)), at = { x: pose.x + edge.x, y: top, z: pose.z + edge.z };
    effects.handle({ type: 'climb', position: at, yaw: 0, floe: 0 }, 0);
    const climbing = (time: number) => effects.update(time, poses(0), at, 0, at, { ...bear, mode: 'climb', floe: 0, climb: { ...bear.climb, time } });
    for (let t = 0; t < 0.45; t += 0.05) climbing(t);
    const during = effects.air.alive(0.4), grounds = new Set(Array.from({ length: during }, (_, i) => Math.round(effects.air.read(i, 3)[0]! * 1000)));
    expect(during).toBeGreaterThan(60);
    expect([...grounds].sort((a, b) => a - b)).toEqual([0, Math.round(top * 1000)]);
    const before = contents(effects.air);
    for (let i = 0; i < 5; i++) climbing(0.4);
    expect(contents(effects.air)).toEqual(before);
  });

  test('breath only on the ice, and never while the player aims', () => {
    const course = defaultCourse(), { bear } = createGame(course), breaths = (change: object) => {
      const effects = new Effects(course, 'high');
      let seen = 0;
      for (let t = 0; t < 10; t += 0.1) { effects.update(t, poses(t), bear.position, 0, bear.position, { ...bear, ...change }); seen = Math.max(seen, effects.air.alive(t + 0.35)); }
      return seen;
    };
    expect(breaths({})).toBeGreaterThan(0);
    expect(breaths({ charge: 0.4 })).toBe(0);
    expect(breaths({ mode: 'swim' })).toBe(0);
  });
});

test.each(LEVELS)('%s: water effects share game time and the ocean origin without moving snow or prints', (level) => {
  const course = defaultCourse(), effects = new Effects(course, level), { bear } = createGame(course);
  const at = { x: 7, y: 0, z: -13 };
  effects.update(2.5, poses(2.5), at, 0, at, bear);
  const materials: ShaderMaterial[] = [];
  effects.group.traverse(o => { if (o instanceof Mesh && o.material instanceof ShaderMaterial) materials.push(o.material); });
  const foam = materials.find(m => m.vertexShader.includes('at.y += waterSurface'));
  const air = materials.find(m => m.vertexShader.includes('ground = waterSurface'));
  expect(foam).toBeDefined();
  expect(air).toBeDefined();
  for (const material of [foam!, air!]) {
    expect(material.uniforms.uTime!.value).toBe(2.5);
    expect(material.uniforms.uWaterOrigin!.value.toArray()).toEqual([7, -13]);
  }
  expect(air!.vertexShader).toContain('ground == 0.0');
  expect(materials.filter(m => m.vertexShader.includes('waterSurface('))).toHaveLength(2);
  effects.dispose();
});

test('reserved foam ring cannot overwrite splash slots, and reset clears both partitions', () => {
  const pool = new Pool(5, ['from', 'go'], 2);
  expect([pool.add(0, 3), pool.add(0, 3), pool.add(0, 3), pool.add(0, 3)]).toEqual([0, 1, 2, 0]);
  expect([pool.addReserved(1, 3), pool.addReserved(1, 3), pool.addReserved(2, 3)]).toEqual([3, 4, 3]);
  expect(pool.read(0, 0)[3]).toBe(0);
  expect(pool.add(2, 3)).toBe(1);
  expect(pool.read(4, 0)[3]).toBe(1);
  pool.clear();
  expect(pool.alive(2)).toBe(0);
  expect(pool.add(2, 3)).toBe(0);
  expect(pool.addReserved(2, 3)).toBe(3);
});

test.each(LEVELS)('%s foam of a stroke lies where that forepaw reaches the water', level => {
  for (const [paw, side] of [['FL', 1], ['FR', -1]] as const) {
    const effects = new Effects(defaultCourse(), level);
    effects.handle({ type: 'stroke', position: { x: 1000, y: 0, z: 1000 }, yaw: 0, paw }, 1);
    const [x, , z, birth] = effects.foam.read(0, 0);
    expect(birth).toBeGreaterThan(1);
    expect(x).toBeCloseTo(1000 + side * 0.16, 2);
    // It drifts clear of the bear, which swims on through that place.
    const [out, aspect] = effects.foam.read(0, 1);
    expect(out! * side).toBeGreaterThan(0.6);
    expect(aspect).toBe(0);
    expect(Math.abs(z - 1000.5)).toBeLessThan(0.08);
  }
});

test.each(LEVELS)('%s persistent wake stays in world space, expires and is restart deterministic', level => {
  const effects = new Effects(defaultCourse(), level);
  const event: Moment = { type: 'stroke', position: { x: 1000, y: 0, z: 1000 }, yaw: 0, wake: { x: 1, z: 0, strength: 1 } };
  const slot = EFFECTS[level].foam;
  effects.handle(event, 1);
  const first = contents(effects.foam);
  const [x, y, z, birth] = effects.foam.read(slot, 0);
  expect(x).toBeLessThan(1000);
  expect(y).toBeCloseTo(0.02);
  expect(Math.abs(z - 1000)).toBeGreaterThan(0.19);
  expect(birth).toBe(1);
  expect(effects.foam.read(slot, 1)[1]).toBe(2);
  expect(effects.foam.read(slot, 1)[3]).toBe(3);
  const { bear } = createGame(defaultCourse());
  const elsewhere = { x: 1005, y: 0, z: 1004 };
  for (const time of [2, 2, 3]) effects.update(time, poses(time), elsewhere, 1, elsewhere, { ...bear, mode: 'swim' });
  expect(contents(effects.foam)).toEqual(first);
  expect(effects.foam.alive(3)).toBeGreaterThan(0);
  expect(effects.foam.alive(4)).toBe(0);
  effects.reset();
  expect(effects.foam.alive(2)).toBe(0);
  effects.handle(event, 1);
  expect(contents(effects.foam)).toEqual(first);
  effects.dispose();
});

test('stationary contact and legacy stroke events produce no persistent wake', () => {
  const effects = new Effects(defaultCourse(), 'high'), position = { x: 1000, y: 0, z: 1000 };
  effects.handle({ type: 'stroke', position, yaw: 0 }, 1);
  effects.handle({ type: 'stroke', position, yaw: 0, wake: { x: 0, z: 1, strength: 0 } }, 2);
  expect(effects.foam.read(EFFECTS.high.foam, 1)[3]).toBe(0);
  effects.dispose();
});

test('wake origin inside authoritative ice is rejected', () => {
  const effects = new Effects(makeCourse([makeFloe(0, 0, 0)]), 'high');
  effects.handle({ type: 'stroke', position: origin, yaw: 0, wake: { x: 0, z: 1, strength: 1 } }, 1);
  expect(effects.foam.read(EFFECTS.high.foam, 1)[3]).toBe(0);
  effects.dispose();
});
