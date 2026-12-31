import { MeshPhysicalMaterial, MeshStandardMaterial, type Material, type Mesh, type Object3D } from 'three';

/**
 * Character-only presentation refinement of authored bear materials.
 * The coat and mouth are dielectric even when packed ORM textures contain
 * compression-induced blue-channel values. The eyes retain their iris texture and corneal geometry, but use
 * a wet dielectric outer lobe over a broader underlying reflection.
 * No baked-light removal, emission, new maps, geometry or skeletal changes.
 *
 * Call once on the unpublished GLTF roots, before cloning or rendering.
 * Shared materials are replaced once across all roots; the replacement borrows
 * every existing texture slot, and only the superseded material is disposed.
 * Unknown, cutout, transparent and already-physical materials are left intact.
 */
export function refineBearAnatomyMaterials(roots: Iterable<Object3D>): void {
  const replacements = new Map<MeshStandardMaterial, MeshPhysicalMaterial>();
  const refine = (source: Material): Material => {
    if (!(source instanceof MeshStandardMaterial) || source instanceof MeshPhysicalMaterial ||
        source.transparent || source.alphaTest > 0) return source;
    if (source.name === 'bear-coat' || source.name === 'bear-mouth') {
      // The producer authors zero metallic values, but glTF's default
      // metallicFactor of 1 exposes JPEG bleed into the packed ORM's blue
      // channel. Preserve the shared AO/roughness/metalness texture binding;
      // zero its metallic contribution before any fur material is copied.
      source.metalness = 0;
      return source;
    }
    if (source.name === 'bear-claw') {
      // Keratin is neither polished metal nor glossy plastic. Preserve the
      // authored longitudinal texture and any spatial roughness map.
      if (!source.roughnessMap) source.roughness = Math.max(source.roughness, 0.52);
      return source;
    }
    if (source.name !== 'bear-eye') return source;
    const existing = replacements.get(source);
    if (existing) return existing;
    const eye = new MeshPhysicalMaterial();
    MeshStandardMaterial.prototype.copy.call(eye, source);
    eye.roughness = Math.max(source.roughness, 0.28);
    eye.ior = 1.38;
    eye.clearcoat = 0.65;
    eye.clearcoatRoughness = 0.10;
    // Keep this an opaque corneal approximation. No transmission/refraction
    // pass or fixed catchlight; actual lights supply the additional reflection.
    replacements.set(source, eye);
    return eye;
  };
  for (const root of roots) root.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) {
      const updated = mesh.material.map(refine);
      if (updated.some((material, i) => material !== (mesh.material as Material[])[i])) mesh.material = updated;
    } else {
      mesh.material = refine(mesh.material);
    }
  });
  for (const source of replacements.keys()) source.dispose();
}
