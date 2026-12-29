import { MeshStandardMaterial, type Mesh, type Object3D } from 'three';

/** Preserve the approved GLB's authored base colour, scale normals and ORM maps.
 * These conservative runtime multipliers keep the wet skin distinguishable
 * from the softer fin membrane without an emissive or extra shader pass.
 * The same standard PBR inputs work with Three's legacy and node renderers.
 */
export const FISH_SURFACE = {
  skin: { roughness: 0.82, environment: 1.18, normal: 1.12 },
  fin: { roughness: 0.92, environment: 1.06, normal: 1 },
} as const;

// Skeleton clones share the loaded material. Never compound tuning for each
// fish, duplicate a texture, or retain an otherwise disposable asset.
const tuned = new WeakSet<MeshStandardMaterial>();

export function tuneFishSurface(model: Object3D): number {
  let count = 0;
  model.traverse(object => {
    const { material } = object as Partial<Mesh>;
    for (const candidate of Array.isArray(material) ? material : material ? [material] : []) {
      if (!(candidate instanceof MeshStandardMaterial) || tuned.has(candidate)) continue;
      // Only target the known authored material roles and require their maps.
      // Eyes, diagnostic shapes and unfamiliar materials keep their appearance.
      const settings = candidate.name === 'fish-skin' && candidate.map && candidate.normalMap &&
        candidate.roughnessMap && candidate.metalnessMap ? FISH_SURFACE.skin :
        candidate.name === 'fish-fin' && candidate.map && candidate.normalMap ? FISH_SURFACE.fin : null;
      if (!settings) continue;
      candidate.roughness *= settings.roughness;
      candidate.envMapIntensity *= settings.environment;
      candidate.normalScale.multiplyScalar(settings.normal);
      tuned.add(candidate);
      count++;
    }
  });
  return count;
}
