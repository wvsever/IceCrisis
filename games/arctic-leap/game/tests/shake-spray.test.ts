import { Group, Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import { Shake } from '../../../../arctic-engine/creatures/shake.ts';
import { Effects, EFFECTS } from '../src/rendering/effects';
import { BEAR } from '../src/simulation/constants';
import { floePose, floeTop } from '../src/simulation/course';
import { createGame } from '../src/simulation/simulation';
import { effectsOf } from './drawn';
import { makeCourse, makeFloe } from './helpers';

const course = makeCourse([makeFloe(0, 0, 0)]);
const { bear: original } = createGame(course);
const bear = { ...original, mode: 'ice' as const, charge: -1, velocity: { x: 0, y: 0, z: 0 } };
const at = { x: 0, y: floeTop(course.floes[0]!), z: 0 };
const wet = (effects: Effects, time = 5) => {
  effects.handle({ type: 'climb', position: at, yaw: 0, floe: 0 }, time);
  effects.handle({ type: 'climbed', position: at, yaw: 0, floe: 0 }, time);
};
const update = (effects: Effects, time: number, phase: number, body = bear) =>
  effects.update(time, course.floes.map(f => floePose(f, time)), at, 0, at, body, phase);
const spray = (effects: Effects) => Array.from({ length: effects.air.capacity }, (_, i) =>
  [0, 1, 2, 3].map(row => effects.air.read(i, row)))
  .filter(rows => Math.abs(rows[3]![1] - 0.45) < 0.00001);
const release = (effects: Effects) => {
  effects.group.traverse(o => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      for (const material of Array.isArray(o.material) ? o.material : [o.material]) material.dispose();
    }
  });
  effects.dispose();
};

describe('GPU-07 wet coat shake spray', () => {
  test.each(['low', 'medium', 'high'] as const)('%s: alternating pulses, bounded count, pause and restart', quality => {
    const effects = effectsOf(course, quality);
    const count = quality === 'low' ? 2 : quality === 'medium' ? 4 : 6;
    const play = () => {
      wet(effects);
      update(effects, 5, 0);
      update(effects, 5.2, 0.15);
      expect(spray(effects)).toHaveLength(count);
      update(effects, 5.7, 0.6);
      const first = spray(effects);
      expect(first).toHaveLength(5 * count);
      expect(first.slice(0, count).every(rows => rows[1]![0] < 0)).toBe(true);
      expect(first.slice(count, 2 * count).every(rows => rows[1]![0] > 0)).toBe(true);
      expect(first.every(rows => rows.flat().every(Number.isFinite))).toBe(true);
      for (let i = 0; i < 10; i++) update(effects, 5.7, 0.6);
      expect(spray(effects)).toEqual(first);
      update(effects, 5.8, 0);
      update(effects, 5.9, 0.6);
      expect(spray(effects)).toEqual(first);
      expect(effects.air.capacity).toBe(EFFECTS[quality].air);
      return first;
    };
    try {
      const first = play();
      effects.reset();
      expect(spray(effects)).toEqual([]);
      expect(play()).toEqual(first);
    } finally { release(effects); }
  });

  test('dry, aiming and expired coat do not emit shake spray', () => {
    const effects = effectsOf(course, 'high');
    try {
      update(effects, 1, 0.6);
      expect(spray(effects)).toEqual([]);
      wet(effects);
      update(effects, 5.2, 0.6, { ...bear, charge: 0.5 });
      expect(spray(effects)).toEqual([]);
      update(effects, 10.1, 0.6);
      expect(spray(effects)).toEqual([]);
    } finally { release(effects); }
  });

  test('actual animation phase becomes available only during uninterrupted shaking', () => {
    const shake = new Shake(new Group(), BEAR);
    shake.apply(bear, 0, 0.5);
    expect(shake.sprayPhase).toBe(0);
    shake.apply({ ...bear, mode: 'climb' }, 0, 0.1);
    expect(shake.sprayPhase).toBe(0);
    for (let i = 0; i < 6; i++) shake.apply(bear, 0, 0.1);
    expect(shake.sprayPhase).toBeGreaterThan(0);
    shake.apply({ ...bear, charge: 0.5 }, 0, 0.02);
    expect(shake.sprayPhase).toBe(0);
    shake.reset();
    expect(shake.sprayPhase).toBe(0);
  });
});
