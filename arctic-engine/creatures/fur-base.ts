/// <reference path="./meshopt.d.ts" />
import { BufferAttribute, BufferGeometry, type Mesh, type Object3D } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** Triangles of one layer of hair, finest first, and the least hair, in metres off the skin, that is worth a layer. */
const TRIANGLES = [4000, 3000], STANDING = 0.0015;
/** A coat that stands this high hides a coarse skin. Shorter hair, on face and paws, needs a finer one. */
const LONG = 0.016;
const GROOM_WEIGHTS = [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.45, 0.35];

/** Simplification-only attributes: preserve authored direction, standing-height transitions and clumping.
 * No new vertex attributes are exported or uploaded to the GPU. Bare skin has no clumping signal.
 */
export function groomAttributes(n: readonly number[], hair: readonly number[], clumping: number): number[] {
  const standing = Math.max(0, hair[0]! * n[0]! + hair[1]! * n[1]! + hair[2]! * n[2]!);
  const care = 1 + 2 * Math.min(1, Math.max(0, 1 - standing / LONG));
  const covered = Math.min(1, standing / STANDING);
  return [...n.map((x) => x * care), ...hair.map((x) => x * 10), Math.min(1, standing / LONG), Math.max(0, Math.min(1, clumping)) * covered];
}

/** How much the joints weigh beside the shape, and in how many mixtures they are told. */
const JOINTS = 1, MIXTURES = 4;
/** What moves each corner, as a few numbers: corners that go with other joints differ in them. Without it a triangle may span an elbow, and when that bends the skin comes through the coat. */
export function jointMixtures(skin: BufferGeometry): Float32Array {
  const { skinIndex, skinWeight, position } = skin.attributes, out = new Float32Array(position!.count * MIXTURES); if (!skinIndex || !skinWeight) return out;
  // A fixed number from -1 to 1 for each joint in each mixture.
  const share = (joint: number, mixture: number) => { const x = Math.sin((joint + 1) * 12.9898 + (mixture + 1) * 78.233) * 43758.5453; return 2 * (x - Math.floor(x)) - 1; };
  for (let i = 0; i < position!.count; i++) for (let m = 0; m < MIXTURES; m++) for (let k = 0; k < 4; k++) out[i * MIXTURES + m]! += skinWeight.getComponent(i, k) * share(skinIndex.getComponent(i, k), m);
  return out;
}

/** The part of a skin that carries hair, simplified to each number of triangles. The results share the vertices of the skin. With `bends` it keeps its corners where the joints bend it. */
export function furBases(skin: BufferGeometry, wanted: readonly number[] = TRIANGLES, bends = false): BufferGeometry[] {
  const { position, normal, uv1, uv2 } = skin.attributes, index = skin.index!, { count } = position!;
  const joints = bends ? jointMixtures(skin) : null, each = GROOM_WEIGHTS.length + (joints ? MIXTURES : 0), weights = joints ? [...GROOM_WEIGHTS, ...Array<number>(MIXTURES).fill(JOINTS)] : GROOM_WEIGHTS;
  const positions = new Float32Array(count * 3), attributes = new Float32Array(count * each), furry = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const n = [normal!.getX(i), normal!.getY(i), normal!.getZ(i)] as const, hair = [uv1!.getX(i), uv1!.getY(i), uv2!.getX(i)] as const;
    positions.set([position!.getX(i), position!.getY(i), position!.getZ(i)], i * 3);
    const standing = hair[0] * n[0] + hair[1] * n[1] + hair[2] * n[2];
    attributes.set(groomAttributes(n, hair, uv2!.getY(i)), i * each);
    if (joints) attributes.set(joints.subarray(i * MIXTURES, (i + 1) * MIXTURES), i * each + GROOM_WEIGHTS.length);
    furry[i] = standing > STANDING ? 1 : 0;
  }
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (furry[a] || furry[b] || furry[c]) kept.push(a, b, c);
  }
  return wanted.map((most) => {
    const [triangles] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(kept), positions, 3, attributes, each, weights, null, most * 3, 1);
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(skin.attributes)) geometry.setAttribute(name, attribute);
    return geometry.setIndex(new BufferAttribute(count > 65535 ? triangles : Uint16Array.from(triangles), 1));
  });
}

/** Prepares every skin that carries hair for its layers. Copies of the model share the result. */
export async function addFurBase(model: Object3D): Promise<void> {
  await MeshoptSimplifier.ready;
  model.traverse((o) => {
    const { geometry } = o as Partial<Mesh>;
    if (geometry?.index && geometry.attributes.uv1 && geometry.attributes.uv2) geometry.userData.fur ??= furBases(geometry);
  });
}
