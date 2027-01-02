import { BufferAttribute, BufferGeometry, type Mesh, type Object3D } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import type { Level } from '../rendering/lod';

/** Share of the triangles that each simpler level keeps. Below a tenth the ice loses its shape. */
const RATIOS = [0.5, 0.25, 0.1];
/** Smaller parts are not worth a level. */
const SMALLEST = 300;
/** How much bent shading and shifted texture count compared with moved surface. */
const NORMAL = 0.5, TEXTURE = 0.5;
/** Broken ice has a hard edge at more than this share of its corners. The simplifier must work across such edges, or it tears the surface instead. Each face has its own place in the texture there, so a shifted texture counts heavily, or the picture of one face smears over the next. More triangles stay. Those weights also make the simplifier call its result further off than it is, 2.6 times or more: `overstated` takes that out again, or the game would draw far ice with a triangle for every pixel. */
const HARD = { share: 0.2, cosine: Math.cos(Math.PI / 6), normal: 4, texture: 20, ratios: [0.45, 0.3, 0.15], overstated: 2.5 };

/** Whether the shading turns sharply, by more than 30 degrees, at many corners. */
function hardEdged(positions: Float32Array, attributes: Float32Array, count: number): boolean {
  const first = new Map<string, number>(), hard = new Set<string>();
  for (let i = 0; i < count; i++) {
    const key = `${positions[i * 3]},${positions[i * 3 + 1]},${positions[i * 3 + 2]}`, at = first.get(key);
    if (at === undefined) first.set(key, i);
    else if (attributes[i * 5]! * attributes[at * 5]! + attributes[i * 5 + 1]! * attributes[at * 5 + 1]! + attributes[i * 5 + 2]! * attributes[at * 5 + 2]! < HARD.cosine) hard.add(key);
  }
  return hard.size > first.size * HARD.share;
}

/** Simpler levels of one surface, finest first, starting with the surface itself. They share its vertices and differ only in the triangles they use. */
export function simplify(source: BufferGeometry): Level[] {
  const { position, normal, uv } = source.attributes, index = source.index!, { count } = position!;
  const positions = new Float32Array(count * 3), attributes = new Float32Array(count * 5);
  for (let i = 0; i < count; i++) {
    positions.set([position!.getX(i), position!.getY(i), position!.getZ(i)], i * 3);
    attributes.set([normal!.getX(i), normal!.getY(i), normal!.getZ(i), uv!.getX(i), uv!.getY(i)], i * 5);
  }
  const full = Uint32Array.from(index.array), scale = MeshoptSimplifier.getScale(positions, 3), levels: Level[] = [{ geometry: source, error: 0 }];
  const hard = hardEdged(positions, attributes, count), turn = hard ? HARD.normal : NORMAL, shift = hard ? HARD.texture : TEXTURE;
  for (const ratio of hard ? HARD.ratios : RATIOS) {
    const [triangles, error] = MeshoptSimplifier.simplifyWithAttributes(full, positions, 3, attributes, 5, [turn, turn, turn, shift, shift], null,
      Math.floor((full.length * ratio) / 3) * 3, 1, hard ? ['Permissive'] : []);
    // The surface can refuse to get simpler, for example where it consists of loose cards.
    if (triangles.length > levels.at(-1)!.geometry.index!.count * 0.9) break;
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(new BufferAttribute(count > 65535 ? triangles : Uint16Array.from(triangles), 1));
    geometry.boundingBox = source.boundingBox;
    geometry.boundingSphere = source.boundingSphere;
    levels.push({ geometry, error: (error * scale) / (hard ? HARD.overstated : 1) });
  }
  return levels;
}

/** Gives every detailed surface of a model its levels. Copies of the model share them. */
export async function addLevels(model: Object3D): Promise<void> {
  await MeshoptSimplifier.ready;
  model.traverse((o) => {
    const { geometry } = o as Partial<Mesh>;
    if (!geometry?.index || !geometry.attributes.normal || !geometry.attributes.uv || geometry.userData.levels || geometry.index.count / 3 < SMALLEST) return;
    geometry.computeBoundingSphere();
    geometry.userData.levels = simplify(geometry);
  });
}
