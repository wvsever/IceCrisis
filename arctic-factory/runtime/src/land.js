// The landscape of a verified package inside the scene of a game: the game keeps its own renderer, light, sea and rules.
import { Box3, Group, InstancedMesh, Matrix4, Mesh } from 'three/webgpu';
import { positionWorld } from 'three/tsl';
import { readContent } from './content.js';
import { loadScenePackage } from './loader.js';
import { chooseLevel, distanceToBox, summarizeLods } from './lod.js';
import { createNoiseTexture } from './noise.js';

import { STRUCTURE_MATERIAL } from './structure.js';

/** Validate caller-owned lighting before allocating a package. No automatic exposure
 * calculation: the host scene owns its light units and photographic finish. */
export function structureLighting({ lampExposure = 0, castShadows = false } = {}) {
  if (!Number.isFinite(lampExposure) || lampExposure < 0) throw new RangeError('lampExposure must be finite and nonnegative');
  if (typeof castShadows !== 'boolean') throw new TypeError('castShadows must be boolean');
  return { lampExposure, castShadows };
}

/** Apply only to the verified structure material, including instanced geometry.
 * The shader already interprets the authored window intensity in cd/m².
 */
export function applyStructureLighting(root, materials, options, { boundedShadows = false } = {}) {
  const { lampExposure, castShadows } = structureLighting(options);
  const material = materials.get(STRUCTURE_MATERIAL);
  if (material) {
    if (!material.userData.exposure) throw new Error('Structure material has no lamp exposure uniform');
    material.userData.exposure.value = lampExposure;
  }
  let meshes = 0, instances = 0, shadowCasters = 0;
  root.traverse(mesh => {
    if (!mesh.isMesh || !material || mesh.material !== material) return;
    // When the host sets a distance, preserve the per-instance shadow grouping.
    // An explicit false can still disable structure casters without affecting other objects.
    if (!boundedShadows) mesh.castShadow = castShadows;
    else if (options?.castShadows === false) mesh.castShadow = false;
    meshes++;
    instances += mesh.isInstancedMesh ? mesh.count : 1;
    if (mesh.castShadow) shadowCasters++;
  });
  return { meshes, instances, shadowCasters, lampExposure };
}

const LARGEST = 80; // metres: anything wider is land, not an object
function still(mesh, matrix, casts) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(matrix); mesh.receiveShadow = true; mesh.castShadow = casts; return mesh; }
const FLOATING = /\/(floe|raft|brash|growler|iceberg)_/;

/**
 * Loads the package at `base` and places its scene so that the point `at` ([x, z], metres in the scene) is the origin of the game.
 * It is moved and never turned: snow and rock are made by place in the world.
 * keep(kind, x, z, radius): whether floating ice may stand there, in the coordinates of the game. The game knows where a bear could take it for real ice.
 * eyes: places [x, y, z] where players look from; the nearest one decides the level of detail. `scale` > 1 makes everything coarser sooner.
 * pieces: ids of instances that the game wants to hide, show or copy. They are not merged with the rest; `pieces` of the result maps each id to its own group.
 * shadows: metres from the eyes within which objects such as houses, trees and fences cast shadows; 0 for none. Land never does.
 * Every byte is checked before use; anything missing, wrong or not DEV throws a PackageError.
 */
export async function openLand(base, { at, keep = () => true, eyes = [[0, 2, 0]], scale = 1, anisotropy = 8, pieces = [], shadows, structures }) {
  const policy = structureLighting(structures);
  const pkg = await loadScenePackage(base), offset = [-at[0], -at[1]];
  const owned = { textures: [], geometries: new Set(), materials: null }, root = new Group(), choices = [], uses = new Map(), left = [], apart = new Map(pieces.map(id => [id, null]));
  const dispose = () => {
    root.removeFromParent();
    root.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    for (const g of owned.geometries) g.dispose();
    for (const m of owned.materials?.values() ?? []) m.dispose();
    for (const t of owned.textures) { t.dispose(); t.image?.close?.(); }
  };
  try {
    const noise = createNoiseTexture();
    owned.textures.push(noise);
    const parts = await readContent(pkg, owned, { noise, anisotropy, shadowPosition: positionWorld, offset });
    const move = new Matrix4().makeTranslation(offset[0], 0, offset[1]), box = new Box3(), part = new Box3(), matrix = new Matrix4();
    for (const instance of pkg.scene.instances) {
      const levels = parts.get(instance.node);
      if (!levels) throw new Error(`Instance ${instance.id}: unknown node ${instance.node}`);
      matrix.fromArray(instance.matrix).premultiply(move);
      box.makeEmpty();
      for (const { meshes } of levels.values()) for (const m of meshes) {
        m.geometry.computeBoundingBox();
        box.union(part.copy(m.geometry.boundingBox).applyMatrix4(new Matrix4().multiplyMatrices(matrix, m.matrixWorld)));
      }
      const kind = FLOATING.exec(instance.node)?.[1];
      if (kind && !keep(kind, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2)) { left.push(instance.id); continue; }
      const distance = scale * Math.min(...eyes.map(e => distanceToBox(e, box.min.toArray(), box.max.toArray())));
      const { lod } = chooseLevel(instance.lodPolicy, [...levels].map(([n, l]) => ({ lod: n, geometricErrorMetres: l.error * matrix.getMaxScaleOnAxis() })), { distance, verticalFovDegrees: 58, viewportHeight: 1080 });
      choices.push({ node: instance.node, lod });
      const casts = !kind && distance < (shadows ?? 0) * scale && Math.max(box.max.x - box.min.x, box.max.z - box.min.z) < LARGEST;
      if (apart.has(instance.id)) {
        const piece = new Group(); piece.name = instance.id; matrix.decompose(piece.position, piece.quaternion, piece.scale);
        for (const source of levels.get(lod).meshes) piece.add(still(new Mesh(source.geometry, source.material), source.matrixWorld, casts));
        apart.set(instance.id, piece); root.add(piece); continue;
      }
      for (const source of levels.get(lod).meshes) {
        if (!uses.has(source)) uses.set(source, [[], []]);
        uses.get(source)[+casts].push(new Matrix4().multiplyMatrices(matrix, source.matrixWorld));
      }
    }
    for (const [id, piece] of apart) if (!piece) throw new Error(`The scene has no instance ${id}`);
    for (const [source, both] of uses) both.forEach((matrices, casts) => {
      if (!matrices.length) return;
      if (matrices.length === 1) { root.add(still(new Mesh(source.geometry, source.material), matrices[0], !!casts)); return; }
      const mesh = new InstancedMesh(source.geometry, source.material, matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.receiveShadow = true; mesh.castShadow = !!casts; root.add(mesh);
    });
    const structureReport = applyStructureLighting(root, owned.materials, { ...policy, castShadows: structures?.castShadows }, { boundedShadows: shadows !== undefined });
    return { root, pieces: apart, dispose, receipt: { ...pkg.receipt, at, lods: summarizeLods(choices), leftOut: left.length, structures: structureReport } };
  } catch (e) { dispose(); throw e; }
}
