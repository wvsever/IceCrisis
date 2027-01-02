/** One plain shape that throws the shadow of many: only its corners, without the triangles that no point of a shadow map can tell apart. */
import { BufferAttribute, BufferGeometry } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Simplifier { ready: Promise<void>; simplify(index: Uint32Array, at: Float32Array, stride: number, target: number, error: number, flags: string[]): [Uint32Array, number] }

/** All of these in one, with nothing but their corners. Corners at the same place become one. */
export function joined(shapes: readonly BufferGeometry[]): BufferGeometry {
  const bare = shapes.map((g) => { const from = g.attributes.position!, all = g.index ? g.index.count : from.count, at = new Float32Array(all * 3); for (let n = 0; n < all; n++) { const k = g.index ? g.index.getX(n) : n; at.set([from.getX(k), from.getY(k), from.getZ(k)], n * 3); } return new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3)); });
  return mergeVertices(mergeGeometries(bare)!, 1e-5);
}
/** The same with as few triangles as it can have while no surface moves further than `error` metres. Choose a small part of a point of the shadow map. */
export async function shadowShape(shapes: readonly BufferGeometry[], error: number): Promise<BufferGeometry> {
  const whole = joined(shapes);
  try {
    const { MeshoptSimplifier } = await import('three/examples/jsm/libs/meshopt_simplifier.module.js') as unknown as { MeshoptSimplifier: Simplifier }; await MeshoptSimplifier.ready;
    const [index] = MeshoptSimplifier.simplify(new Uint32Array(whole.index!.array), whole.attributes.position!.array as Float32Array, 3, 0, error, ['ErrorAbsolute']);
    // Only the corners that are still in use.
    const used = [...new Set(index)], place = new Map(used.map((k, n) => [k, n])), from = whole.attributes.position!, at = new Float32Array(used.length * 3); used.forEach((k, n) => at.set([from.getX(k), from.getY(k), from.getZ(k)], n * 3));
    return new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3)).setIndex(Array.from(index, (k) => place.get(k)!));
  } catch (e) { console.warn('The shapes for shadows stay as they are.', e); return whole; }
}
