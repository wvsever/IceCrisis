import type { Color, Material, Mesh } from 'three';
import { Cues } from '../src/rendering/cues';
import { Effects } from '../src/rendering/effects';
import { createNodeEffectMaterials } from '../src/rendering/effects/node-factory';
import { DAYLIGHT, type LightProfile } from '../src/rendering/light';
import * as nodeScene from '../src/rendering/node-scene';
import type { QualityName } from '../src/rendering/quality';
import type { Course } from '../src/simulation/course';

/** Effects with the materials of the game, but nothing moved by the graphics card. */
export const effectsOf = (course: Course, quality: QualityName, light: LightProfile = DAYLIGHT) => new Effects(course, quality, undefined, light, createNodeEffectMaterials());

/** What a mark is told just before it is drawn. */
interface Told { shape: number; color: Color; opacity: number }
const nodes: typeof nodeScene = { ...nodeScene, createNodeMark(hidden, share) {
  const mark = nodeScene.createNodeMark(hidden, share);
  return { ...mark, update(shape, color, opacity, ...rest) {
    Object.assign(mark.material.userData, { shape, color: color.clone(), opacity });
    mark.update(shape, color, opacity, ...rest);
  } };
} };
export const cuesOf = (course: Course, strength = 1) => new Cues(course, strength, nodes);

export function told(mark: { children: unknown[] }): Told {
  const mesh = mark.children[0] as Mesh;
  Reflect.apply(mesh.onBeforeRender, mesh, []);
  return (mesh.material as Material).userData as Told;
}
