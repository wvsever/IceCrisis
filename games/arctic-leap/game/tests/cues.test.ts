import { type Color, Group, InstancedMesh, Mesh, ShaderMaterial } from 'three';
import { expect, test } from 'vitest';
import { Cues } from '../src/rendering/cues';
import * as nodeScene from '../src/rendering/node-scene';
import { floePose } from '../src/simulation/course';
import { createGame, predictJump } from '../src/simulation/simulation';
import { makeCourse, makeFloe, standAt } from './helpers';

const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)]), poses = course.floes.map((f) => floePose(f, 0));
const state = createGame(course);
standAt(course, state, 0, { x: 0, z: 2 });
const jump = (charge: number) => predictJump(course, 0, course.floes[0]!, state.bear.position, charge, 0, Math.PI / 4);
/** The landing mark is the only one placed at the end of the jump. */
const marked = (cues: Cues, at: { x: number; z: number }) => cues.group.children.filter((o) => o instanceof Group && o.visible && Math.hypot(o.position.x - at.x, o.position.z - at.z) < 1e-6);
const shape = (mark: { children: unknown[] }) => ((mark.children[0] as Mesh).material as ShaderMaterial).uniforms.uShape!.value as number;

test('every verdict has its own shape', () => {
  const cues = new Cues(course), seen = [0.65, 0.42, 1].map((charge) => {
    const j = jump(charge);
    cues.update(j, state.bear.position, false, poses, 0.016);
    return [j.verdict, shape(marked(cues, j.end)[0]!)] as const;
  });
  expect(new Set(seen.map(([v]) => v)).size).toBe(3);
  expect(new Set(seen.map(([, s]) => s)).size).toBe(3);
});

test('the landing stays marked in flight and goes shortly after touchdown', () => {
  const cues = new Cues(course), j = jump(0.65);
  cues.update(j, state.bear.position, false, poses, 0.016);
  cues.release(j);
  for (let i = 0; i < 90; i++) { cues.update(null, { x: 0, y: 1, z: 4 }, true, poses, 0.016); expect(marked(cues, j.end)).toHaveLength(1); }
  for (let i = 0; i < 30; i++) cues.update(null, j.end, false, poses, 0.016);
  expect(marked(cues, j.end)).toHaveLength(0);
  cues.release(j);
  cues.reset();
  cues.update(null, j.end, false, poses, 0.016);
  expect(marked(cues, j.end)).toHaveLength(0);
});

test('nothing is painted over the bear itself', () => {
  const cues = new Cues(course), dots = cues.group.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh);
  cues.update(jump(0.02), state.bear.position, false, poses, 0.016);
  for (const d of dots) for (let i = 0; i < d.count; i++) {
    const m = d.instanceMatrix.array;
    expect(Math.hypot(m[i * 16 + 12]! - state.bear.position.x, m[i * 16 + 14]! - state.bear.position.z)).toBeGreaterThan(0.9);
  }
});

test('the mark of a fall into the water is clear in flight, and gone before the bear is in it', () => {
  const cues = new Cues(course), j = jump(1), opacity = () => ((marked(cues, j.end)[0]!.children[0] as Mesh).material as ShaderMaterial).uniforms.uOpacity!.value as number;
  expect(j.end.y).toBeLessThan(0.1);
  cues.release(j);
  cues.update(null, { x: j.end.x + 0.5, y: j.end.y + 1, z: j.end.z }, true, poses, 0.016);
  const clear = opacity();
  expect(clear).toBeGreaterThan(0.6);
  cues.update(null, { x: j.end.x + 0.5, y: j.end.y + 0.3, z: j.end.z }, true, poses, 0.016);
  expect(opacity()).toBeLessThan(clear / 2);
  cues.update(null, j.end, false, poses, 0.016);
  expect(marked(cues, j.end).length && opacity()).toBe(0);
});

test('at night the marks of a jump are brighter, and by day they keep their colour', () => {
  const j = jump(0.65), color = (cues: Cues) => {
    cues.update(j, state.bear.position, false, poses, 0.016);
    return ((marked(cues, j.end)[0]!.children[0] as Mesh).material as ShaderMaterial).uniforms.uColor!.value as Color;
  };
  const day = color(new Cues(course)), night = color(new Cues(course, 1.25));
  expect(day.getHex()).toBe(0x3ddc84);
  expect(night.g).toBeCloseTo(day.g * 1.25, 6);
});

test('both material paths use the same compact footprint and authoritative endpoint', () => {
  for (const nodes of [undefined, nodeScene]) {
    const cues = new Cues(course, 1, nodes);
    for (const charge of [0.65, 0.42, 1]) {
      const j = jump(charge);
      cues.update(j, state.bear.position, false, poses, 0.016);
      const mark = marked(cues, j.end)[0]!;
      expect(mark.position.y).toBeCloseTo(Math.max(0.02, j.end.y + 0.02), 8);
      expect(mark.scale.x).toBeLessThanOrEqual(0.42);
      expect(mark.scale.x).toBeGreaterThanOrEqual(0.24);
      const instances = cues.group.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh);
      for (const instance of instances) expect(instance.count).toBeLessThanOrEqual(20);
    }
    cues.dispose();
  }
});
