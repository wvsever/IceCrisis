/** The same shape with fewer triangles, for what stands so far away that nobody can tell. */
import { BufferGeometry } from 'three';

interface Simplifier { ready: Promise<void>; simplifyWithAttributes(index: Uint32Array, at: Float32Array, atStride: number, more: Float32Array, moreStride: number, weights: number[], lock: null, target: number, error: number): [Uint32Array, number] }

/** `error`: how far the surface may move, as a part of the size of the thing. The corners stay in the same memory, so only the list of triangles is new. */
export async function lighter(g: BufferGeometry, error: number): Promise<BufferGeometry> {
  const { position, normal, uv } = g.attributes; if (!g.index || !(position?.array instanceof Float32Array) || !normal || !uv) return g;
  try {
    // @ts-expect-error This part of three.js comes without types.
    const { MeshoptSimplifier } = await import('three/examples/jsm/libs/meshopt_simplifier.module.js') as { MeshoptSimplifier: Simplifier }; await MeshoptSimplifier.ready;
    const n = position.count, more = new Float32Array(n * 5); for (let i = 0; i < n; i++) more.set([normal.getX(i), normal.getY(i), normal.getZ(i), uv.getX(i), uv.getY(i)], i * 5);
    const [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.index.array), position.array, 3, more, 5, [0.5, 0.5, 0.5, 0.5, 0.5], null, 0, error), far = new BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) far.setAttribute(name, a);
    far.setIndex([...index]); return far;
  } catch (e) { console.warn('The far shapes stay as they are.', e); return g; }
}
