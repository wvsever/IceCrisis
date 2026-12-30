import { MeshBasicMaterial, MeshStandardMaterial, type Mesh, type Object3D, type SkinnedMesh } from 'three';
import { registerBearWireMaterial } from '../assets/bear-provenance';
import type { DiagnosticSurface } from '../camera/diagnostic-presentation';
import type { Fur } from './fur';
import type { LightProfile } from './light';
import type { Level } from './lod';

export interface DiagnosticSurfaceFrame {
  surface: DiagnosticSurface;
  light: { profile: string; exposure: number; sunDirection: number[]; sunColor: number[]; sunIntensity: number };
  shellLayers: number;
  furLocks: number;
  hiddenLocks: number;
  coatInputs?: ReturnType<Fur['presentationInputs']>;
  meshes: { name: string; vertices: number; triangles: number; lod: number | null; wireframe: boolean }[];
}

const materials = (mesh: Mesh) => Array.isArray(mesh.material) ? mesh.material : [mesh.material];
const lock = (mesh: Mesh) => materials(mesh).every(material => material.name === 'bear-fur');
const visible = (object: Object3D) => {
  for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible) return false;
  return true;
};

/** Scene-local mesh visibility/material binding; source geometry, textures and
 * shared borrowed materials remain untouched. No synthetic anatomy. */
export function inspectBareBear(model: Object3D, mode: 'geometry' | 'wireframe') {
  const meshes: Mesh[] = [];
  let skin: Mesh | undefined;
  model.traverse(object => {
    const mesh = object as SkinnedMesh;
    if (!mesh.isMesh) return;
    meshes.push(mesh);
    if (!skin && mesh.isSkinnedMesh && mesh.geometry.attributes.uv1 && mesh.geometry.attributes.uv2 &&
      mesh.material instanceof MeshStandardMaterial) skin = mesh;
  });
  if (!skin) throw Error('Diagnostic geometry requires the packaged fur-capable skin');
  const locks = meshes.filter(mesh => mesh !== skin && lock(mesh));
  if (meshes.some(mesh => mesh !== skin && !lock(mesh) && materials(mesh).some(material => material.name === 'bear-fur')))
    throw Error('Mixed fur-lock materials cannot be isolated safely');
  for (const mesh of locks) { mesh.visible = false; mesh.castShadow = false; }
  // One owned material, attached to scene meshes and released by scene cleanup.
  if (mode === 'wireframe') {
    const wire = new MeshBasicMaterial({ color: 0x303030, wireframe: true });
    registerBearWireMaterial(wire);
    for (const mesh of meshes) if (!locks.includes(mesh)) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(() => wire) : wire;
  }
  return locks;
}

export function observeDiagnosticSurface(model: Object3D, mode: DiagnosticSurface, profile: LightProfile,
  fur: Fur | null, hidden: readonly Mesh[]): DiagnosticSurfaceFrame {
  const coat = fur?.drawn();
  const meshes: DiagnosticSurfaceFrame['meshes'] = [];
  model.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !visible(mesh) || mesh === fur?.shell) return;
    const geometry = mesh.geometry, levels = geometry.userData.levels as Level[] | undefined;
    const wireframe = materials(mesh).every(material => (material as MeshBasicMaterial).wireframe === true);
    meshes.push({ name: mesh.name, vertices: geometry.attributes.position?.count ?? 0,
      triangles: (geometry.index?.count ?? geometry.attributes.position?.count ?? 0) / 3,
      lod: levels ? levels.findIndex(level => level.geometry === geometry) : null, wireframe });
  });
  if (!meshes.length || meshes.some(mesh => mesh.vertices <= 0 || mesh.triangles <= 0))
    throw Error('Diagnostic bear has no inspectable runtime geometry');
  if (mode === 'coat' ? !coat || coat.shellLayers <= 0 : !!fur || hidden.some(mesh => visible(mesh) || mesh.castShadow))
    throw Error('Diagnostic coat mode does not match rendered scene');
  if (mode === 'wireframe' && meshes.some(mesh => !mesh.wireframe)) throw Error('Incomplete wireframe material binding');
  return { surface: mode, light: { profile: profile.name, exposure: profile.exposure,
    sunDirection: profile.sun.direction.toArray(), sunColor: profile.sun.color.toArray(), sunIntensity: profile.sun.intensity },
    shellLayers: coat?.shellLayers ?? 0, furLocks: coat?.locks ?? 0, hiddenLocks: hidden.length, meshes,
    ...(fur ? { coatInputs: fur.presentationInputs() } : {}) };
}
