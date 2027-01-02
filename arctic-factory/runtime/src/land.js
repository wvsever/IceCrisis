// The landscape of a verified package inside the scene of a game: the game keeps its own renderer, light, sea and rules.
import { Box3, DoubleSide, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { positionWorld } from 'three/tsl';
import { readContent } from './content.js';
import { loadScenePackage } from './loader.js';
import { chooseLevel, distanceToBox, summarizeLods } from './lod.js';
import { createNoiseTexture } from './noise.js';
import { shadowReach, shadowShape } from './shade.js';
import { SIMPLE_STRUCTURE, STRUCTURE_MATERIAL, SURFACES } from './structure.js';

/** Validate caller-owned lighting before allocating a package. No automatic exposure
 * calculation: the host scene owns its light units and photographic finish. */
export function structureLighting({ lampExposure = 0, castShadows = false, glazingCondensation } = {}) {
  if (!Number.isFinite(lampExposure) || lampExposure < 0) throw new RangeError('lampExposure must be finite and nonnegative');
  if (typeof castShadows !== 'boolean') throw new TypeError('castShadows must be boolean');
  if (glazingCondensation !== undefined && (!Number.isFinite(glazingCondensation) || glazingCondensation < 0 || glazingCondensation > 1)) throw new RangeError('glazingCondensation must be in [0, 1]');
  return { lampExposure, castShadows, ...(glazingCondensation === undefined ? {} : { glazingCondensation }) };
}

/** Apply only to the verified structure material, including instanced geometry.
 * The shader already interprets the authored window intensity in cd/m².
 */
export function applyStructureLighting(root, materials, options, { boundedShadows = false } = {}) {
  const { lampExposure, castShadows, glazingCondensation } = structureLighting(options);
  const verified = new Set([STRUCTURE_MATERIAL, SIMPLE_STRUCTURE].map(name => materials.get(name)).filter(Boolean));
  for (const material of verified) {
    if (!material.userData.exposure) throw new Error('Structure material has no lamp exposure uniform');
    material.userData.exposure.value = lampExposure;
    if (material.userData.condensation) material.userData.condensation.value = glazingCondensation ?? 0;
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
  return { meshes, instances, shadowCasters, lampExposure, ...(glazingCondensation === undefined ? {} : { glazingCondensation }) };
}

/** Takes the snow off a shape of a structure: its triangles of snow, and the film on its asphalt or paving. All corners of a triangle have the same surface. */
export function sweep(geometry) {
  const mask = geometry.getAttribute('_afmask'), index = geometry.index, [snow, ...paved] = ['snow', 'asphalt', 'concrete-paving'].map(of => SURFACES.findIndex(([name]) => name === of)); if (!mask || !index) return;
  const kept = []; for (let n = 0; n < index.count; n += 3) if (Math.round(mask.getW(index.getX(n)) * 255) !== snow) kept.push(index.getX(n), index.getX(n + 1), index.getX(n + 2));
  geometry.setIndex(kept);
  for (let n = 0; n < mask.count; n++) if (paved.includes(Math.round(mask.getW(n) * 255))) mask.setX(n, 0);
}
const SHADE_MATERIAL = 'af-structure/shade', THIN = 2; // of so many leaves one throws the shadow of all
const LARGEST = 80; // metres: anything wider is land, not an object
function still(mesh, matrix, casts) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(matrix); mesh.receiveShadow = true; mesh.castShadow = casts; return mesh; }
/** What stands still far away: land and the ice of land. */
const FAR = /^af-(rock|snow|glacial-ice|sea-ice)/;
const FLOATING = /\/(floe|raft|brash|growler|iceberg)_/, ON_ICE = /^AF-SEAICE-002\//;      // ridges lie on a floe and go where it goes

/**
 * Loads the package at `base` and places its scene so that the point `at` ([x, z], metres in the scene) is the origin of the game.
 * It is moved and never turned: snow and rock are made by place in the world.
 * keep(kind, x, z, radius): whether floating ice may stand there, in the coordinates of the game. The game knows where a bear could take it for real ice.
 * eyes: places [x, y, z] where players look from; the nearest one decides the level of detail. `scale` > 1 makes everything coarser sooner.
 * pieces: ids of instances that the game wants to hide, show or copy. They are not merged with the rest; `pieces` of the result maps each id to its own group.
 * shadows: metres from the eyes within which objects such as houses, trees and fences cast shadows; 0 for none. Land never does.
 * far: true, or metres from the eyes beyond which it counts: gives land and its ice apart from the rest, as `far.fine` and `far.coarse`: the same places at the level of detail that `eyes` ask for and at the coarsest one. Neither is in `root`.
 * simple(node, level): whether this object is drawn with the cheap material for structures at this level of detail, 0 being the finest: one reading of a texture, without weather on it.
 * late(node): whether this object is drawn after the ground of the game, which hides most of it: then nothing of it is worked out in vain.
 * swept(node): whether this object comes without the snow that lies on it, because the game lays its own there.
 * follow: metres are multiplied by this before a level is chosen, and objects with levels then change theirs along with the camera, and are only drawn where it looks: call `look(camera)` of the result before each picture. 0 for none. A function gives it for each object.
 * shade: with `follow`, the layer that only the camera of the shadows sees. Shadows then come from the second level of everything near, whatever the camera does.
 *   Trees have a shape of their own there. With look(camera, sun, floor), only those throw a shadow whose shadow can reach the picture: `sun` is the DirectionalLight, in its place, and `floor` the height of the lowest ground.
 * Every byte is checked before use; anything missing, wrong or not DEV throws a PackageError.
 */
export async function openLand(base, { at, keep = () => true, eyes = [[0, 2, 0]], scale = 1, anisotropy = 8, pieces = [], shadows, far = false, simple = () => false, late = () => false, swept = () => false, follow = 0, shade = null, structures }) {
  const policy = structureLighting(structures);
  const pkg = await loadScenePackage(base), offset = [-at[0], -at[1]];
  const owned = { textures: [], geometries: new Set(), materials: null }, root = new Group(), choices = [], uses = new Map(), left = [], apart = new Map(pieces.map(id => [id, null]));
  const distant = far && { fine: new Group(), coarse: new Group() }, moving = new Map(), seen = new Frustum(), eye = new Matrix4(), reach = shadowReach();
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
    // Resolve structure-specific casting before allocating the camera and shadow-only LOD meshes.
    const verified = new Set([STRUCTURE_MATERIAL, SIMPLE_STRUCTURE].map(name => owned.materials.get(name)).filter(Boolean));
    const castsFor = (material, bounded) => !verified.has(material) ? bounded
      : structures?.castShadows === false ? false : shadows === undefined ? policy.castShadows : bounded;
    const move = new Matrix4().makeTranslation(offset[0], 0, offset[1]), box = new Box3(), part = new Box3(), matrix = new Matrix4(), clean = new Set(), spread = new Map();
    for (const instance of pkg.scene.instances) {
      const levels = parts.get(instance.node);
      if (!levels) throw new Error(`Instance ${instance.id}: unknown node ${instance.node}`);
      if (swept(instance.node) && !clean.has(levels)) { clean.add(levels); for (const { meshes } of levels.values()) for (const m of meshes) if (m.material.name === STRUCTURE_MATERIAL) sweep(m.geometry); }
      matrix.fromArray(instance.matrix).premultiply(move);
      box.makeEmpty();
      for (const { meshes } of levels.values()) for (const m of meshes) {
        m.geometry.computeBoundingBox();
        box.union(part.copy(m.geometry.boundingBox).applyMatrix4(new Matrix4().multiplyMatrices(matrix, m.matrixWorld)));
      }
      const kind = ON_ICE.test(instance.node) ? 'floe' : FLOATING.exec(instance.node)?.[1];
      if (kind && !keep(kind, (box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2)) { left.push(instance.id); continue; }
      const distance = scale * Math.min(...eyes.map(e => distanceToBox(e, box.min.toArray(), box.max.toArray())));
      if (distant && distance > (far === true ? -1 : far * scale) && [...levels.values()][0].meshes.every(m => FAR.test(m.material.name))) {
        const last = Math.max(...levels.keys()), { lod } = chooseLevel(instance.lodPolicy, [...levels].map(([n, l]) => ({ lod: n, geometricErrorMetres: l.error * matrix.getMaxScaleOnAxis() })), { distance, verticalFovDegrees: 58, viewportHeight: 1080 });
        choices.push({ node: instance.node, lod });
        for (const [to, level] of [[distant.fine, lod], [distant.coarse, last]]) for (const m of levels.get(level).meshes) { if (!spread.has(to)) spread.set(to, new Map()); const all = spread.get(to); if (!all.has(m)) all.set(m, []); all.get(m).push(new Matrix4().multiplyMatrices(matrix, m.matrixWorld)); }
        continue;
      }
      const plain = owned.materials.get(SIMPLE_STRUCTURE), look = (source, level) => (plain && source.material.name === STRUCTURE_MATERIAL && simple(instance.node, level) ? plain : source.material);
      const { lod } = chooseLevel(instance.lodPolicy, [...levels].map(([n, l]) => ({ lod: n, geometricErrorMetres: l.error * matrix.getMaxScaleOnAxis() })), { distance, verticalFovDegrees: 58, viewportHeight: 1080 });
      choices.push({ node: instance.node, lod });
      const casts = !kind && distance < (shadows ?? 0) * scale && Math.max(box.max.x - box.min.x, box.max.z - box.min.z) < LARGEST;
      if (apart.has(instance.id)) {
        const piece = new Group(); piece.name = instance.id; matrix.decompose(piece.position, piece.quaternion, piece.scale);
        for (const source of levels.get(lod).meshes) piece.add(still(new Mesh(source.geometry, look(source, lod)), source.matrixWorld, castsFor(look(source, lod), casts)));
        apart.set(instance.id, piece); root.add(piece); continue;
      }
      const at = instance.lodPolicy?.switchDistancesMetres;
      const times = typeof follow === 'function' ? follow(instance.node) : follow;
      if (times && at && levels.size > 1) {
        const key = `${instance.node} ${casts}`; if (!moving.has(key)) moving.set(key, { at: at.map(d => d / times), casts, levels, look, all: [] });
        moving.get(key).all.push({ matrix: matrix.clone(), box: box.clone(), level: -1 }); continue;
      }
      for (const source of levels.get(lod).meshes) {
        source.material = look(source, lod); if (late(instance.node)) source.userData.late = true;
        if (!uses.has(source)) uses.set(source, [[], []]);
        uses.get(source)[+castsFor(source.material, casts)].push(new Matrix4().multiplyMatrices(matrix, source.matrixWorld));
      }
    }
    for (const [id, piece] of apart) if (!piece) throw new Error(`The scene has no instance ${id}`);
    for (const [to, all] of spread) for (const [{ geometry, material }, matrices] of all) {
      if (matrices.length === 1) { to.add(still(new Mesh(geometry, material), matrices[0], false)); continue; }
      const mesh = new InstancedMesh(geometry, material, matrices.length); matrices.forEach((m, i) => mesh.setMatrixAt(i, m)); to.add(mesh);
    }
    for (const [source, both] of uses) both.forEach((matrices, casts) => {
      if (!matrices.length) return;
      const order = source.userData.late ? 5 : 0; if (matrices.length === 1) { const one = still(new Mesh(source.geometry, source.material), matrices[0], !!casts); one.renderOrder = order; root.add(one); return; }
      const mesh = new InstancedMesh(source.geometry, source.material, matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.receiveShadow = true; mesh.castShadow = !!casts; mesh.renderOrder = order; root.add(mesh);
    });
    const shapes = new Map(), plainShade = new MeshBasicNodeMaterial({ name: SHADE_MATERIAL, side: DoubleSide }); owned.materials.set(SHADE_MATERIAL, plainShade);
    const shapeOf = source => { if (!shapes.has(source)) { const own = shadowShape(source, THIN); if (own) owned.geometries.add(own); shapes.set(source, own); } return shapes.get(source); };
    const sets = [...moving.values()].map(({ at, casts, levels, look, all }) => {
      const sorted = [...levels].sort(([a], [b]) => a - b).slice(0, at.length + 1), apartShade = shade !== null && sorted.length > 1, shades = [];
      if (apartShade) for (const source of sorted[1][1].meshes) {
        const material = look(source, sorted[1][0]); if (!castsFor(material, casts)) continue;
        const own = shapeOf(source.geometry), mesh = new InstancedMesh(own ?? source.geometry, own ? plainShade : material, all.length); mesh.castShadow = true; mesh.userData.own = source.matrixWorld; shades.push(mesh); mesh.frustumCulled = false; mesh.layers.set(shade); all.forEach((o, i) => mesh.setMatrixAt(i, matrix.multiplyMatrices(o.matrix, source.matrixWorld))); root.add(mesh);
      }
      const drawn = sorted.map(([level, { meshes }]) => meshes.map(source => {
        const material = look(source, level), mesh = new InstancedMesh(source.geometry, material, all.length); mesh.receiveShadow = true; mesh.castShadow = !apartShade && castsFor(material, casts); mesh.frustumCulled = false; mesh.count = 0; mesh.userData.own = source.matrixWorld; root.add(mesh); return mesh;
      }));
      return { at, all, whole: drawn.some(meshes => meshes.some(mesh => mesh.castShadow)), drawn, shades };
    });
    // Cast eligibility is already resolved above; keep shadow-only layers separate.
    const structureReport = applyStructureLighting(root, owned.materials, { ...policy, castShadows: structures?.castShadows }, { boundedShadows: true });
    /** Puts each object into the draw of its level. What the camera does not see is left out, unless it throws a shadow itself. */
    const choose = (camera, sun = null, floor) => {
      if (!sets.length) return; seen.setFromProjectionMatrix(eye.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth); if (sun) reach.aim(camera, sun, floor);
      for (const { at, all, whole, drawn, shades } of sets) {
        if (sun && shades.length) {
          let other = false; for (const o of all) { const throws = reach.reaches(o.box); if (throws !== o.throws) { o.throws = throws; other = true; } }
          if (other) for (const mesh of shades) { let n = 0; for (const o of all) if (o.throws) mesh.setMatrixAt(n++, matrix.multiplyMatrices(o.matrix, mesh.userData.own)); mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; }
        }
        let changed = false;
        for (const o of all) {
          // A little slack, so nothing goes to and fro between two levels.
          const distance = o.box.distanceToPoint(camera.position), old = o.level, level = Math.min(at.filter((d, n) => distance >= d * (old > n ? 0.93 : 1)).length, drawn.length - 1), shown = whole || seen.intersectsBox(o.box);
          if (level !== old || shown !== o.shown) { o.level = level; o.shown = shown; changed = true; }
        }
        if (changed) drawn.forEach((meshes, level) => { for (const mesh of meshes) { let n = 0; for (const o of all) if (o.shown && o.level === level) mesh.setMatrixAt(n++, matrix.multiplyMatrices(o.matrix, mesh.userData.own)); mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; } });
      }
    };
    /** Once the far land is painted nothing draws with these any more, unless something nearer came along. */
    const painted = () => { if (!distant || root.children.length) return; for (const m of owned.materials.values()) m.dispose(); for (const t of owned.textures) { t.dispose(); t.image?.close?.(); } owned.textures.length = 0; };
    return { root, pieces: apart, dispose, painted, far: distant || null, look: choose, glow: much => { for (const name of [STRUCTURE_MATERIAL, SIMPLE_STRUCTURE]) { const e = owned.materials.get(name)?.userData.exposure; if (e) e.value = much; } }, receipt: { ...pkg.receipt, at, lods: summarizeLods(choices), leftOut: left.length, structures: structureReport } };
  } catch (e) { dispose(); throw e; }
}
