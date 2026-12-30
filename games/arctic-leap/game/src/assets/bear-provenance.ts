import { Texture, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import type { Level } from '../rendering/lod';

export interface DecodedBearSource { glbSha256: string; levelsSha256: string }
interface RegisteredMesh { mesh: Mesh; levels: readonly BufferGeometry[] }
interface RegisteredBear { source: DecodedBearSource; meshes: RegisteredMesh[] }

// Weak identity, not userData or object names that placeholders could imitate.
// Only the loader registers a clone of its successfully decoded original.
const instances = new WeakMap<Object3D, RegisteredBear>();

export async function decodedBytesSha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export function registerDecodedBear(model: Object3D, source: DecodedBearSource): void {
  if (instances.has(model)) throw Error('Bear instance already registered');
  if (![source.glbSha256, source.levelsSha256].every(hash => /^[a-f0-9]{64}$/.test(hash))) throw Error('Invalid decoded bear source digest');
  const meshes: RegisteredMesh[] = [];
  model.traverse(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    const table = geometry.userData.levels as Level[] | undefined;
    if (table && table[0]?.geometry !== geometry) throw Error('Invalid source LOD table');
    meshes.push({ mesh, levels: table ? table.map(level => level.geometry) : [geometry] });
  });
  if (!meshes.length || !model.animations.length) throw Error('Decoded bear has no meshes or clips');
  instances.set(model, { source: { ...source }, meshes });
}

function visible(object: Object3D): boolean {
  for (let at: Object3D | null = object; at; at = at.parent) if (!at.visible) return false;
  return true;
}

function materialBinding(material: Material) {
  // Stable observations of directly bound textures, not UUIDs, GPU allocations
  // or hashes of procedural/node-only texture contents.
  const textures = Object.entries(material).filter((entry): entry is [string, Texture] => entry[1] instanceof Texture)
    .sort(([a], [b]) => a.localeCompare(b)).map(([slot, texture]) => {
      const image = texture.image as { width?: number; height?: number; depth?: number } | null | undefined;
      return { slot, name: texture.name, width: image?.width ?? null, height: image?.height ?? null,
        depth: image?.depth ?? null, colorSpace: texture.colorSpace, channel: texture.channel };
    });
  const properties = material as Material & { roughness?: number; metalness?: number; wireframe?: boolean };
  return { name: material.name, type: material.type, visible: material.visible, wireframe: properties.wireframe === true,
    roughness: properties.roughness ?? null, metalness: properties.metalness ?? null, textures };
}

function binding(mesh: Mesh) {
  const positions = mesh.geometry.getAttribute('position')?.count ?? 0;
  const triangles = (mesh.geometry.index?.count ?? positions) / 3;
  return { name: mesh.name, visible: visible(mesh), positions, triangles,
    materials: (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(materialBinding) };
}

/** Read the actual clone after the main pass. No scene mutation, GPU readback,
 * per-frame hashing, random UUID or claim that a visible binding produced pixels. */
export function observeDecodedBear(model: Object3D, shell?: Mesh) {
  const registered = instances.get(model);
  if (!registered) return null;
  const actual = new Set<Mesh>();
  model.traverse(o => { const mesh = o as Mesh; if (mesh.isMesh) actual.add(mesh); });
  const meshes = registered.meshes.map(({ mesh, levels }, index) => {
    if (!actual.delete(mesh)) throw Error('Decoded bear mesh removed or substituted');
    const lod = levels.indexOf(mesh.geometry);
    if (lod < 0) throw Error('Unregistered bear geometry substitution');
    return { index, lod, lodCount: levels.length, ...binding(mesh) };
  });
  if (shell && !actual.delete(shell)) throw Error('Missing actual coat shell');
  if (actual.size) throw Error('Unexpected mesh in decoded bear instance');
  if (!meshes.some(mesh => mesh.visible && mesh.positions > 0 && mesh.triangles > 0))
    throw Error('No visible decoded bear mesh bindings');
  return { schemaVersion: 1, source: { ...registered.source }, meshes,
    shell: shell ? binding(shell) : null, animationClips: model.animations.map(clip => clip.name) };
}
