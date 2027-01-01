/** What stands around the water of a course, seen in the water: the coarse mirror of the engine, with what the things of this game look like from far. */
import type { Color, Material, Mesh, Object3D } from 'three';
import { CoarseMirror, CoarsePicture, type Coarse } from '../../../../arctic-engine/water/coarse-mirror.ts';
import { DENSITY, horizon } from '../../../../arctic-engine/picture/film.ts';
import { DAY, NOW, type Light, type Rgb } from '../../../../arctic-engine/sky/light.ts';

/** Turns it off, to measure what it costs. Everything else about the water stays the same. */
export const MIRROR = { on: true };
/** One picture for all courses, as only one is seen at a time. */
export const reflections = new CoarsePicture((ahead) => horizon(ahead.dot(NOW.sun)), DENSITY);

const ROCK: Rgb = [0.2, 0.185, 0.17], BERG: Rgb = [0.5, 0.68, 0.77], EARTH: Rgb = [0.13, 0.1, 0.075];
const under = { attribute: 'bare', from: 0.45, to: 0.8, colour: EARTH } as const;
function kind(o: Mesh, top: number, triangles: number, radius: number): Coarse | null {
  const m = o.material as Material & { color?: Color }, ice = m.userData.ice as { light: Color; deep: Color; snow: number } | undefined, mountain = m.name === 'mountain', often = m.name === 'iceberg', clear = !!ice || often || m.name === 'ice-floe-a';
  if (m.name === 'Far land') return null; // The water looks that up by itself.
  if (triangles < 30 || top < 0.7 || m.type === 'NodeMaterial') return null;
  const all = { size: mountain ? 13 : often ? 0.9 * Math.max(1, radius / 14) : radius > 150 ? 2 : ice ? 0.6 : 0.42, clear, often, under, dry: mountain, far: mountain };
  if (o.geometry.attributes.color) return { ...all, colour: m.color ? [m.color.r, m.color.g, m.color.b] : [0.5, 0.5, 0.5] };
  if (mountain) return { ...all, colour: ROCK, snow: [0.62, 0.85, 1] };
  if (often || m.name === 'ice-floe-a') return { ...all, colour: BERG, snow: [0.45, 0.8, 1] };
  if (ice) return { ...all, colour: [ice.light.r * 0.55 + ice.deep.r * 0.45, ice.light.g * 0.55 + ice.deep.g * 0.45, ice.light.b * 0.55 + ice.deep.b * 0.45], snow: [0.45, 0.78, ice.snow] };
  return { ...all, colour: m.color ? [m.color.r, m.color.g, m.color.b] : [0.5, 0.5, 0.5] };
}

/** The things of a course in the water. See `CoarseMirror` for what `userData` does. */
export class Mirror extends CoarseMirror {
  constructor(things: readonly Object3D[], line: (ax: number, az: number, bx: number, bz: number) => void, { sun, mirrorSun, mirrorSky }: Light = DAY) { super(reflections, things, { light: { to: sun, sun: mirrorSun, sky: mirrorSky }, kind, line }); }
}
