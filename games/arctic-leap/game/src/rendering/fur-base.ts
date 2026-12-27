import { BufferAttribute, BufferGeometry, type Mesh, type Object3D } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** Triangles of one layer of hair, finest first, and the least hair, in metres off the skin, that is worth a layer. */
const TRIANGLES = [4000, 3000], STANDING = 0.0015;

/** The part of a skin that carries hair, simplified to each number of triangles. The results share the vertices of the skin. */
export function furBases(skin: BufferGeometry, wanted: readonly number[] = TRIANGLES): BufferGeometry[] {
  const { position, normal, uv1, uv2 } = skin.attributes, index = skin.index!, { count } = position!;
  const positions = new Float32Array(count * 3), attributes = new Float32Array(count * 6), furry = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const n = [normal!.getX(i), normal!.getY(i), normal!.getZ(i)] as const, hair = [uv1!.getX(i), uv1!.getY(i), uv2!.getX(i)] as const;
    positions.set([position!.getX(i), position!.getY(i), position!.getZ(i)], i * 3);
    attributes.set([...n, ...hair.map((x) => x * 10)], i * 6);
    furry[i] = hair[0] * n[0] + hair[1] * n[1] + hair[2] * n[2] > STANDING ? 1 : 0;
  }
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (furry[a] || furry[b] || furry[c]) kept.push(a, b, c);
  }
  return wanted.map((most) => {
    const [triangles] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(kept), positions, 3, attributes, 6, [0.4, 0.4, 0.4, 0.4, 0.4, 0.4], null, most * 3, 1);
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
