// The landscape of a verified package inside the scene of a game: the game keeps its own renderer, light, sea and rules.
import { Box3, Frustum, Group, InstancedMesh, Matrix4, Mesh } from 'three/webgpu';
import { positionWorld } from 'three/tsl';
import { readContent } from './content.js';
import { loadScenePackage } from './loader.js';
import { chooseLevel, distanceToBox, summarizeLods } from './lod.js';
import { createNoiseTexture } from './noise.js';
import { SIMPLE_STRUCTURE, STRUCTURE_MATERIAL } from './structure.js';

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
  const verified = new Set([STRUCTURE_MATERIAL, SIMPLE_STRUCTURE].map(name => materials.get(name)).filter(Boolean));
  for (const material of verified) {
    if (!material.userData.exposure) throw new Error('Structure material has no lamp exposure uniform');
    material.userData.exposure.value = lampExposure;
  }
  let meshes = 0, instances = 0, shadowCasters = 0;
  root.traverse(mesh => {
    if (!mesh.isMesh || !verified.has(mesh.material)) return;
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
/** What stands still far away: land and the ice of land. */
const FAR = /^af-(rock|snow|glacial-ice|sea-ice)/;
const FLOATING = /\/(floe|raft|brash|growler|iceberg)_/;

/**
 * Loads the package at `base` and places its scene so that the point `at` ([x, z], metres in the scene) is the origin of the game.
 * It is moved and never turned: snow and rock are made by place in the world.
 * keep(kind, x, z, radius): whether floating ice may stand there, in the coordinates of the game. The game knows where a bear could take it for real ice.
 * eyes: places [x, y, z] where players look from; the nearest one decides the level of detail. `scale` > 1 makes everything coarser sooner.
 * pieces: ids of instances that the game wants to hide, show or copy. They are not merged with the rest; `pieces` of the result maps each id to its own group.
 * shadows: metres from the eyes within which objects such as houses, trees and fences cast shadows; 0 for none. Land never does.
 * far: gives land and its ice apart from the rest, as `far.fine` and `far.coarse`: the same places at the level of detail that `eyes` ask for and at the coarsest one. Neither is in `root`.
 * simple(node): whether this object is drawn with the cheap material for structures: one reading of a texture, without weather on it.
 * follow: metres are multiplied by this before a level is chosen, and objects with levels then change theirs along with the camera: call `look(camera)` of the result before each picture. 0 for none.
 * Every byte is checked before use; anything missing, wrong or not DEV throws a PackageError.
 */
export async function openLand(base, { at, keep = () => true, eyes = [[0, 2, 0]], scale = 1, anisotropy = 8, pieces = [], shadows, far = false, simple = () => false, follow = 0, structures }) {
  const policy = structureLighting(structures);
  const pkg = await loadScenePackage(base), offset = [-at[0], -at[1]];
  const owned = { textures: [], geometries: new Set(), materials: null }, root = new Group(), choices = [], uses = new Map(), left = [], apart = new Map(pieces.map(id => [id, null]));
  const distant = far && { fine: new Group(), coarse: new Group() }, moving = new Map(), seen = new Frustum(), eye = new Matrix4();
  const dispose = () => {
    for (const g of [root, ...(distant ? [distant.fine, distant.coarse] : [])]) { g.removeFromParent(); g.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }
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
      if (distant && [...levels.values()][0].meshes.every(m => FAR.test(m.material.name))) {
        const last = Math.max(...levels.keys()), { lod } = chooseLevel(instance.lodPolicy, [...levels].map(([n, l]) => ({ lod: n, geometricErrorMetres: l.error * matrix.getMaxScaleOnAxis() })), { distance, verticalFovDegrees: 58, viewportHeight: 1080 });
        choices.push({ node: instance.node, lod });
        for (const [to, level] of [[distant.fine, lod], [distant.coarse, last]]) for (const m of levels.get(level).meshes) to.add(still(new Mesh(m.geometry, m.material), new Matrix4().multiplyMatrices(matrix, m.matrixWorld), false));
        continue;
      }
      const cheap = simple(instance.node) && owned.materials.get(SIMPLE_STRUCTURE), look = source => (cheap && source.material.name === STRUCTURE_MATERIAL ? cheap : source.material);
      const { lod } = chooseLevel(instance.lodPolicy, [...levels].map(([n, l]) => ({ lod: n, geometricErrorMetres: l.error * matrix.getMaxScaleOnAxis() })), { distance, verticalFovDegrees: 58, viewportHeight: 1080 });
      choices.push({ node: instance.node, lod });
      const casts = !kind && distance < (shadows ?? 0) * scale && Math.max(box.max.x - box.min.x, box.max.z - box.min.z) < LARGEST;
      if (apart.has(instance.id)) {
        const piece = new Group(); piece.name = instance.id; matrix.decompose(piece.position, piece.quaternion, piece.scale);
        for (const source of levels.get(lod).meshes) piece.add(still(new Mesh(source.geometry, look(source)), source.matrixWorld, casts));
        apart.set(instance.id, piece); root.add(piece); continue;
      }
      const at = instance.lodPolicy?.switchDistancesMetres;
      if (follow && at && levels.size > 1) {
        const key = `${instance.node} ${casts}`; if (!moving.has(key)) moving.set(key, { at, casts, levels, look, all: [] });
        moving.get(key).all.push({ matrix: matrix.clone(), box: box.clone(), level: -1 }); continue;
      }
      for (const source of levels.get(lod).meshes) {
        source.material = look(source);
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
    const sets = [...moving.values()].map(({ at, casts, levels, look, all }) => ({ at, all, casts, drawn: [...levels].sort(([a], [b]) => a - b).slice(0, at.length + 1).map(([, { meshes }]) => meshes.map(source => {
      const mesh = new InstancedMesh(source.geometry, look(source), all.length); mesh.receiveShadow = true; mesh.castShadow = casts; mesh.frustumCulled = false; mesh.count = 0; mesh.userData.own = source.matrixWorld; root.add(mesh); return mesh;
    })) }));
    const structureReport = applyStructureLighting(root, owned.materials, { ...policy, castShadows: structures?.castShadows }, { boundedShadows: shadows !== undefined });
    // Newly enabled structure shadows must also keep their off-camera LOD eligible.
    for (const set of sets) set.casts = set.drawn.some(meshes => meshes.some(mesh => mesh.castShadow));
    /** Puts each object into the draw of its level. What the camera does not see is never drawn at the finest one, unless it throws a shadow. */
    const choose = camera => {
      if (!sets.length) return; seen.setFromProjectionMatrix(eye.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
      for (const { at, all, casts, drawn } of sets) {
        let changed = false;
        for (const o of all) {
          // A little slack, so nothing goes to and fro between two levels.
          const distance = o.box.distanceToPoint(camera.position) * follow, old = o.level, level = Math.max(casts || seen.intersectsBox(o.box) ? 0 : 1, at.filter((d, n) => distance >= d * (old > n ? 0.93 : 1)).length);
          if (level !== old) { o.level = Math.min(level, drawn.length - 1); changed ||= o.level !== old; }
        }
        if (changed) drawn.forEach((meshes, level) => { for (const mesh of meshes) { let n = 0; for (const o of all) if (o.level === level) mesh.setMatrixAt(n++, matrix.multiplyMatrices(o.matrix, mesh.userData.own)); mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; } });
      }
    };
    return { root, pieces: apart, dispose, far: distant || null, look: choose, glow: much => { for (const name of [STRUCTURE_MATERIAL, SIMPLE_STRUCTURE]) { const e = owned.materials.get(name)?.userData.exposure; if (e) e.value = much; } }, receipt: { ...pkg.receipt, at, lods: summarizeLods(choices), leftOut: left.length, structures: structureReport } };
  } catch (e) { dispose(); throw e; }
}
