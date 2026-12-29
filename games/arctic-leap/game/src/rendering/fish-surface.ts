import { MeshPhysicalMaterial, MeshStandardMaterial, type Mesh, type Object3D } from 'three';

/** Preserve the approved GLB's authored base colour, scale normals and ORM maps.
 * Conservative runtime multipliers keep wet skin distinct from fin membrane.
 */
export const FISH_SURFACE = {
  skin: { roughness: 0.82, environment: 1.18, normal: 1.12 },
  fin: { roughness: 0.92, environment: 1.06, normal: 1 },
} as const;

/** Restrained thin-film BRDF approximation of reflective fish scales.
 * These are artistic starting values, not measured biological layer properties.
 * Use Three's native physical material so direct and environment light use
 * the same feature on the legacy and node-renderer paths. No emissive tint,
 * transmission pass, extra geometry or additional texture sampling is needed.
 */
export const FISH_IRIDESCENCE = { strength: 0.16, ior: 1.3, thicknessNm: 220 } as const;

const tuned = new WeakSet<MeshStandardMaterial>();
// Preserve material sharing across both primitive slots and separately cloned
// roots. Weak keys do not keep discarded imported materials alive.
const skins = new WeakMap<MeshStandardMaterial, MeshPhysicalMaterial>();

function surface(candidate: MeshStandardMaterial): MeshStandardMaterial {
  if (candidate instanceof MeshPhysicalMaterial) return candidate;
  const skin = new MeshPhysicalMaterial();
  const physicalDefines = skin.defines;
  // Do not call Physical.copy on a standard source: it expects physical-only
  // properties. Retain all standard maps, UV transforms and scalar factors,
  // then restore the native physical shader's defines.
  MeshStandardMaterial.prototype.copy.call(skin, candidate);
  skin.defines = physicalDefines;
  skin.iridescence = FISH_IRIDESCENCE.strength;
  skin.iridescenceIOR = FISH_IRIDESCENCE.ior;
  skin.iridescenceThicknessMinimum = FISH_IRIDESCENCE.thicknessNm;
  skin.iridescenceThicknessMaximum = FISH_IRIDESCENCE.thicknessNm;
  skins.set(candidate, skin);
  return skin;
}

export function tuneFishSurface(model: Object3D): number {
  let count = 0;
  const tune = (candidate: MeshStandardMaterial): MeshStandardMaterial => {
    const shared = skins.get(candidate);
    if (shared) return shared;
    if (tuned.has(candidate)) return candidate;
    // Only the known, complete, opaque authored skin is eligible for native
    // iridescence. Respect an already-physical authored material as-is apart
    // from the existing roughness/environment/normal tuning.
    const skin = candidate.name === 'fish-skin' && candidate.map && candidate.normalMap &&
      candidate.roughnessMap && candidate.metalnessMap;
    const fin = candidate.name === 'fish-fin' && candidate.map && candidate.normalMap;
    const settings = skin ? FISH_SURFACE.skin : fin ? FISH_SURFACE.fin : null;
    if (!settings) return candidate;
    const target = skin && !candidate.transparent && candidate.alphaTest === 0 && candidate.opacity === 1
      ? surface(candidate) : candidate;
    target.roughness *= settings.roughness;
    target.envMapIntensity *= settings.environment;
    target.normalScale.multiplyScalar(settings.normal);
    tuned.add(candidate);
    tuned.add(target);
    count++;
    return target;
  };
  model.traverse(object => {
    const mesh = object as Partial<Mesh>;
    const material = mesh.material;
    if (!material) return;
    if (Array.isArray(material)) {
      const replacement = material.map(m => m instanceof MeshStandardMaterial ? tune(m) : m);
      if (replacement.some((m, i) => m !== material[i])) mesh.material = replacement;
    } else if (material instanceof MeshStandardMaterial) {
      mesh.material = tune(material);
    }
  });
  return count;
}
