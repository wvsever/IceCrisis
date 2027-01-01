// Materials and geometry of a verified package, ready to draw in any scene of the same renderer.
import { LoadingManager } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { parseLodNode } from './lod.js';
import { DETAIL, MATERIAL_NAMES, PLACED_ROCK, createDetailTexture, createMaterials, createSnowField, createTexture, normalizeMaterials } from './materials.js';
import { createCellTexture, createSolidTexture } from './noise.js';
import { STRUCTURE_MATERIAL, createSurfaceTextures, normalizeSurfaces } from './structure.js';

const parseGlb = bytes => {
  const manager = new LoadingManager();
  // The GLB gate already refuses URIs; this makes any request from the parser impossible as well.
  manager.setURLModifier(url => { throw new Error(`GLB tried to load ${url}`); });
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
};

/**
 * Reads the material tables and geometry of `pkg`. Returns the parts: <assetId>/<part> -> level -> { node, meshes, error, bounds }.
 * `owned` collects what the caller has to dispose of: textures, geometries (a Set) and materials (a Map), also when this fails.
 * `ring`: { eye, copies } when the scene stands around the eye several times, see ringOf(): each copy then finds its own snow.
 * `offset` is where the origin of the scene's own coordinates lies in the world, [x, z]: the snow map is read by place.
 */
export async function readContent(pkg, owned, { noise, anisotropy, shadowPosition, lap = (name, work) => work(), offset = [0, 0], ring = null }) {
  const file = role => {
    const found = [];
    for (const a of pkg.assets.values()) for (const f of a.files.values()) if (f.role === role) found.push([a, f]);
    return found;
  };

  // Materials
  const snowy = new Set(); // assets whose snow comes from their own map
  // One table of landscape materials, and at most one of structure surfaces, told apart by surfaceIndex.
  const tables = file('material-table').map(([asset, table]) => ({ asset, json: pkg.json(table.bytes), folder: table.path.slice(0, table.path.lastIndexOf('/') + 1) }));
  const ofSurfaces = t => t.json.materials?.some?.(m => m.surfaceIndex !== undefined) ?? false;
  const [landscape, ...extra] = tables.filter(t => !ofSurfaces(t)), [surfaceSet, ...more] = tables.filter(ofSurfaces);
  if (!landscape || extra.length || more.length) throw new Error(`Expected one material table and at most one surface table, found ${tables.length}`);
  const { asset: materialAsset, folder } = landscape;
  const specs = normalizeMaterials(landscape.json);
  const stones = createCellTexture(), flakes = createCellTexture({ cells: 9, seed: 23, tilt: 0.45, dish: -0.55, edge: 0.7, rim: 0.12 }), solids = createSolidTexture();
  owned.textures.push(stones, flakes, solids);
  await lap('texturesMs', async () => {
    stones.anisotropy = flakes.anisotropy = anisotropy;
    const maps = new Map();
    for (const [name, spec] of specs) {
      const set = {}, bytes = {};
      for (const [key, path] of Object.entries(spec.maps)) {
        const f = materialAsset.files.get(folder + path);
        if (!f) throw new Error(`Material map ${path} is not in ${materialAsset.descriptor.assetId}`);
        bytes[key] = f.bytes;
      }
      // Rock and snow fill most of a picture, so they read one packed map; of the others rock needs only the colour, for its hue.
      if (DETAIL[name]) { set.detail = await createDetailTexture(bytes, DETAIL[name], `${name}/detail`, anisotropy); owned.textures.push(set.detail); }
      for (const key of DETAIL[name] ? (name === 'af-rock' ? ['baseColor'] : []) : Object.keys(bytes)) {
        set[key] = await createTexture(bytes[key], key === 'baseColor', `${name}/${key}`, anisotropy);
        owned.textures.push(set[key]);
      }
      maps.set(name, set);
    }
    let structures = null;
    if (surfaceSet) {
      structures = await createSurfaceTextures(normalizeSurfaces(surfaceSet.json), path => {
        const f = surfaceSet.asset.files.get(surfaceSet.folder + path);
        if (!f) throw new Error(`Surface map ${path} is not in ${surfaceSet.asset.descriptor.assetId}`);
        return f.bytes;
      }, anisotropy);
      owned.textures.push(...Object.values(structures));
    }
    const snowMaps = file('metadata').map(([a, f]) => [a, pkg.json(f.bytes).snowMap]).filter(([, map]) => map);
    if (snowMaps.length > 1) throw new Error(`Expected at most one snow map, found ${snowMaps.length}`);
    let snowField = null;
    for (const [a, map] of snowMaps) {
      const read = record => {
        const f = a.files.get(record?.path?.slice(a.descriptor.assetId.length + 1));
        if (!f) throw new Error(`Snow map ${record?.path} is not in ${a.descriptor.assetId}`);
        return f.bytes;
      };
      snowField = await createSnowField({ ...map, origin: map.origin?.map((v, i) => v + offset[i]) }, read(map), read(map.ground), anisotropy);
      snowField.ring = ring?.copies > 1 ? ring : null;
      owned.textures.push(snowField.snow, snowField.ground);
      snowy.add(a.descriptor.assetId);
    }
    owned.materials = createMaterials(specs, maps, { noise, stones, flakes, solids, structures, snowField }, { shadowPosition });
  });

  // Geometry: <assetId>/<part> -> level -> { mesh, error, box }
  const parts = new Map();
  await lap('geometryMs', async () => {
    for (const [assetId, a] of pkg.assets) {
      if (!a.descriptor.geometry) continue;
      const nodes = new Map();
      for (const f of a.files.values()) {
        if (f.role !== 'runtime-glb') continue;
        const gltf = await parseGlb(f.bytes);
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse(o => { if (parseLodNode(o.userData.name)) nodes.set(`${f.path}#${o.userData.name}`, o); });
      }
      for (const { part, lods } of a.descriptor.geometry.parts) {
        const levels = new Map();
        for (const l of lods) {
          const node = nodes.get(`${l.file}#${l.node}`), parsed = parseLodNode(l.node);
          if (!node || parsed?.assetId !== assetId || parsed.part !== part || parsed.lod !== l.level) throw new Error(`${assetId}: node ${l.node} is not in ${l.file}`);
          const meshes = [];
          node.traverse(o => { if (o.isMesh) meshes.push(o); });
          for (const mesh of meshes) {
            const name = mesh.material.name;
            if (name === STRUCTURE_MATERIAL) {
              const tint = mesh.geometry.getAttribute('_aftint');
              if (!owned.materials.has(name)) throw new Error(`${l.node}: the scene has no surface table`);
              if (!tint || tint.itemSize !== 4 || !tint.normalized || !mesh.geometry.getAttribute('uv')) throw new Error(`${l.node}: _AFTINT must be a normalized VEC4, with TEXCOORD_0`);
            } else if (!MATERIAL_NAMES.includes(name)) throw new Error(`${l.node}: unknown material ${name}`);
            // GLTFLoader lowercases custom attributes, so _AFMASK arrives as _afmask.
            const mask = mesh.geometry.getAttribute('_afmask');
            if (!mask || mask.itemSize !== 4 || !mask.normalized) throw new Error(`${l.node}: _AFMASK must be a normalized VEC4`);
            if (!mesh.geometry.getAttribute('normal')) throw new Error(`${l.node}: normals missing`);
            owned.geometries.add(mesh.geometry);
            mesh.material.dispose();
            mesh.material = (name === 'af-rock' && !snowy.has(assetId) && owned.materials.get(PLACED_ROCK)) || owned.materials.get(name);
          }
          levels.set(l.level, { node, meshes, error: l.geometricErrorMetres, bounds: l.bounds });
        }
        parts.set(`${assetId}/${part}`, levels);
      }
    }
  });
  return parts;
}
