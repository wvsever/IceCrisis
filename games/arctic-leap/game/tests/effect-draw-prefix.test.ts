import { InstancedBufferGeometry, Mesh } from 'three';
import { describe, expect, test } from 'vitest';
import { Pool } from '../src/rendering/effects/pool';
import { EFFECTS } from '../src/rendering/effects';
import { floePose, floeTop } from '../src/simulation/course';
import { createGame } from '../src/simulation/simulation';
import { effectsOf } from './drawn';
import { makeCourse, makeFloe } from './helpers';

describe('GPU-07 conservative live particle draw prefix', () => {
  test('excludes future and expired slots without compacting the reserved partition', () => {
    const pool = new Pool(8, ['from', 'go'], 2);
    try {
      expect(pool.drawCount(0)).toBe(0);
      pool.add(1, 2);
      pool.add(2, 0.5);
      pool.addReserved(4, 1);
      expect(pool.drawCount(1)).toBe(1);
      expect(pool.drawCount(2.2)).toBe(2);
      expect(pool.drawCount(2.5)).toBe(1);
      expect(pool.drawCount(3)).toBe(0);
      expect(pool.drawCount(4)).toBe(7);
      expect(pool.drawCount(5)).toBe(0);
      expect(pool.read(6, 0)[3]).toBe(4);
      pool.clear();
      expect(pool.drawCount(4)).toBe(0);
    } finally { pool.geometry.dispose(); }
  });

  test('wraparound and overwrites do not remove a live high slot', () => {
    const pool = new Pool(4, ['from', 'go']);
    try {
      for (let i = 0; i < 4; i++) pool.add(0, 10);
      pool.add(2, 1);
      expect(pool.drawCount(3.1)).toBe(4);
      for (let i = 0; i < 3; i++) pool.add(4, 1);
      expect(pool.drawCount(3.1)).toBe(0);
      expect(pool.drawCount(4.1)).toBe(4);
      expect(pool.drawCount(5)).toBe(0);
    } finally { pool.geometry.dispose(); }
  });

  test('matches shader float32 birth and expiry arithmetic', () => {
    const pool = new Pool(2, ['from', 'go']);
    try {
      pool.add(10000, 0.125);
      expect(pool.drawCount(9999.9999)).toBe(1);
      expect(pool.drawCount(10000.1249)).toBe(0);
    } finally { pool.geometry.dispose(); }
  });

  test.each(['low', 'medium', 'high'] as const)('%s submits only live prefix, preserves snowfall and reset', quality => {
    const course = makeCourse([makeFloe(0, 0, 0)]);
    const { bear } = createGame(course);
    const effects = effectsOf(course, quality);
    const at = { x: 0, y: floeTop(course.floes[0]!), z: 0 };
    const meshes = effects.group.children.filter((o): o is Mesh => o instanceof Mesh);
    const update = (t: number) => effects.update(t, course.floes.map(f => floePose(f, t)), at, 0, at, { ...bear, charge: 0.5 });
    try {
      effects.handle({ type: 'fish-out', position: { x: 2, y: 0, z: 2 }, fish: 0 }, 1);
      update(0.9);
      expect(meshes[2]!.visible).toBe(false);
      update(1.1);
      expect(meshes[2]!.visible).toBe(true);
      expect(effects.air.geometry.instanceCount).toBe(EFFECTS[quality].fish);
      expect(effects.air.geometry.instanceCount).toBeLessThan(EFFECTS[quality].air);
      if (quality !== 'low') expect((meshes[3]!.geometry as InstancedBufferGeometry).instanceCount).toBe(EFFECTS[quality].flakes);
      update(4);
      expect(meshes[2]!.visible).toBe(false);
      expect(effects.air.geometry.instanceCount).toBe(0);
      effects.reset();
      update(0);
      expect(meshes.slice(0, 3).every(m => !m.visible)).toBe(true);
    } finally {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
      }
      effects.dispose();
    }
  });
});
