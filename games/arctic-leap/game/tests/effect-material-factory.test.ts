import { Mesh, ShaderMaterial, Vector2 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { Effects } from '../src/rendering/effects';
import { createNodeEffectMaterials } from '../src/rendering/effects/node-factory';
import { legacyEffectMaterials, type EffectMaterialFactory } from '../src/rendering/effects/material-factory';
import { floePose } from '../src/simulation/course';
import { createGame } from '../src/simulation/simulation';
import { defaultCourse } from './helpers';

const meshes = (effects: Effects) => effects.group.children.filter((child): child is Mesh => child instanceof Mesh);
const release = (effects: Effects) => {
  for (const mesh of meshes(effects)) {
    mesh.geometry.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
  }
  effects.dispose();
};
const buffer = (effects: Effects) => meshes(effects).map(mesh =>
  Object.values(mesh.geometry.attributes).map(attribute => [...attribute.array]));

describe('GPU-07 shared effects material selection', () => {
  test.each(['low', 'medium', 'high'] as const)('same %s geometry and event buffers on both material paths', quality => {
    const course = defaultCourse();
    const legacy = new Effects(course, quality);
    const node = new Effects(course, quality, undefined, undefined, createNodeEffectMaterials());
    try {
      expect(meshes(legacy).every(mesh => mesh.material instanceof ShaderMaterial)).toBe(true);
      expect(meshes(node).every(mesh => mesh.material instanceof MeshBasicNodeMaterial)).toBe(true);
      expect(meshes(node).length).toBe(quality === 'low' ? 3 : 4);
      const play = (effects: Effects) => {
        effects.handle({ type: 'splash', position: { x: 0, y: 0, z: 0 }, speed: 7 }, 1);
        effects.handle({ type: 'fish-out', position: { x: 1, y: 0, z: 2 }, fish: 0 }, 1.1);
        effects.handle({ type: 'land', position: { x: 0, y: 0.26, z: 0 }, yaw: 0, floe: 0, speed: 6, inset: 1 }, 2);
        return buffer(effects);
      };
      const first = play(legacy);
      expect(play(node)).toEqual(first);
      node.reset();
      expect(node.air.alive(2)).toBe(0);
      expect(node.foam.alive(2)).toBe(0);
      expect(node.prints.alive(2)).toBe(0);
      expect(meshes(node).filter(mesh => mesh.visible).length).toBe(quality === 'low' ? 0 : 1);
      expect(play(node)).toEqual(first);
    } finally {
      release(legacy);
      release(node);
    }
  });

  test('draw callback synchronizes the current gameplay time, origin and actual viewport, including restart', () => {
    const course = defaultCourse(), { bear } = createGame(course);
    const seen: { kind: string; time: number; pixels: number; origin: number[] }[] = [];
    const factory: EffectMaterialFactory = (kind, uniforms, floes, light) => ({
      ...legacyEffectMaterials(kind, uniforms, floes, light),
      sync: () => { seen.push({ kind, time: uniforms.uTime.value, pixels: uniforms.uPixels.value, origin: uniforms.uWaterOrigin.value.toArray() }); },
    });
    const effects = new Effects(course, 'medium', undefined, undefined, factory);
    const at = { x: 5, y: 0, z: -7 };
    const draw = () => {
      for (const mesh of meshes(effects).filter(mesh => mesh.visible)) {
        Reflect.apply(mesh.onBeforeRender, mesh, [{ getDrawingBufferSize: (out: Vector2) => out.set(1280, 900) }]);
      }
    };
    try {
      effects.handle({ type: 'splash', position: at, speed: 7 }, 2);
      for (const time of [2.2, 2.2]) {
        effects.update(time, course.floes.map(f => floePose(f, time)), at, 0, at, bear);
        draw();
      }
      expect(seen.some(s => s.kind === 'air')).toBe(true);
      expect(seen.every(s => s.time === 2.2 && s.pixels === 900 && s.origin[0] === 5 && s.origin[1] === -7)).toBe(true);
      effects.reset();
      seen.length = 0;
      draw();
      expect(seen).toEqual([{ kind: 'snowfall', time: 0, pixels: 900, origin: [0, 0] }]);
    } finally {
      release(effects);
    }
  });
});
