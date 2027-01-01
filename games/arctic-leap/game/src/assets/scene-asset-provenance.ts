import type { BufferGeometry, Mesh, Object3D } from 'three';
import type { Level } from '../rendering/lod';
import type { ModelId } from './ids';
import type { DecodedBearSource } from './bear-provenance';

interface AssetInstance { id: ModelId; source: DecodedBearSource; meshes: { mesh: Mesh; levels: readonly BufferGeometry[] }[] }
const admitted = new WeakMap<Object3D, AssetInstance>();

/** Register actual clones only after the loader decodes the packaged source
 * and validates the derivative. No metadata on placeholder objects. */
export function registerSceneAsset(root: Object3D, id: ModelId, source: DecodedBearSource) {
  if (admitted.has(root) || ![source.glbSha256, source.levelsSha256].every(v => /^[0-9a-f]{64}$/.test(v)))
    throw Error('Invalid scene asset registration');
  const meshes: AssetInstance['meshes'] = [];
  root.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const table = mesh.geometry.userData.levels as Level[] | undefined;
    if (table && table[0]?.geometry !== mesh.geometry) throw Error('Invalid scene asset LOD table');
    meshes.push({ mesh, levels: table ? table.map(level => level.geometry) : [mesh.geometry] });
  });
  if (!meshes.length) throw Error('Decoded scene asset has no mesh: ' + id);
  admitted.set(root, { id, source: { ...source }, meshes });
}

function under(object: Object3D, ancestor: Object3D) {
  for (let at: Object3D | null = object; at; at = at.parent) if (at === ancestor) return true;
  return false;
}

/** A registered shape, or one that the coat of the engine has made of it: that adds its own lie of the hair, and keeps the very corners and triangles that were loaded. */
const madeOf = (geometry: BufferGeometry, level: BufferGeometry) => geometry === level ||
  (!!level.index && geometry.index === level.index && geometry.getAttribute('position') === level.getAttribute('position'));

/** Inspect the actual scene roots, including hidden/caught/isolated assets.
 * Generated effects or flag children are not Factory meshes and do not claim
 * Factory provenance. No per-frame geometry hashing or GPU visibility claim. */
export function observeSceneAssets(scene: Object3D, expected: readonly { root: Object3D; id: ModelId }[]) {
  const seen = new Set<Object3D>();
  return expected.map(({ root, id }, index) => {
    const registration = admitted.get(root);
    if (seen.has(root) || !registration || registration.id !== id || !under(root, scene))
      throw Error('Missing, detached or substituted decoded scene asset: ' + id);
    seen.add(root);
    for (const { mesh, levels } of registration.meshes) {
      if (!under(mesh, root) || !levels.some(level => madeOf(mesh.geometry, level)) || !(mesh.geometry.getAttribute('position')?.count))
        throw Error('Missing or substituted scene asset geometry: ' + id);
    }
    return { index, id, ...registration.source, meshes: registration.meshes.length };
  });
}
