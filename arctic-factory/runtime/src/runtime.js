// The isolated scene: verified package in, rendered fixed-camera frames and a receipt out.
import { Box3, Group, InstancedMesh, LoadingManager, Matrix4, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';
import { BackendError, gpuIdle, startRenderer } from './backend.js';
import { normalizeLighting } from './lighting.js';
import { chooseLevel, distanceToBox, parseLodNode, summarizeLods } from './lod.js';
import { MATERIAL_NAMES, PLACED_ROCK, createMaterials, createSnowField, createTexture, normalizeMaterials } from './materials.js';
import { createCellTexture, createNoiseTexture, createWaveTexture } from './noise.js';
import { STRUCTURE_MATERIAL, createSurfaceTextures, normalizeSurfaces } from './structure.js';
import { createSun, shadowReceiver } from './shadows.js';
import { createAtmosphere } from './sky.js';
import { createWater } from './water.js';

SunLight.registerNode(SunLightNode);

// three switches a camera to reversed depth on its first render; the cascades and mirror need it before that.
const syncDepthMode = (renderer, camera) => {
  if (camera.coordinateSystem === renderer.coordinateSystem && camera.reversedDepth === renderer.reversedDepthBuffer) return;
  camera.coordinateSystem = renderer.coordinateSystem; camera._reversedDepth = renderer.reversedDepthBuffer;
  camera.updateProjectionMatrix();
};

/** Floes, bergs and brash: small closed pieces of ice across the waterline. Glacier tiles are open sheets hundreds of metres wide. */
const isAfloat = ({ material, geometry: { boundingBox: { min, max } } }) =>
  /ice$/.test(material.name) && min.y < 0 && Math.max(max.x - min.x, max.z - min.z) < 120;

const parseGlb = bytes => {
  const manager = new LoadingManager();
  // The GLB gate already refuses URIs; this makes any request from the parser impossible as well.
  manager.setURLModifier(url => { throw new Error(`GLB tried to load ${url}`); });
  return new GLTFLoader(manager).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
};

/**
 * Creates the runtime for a package returned by loadScenePackage().
 * options: canvas, width, height, dpr, mode, pixelThreshold, anisotropy (default 8, or 4 on a software adapter), shadowMapSize, reflectionScale, onLost, onError.
 */
export async function createRuntime(pkg, options) {
  const { width, height, pixelThreshold = 1, shadowMapSize = 2048, reflectionScale = 0.5 } = options;
  const started = performance.now(), timings = {}, errors = [];
  const lap = async (name, work) => { const t = performance.now(); const r = await work(); timings[name] = Math.round(performance.now() - t); return r; };
  let state = 'starting', loss = null, disposing = false;
  const fail = message => { errors.push(message); options.onError?.(message); };

  const { renderer, backend } = await lap('initMs', () => startRenderer({
    ...options, onError: fail,
    onLost: info => { if (disposing || state === 'lost') return; state = 'lost'; loss = info; errors.push(`device lost: ${info.reason}`); options.onLost?.(info); },
  }));

  const software = backend.adapter?.isFallbackAdapter === true || /swiftshader|llvmpipe/i.test(`${backend.adapter?.architecture} ${backend.adapter?.description}`);
  let sampling = null;
  const owned = { textures: [], geometries: new Set(), materials: null, atmosphere: null, water: null, sun: null };
  const dispose = () => {
    if (state === 'disposed') return;
    disposing = true; state = 'disposed';
    owned.instanced?.();
    owned.water?.dispose(); owned.atmosphere?.dispose(); owned.sun?.dispose();
    for (const g of owned.geometries) g.dispose();
    for (const m of owned.materials?.values() ?? []) m.dispose();
    for (const t of owned.textures) { t.dispose(); t.image?.close?.(); }
    renderer.dispose();
  };

  try {
    const scene = new Scene();
    const file = role => {
      const found = [];
      for (const a of pkg.assets.values()) for (const f of a.files.values()) if (f.role === role) found.push([a, f]);
      return found;
    };

    const sun = owned.sun = createSun({ mapSize: shadowMapSize });

    // Materials
    const snowy = new Set(); // assets whose snow comes from their own map
    // One table of landscape materials, and at most one of structure surfaces, told apart by surfaceIndex.
    const tables = file('material-table').map(([asset, table]) => ({ asset, json: pkg.json(table.bytes), folder: table.path.slice(0, table.path.lastIndexOf('/') + 1) }));
    const ofSurfaces = t => t.json.materials?.some?.(m => m.surfaceIndex !== undefined) ?? false;
    const [landscape, ...extra] = tables.filter(t => !ofSurfaces(t)), [surfaceSet, ...more] = tables.filter(ofSurfaces);
    if (!landscape || extra.length || more.length) throw new Error(`Expected one material table and at most one surface table, found ${tables.length}`);
    const { asset: materialAsset, folder } = landscape;
    const specs = normalizeMaterials(landscape.json);
    const noise = createNoiseTexture(), waves = createWaveTexture();
    const stones = createCellTexture(), flakes = createCellTexture({ cells: 9, seed: 23, tilt: 0.45, dish: -0.55, edge: 0.7, rim: 0.12 });
    owned.textures.push(noise, waves, stones, flakes);
    await lap('texturesMs', async () => {
      // CPU rasterisers pay for every anisotropic tap; hardware barely does.
      const anisotropy = options.anisotropy ?? (software ? 4 : 8);
      stones.anisotropy = flakes.anisotropy = anisotropy;
      sampling = { anisotropy };
      const maps = new Map();
      for (const [name, spec] of specs) {
        const set = {};
        for (const [key, path] of Object.entries(spec.maps)) {
          const f = materialAsset.files.get(folder + path);
          if (!f) throw new Error(`Material map ${path} is not in ${materialAsset.descriptor.assetId}`);
          set[key] = await createTexture(f.bytes, key === 'baseColor', `${name}/${key}`, anisotropy);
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
        snowField = await createSnowField(map, read(map), read(map.ground), anisotropy);
        owned.textures.push(snowField.snow, snowField.ground);
        snowy.add(a.descriptor.assetId);
      }
      owned.materials = createMaterials(specs, maps, { noise, stones, flakes, structures, snowField }, { shadowPosition: shadowReceiver(sun.shadow) });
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

    const instances = pkg.scene.instances.map(instance => {
      const levels = parts.get(instance.node);
      if (!levels) throw new Error(`Instance ${instance.id}: unknown node ${instance.node}`);
      const matrix = new Matrix4().fromArray(instance.matrix);
      if (!instance.matrix.every(Number.isFinite) || Math.abs(matrix.determinant()) < 1e-9) throw new Error(`Instance ${instance.id}: invalid matrix`);
      const box = new Box3();
      for (const { meshes } of levels.values()) for (const m of meshes) {
        m.geometry.computeBoundingBox();
        box.union(m.geometry.boundingBox.clone().applyMatrix4(new Matrix4().multiplyMatrices(matrix, m.matrixWorld)));
      }
      return { instance, levels, matrix, box, scale: matrix.getMaxScaleOnAxis() };
    });
    const bounds = instances.reduce((b, i) => b.union(i.box), new Box3());

    const atmosphere = owned.atmosphere = createAtmosphere(noise);
    scene.backgroundNode = atmosphere.background;
    scene.fogNode = atmosphere.haze;
    sun.shadow.casters = bounds;
    scene.add(sun);
    const water = owned.water = createWater(atmosphere, noise, waves, { reflectionScale });
    scene.add(water.surface);

    const camera = new PerspectiveCamera(), shadowView = new Matrix4();
    sun.shadow.fitTo = camera;
    let frame = null, current = { camera: null, profile: null, lods: [], light: null };

    let drawn = new Group();
    scene.add(drawn);
    owned.instanced = () => drawn.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    /** One mesh per geometry in use; repeated parts such as floes become one instanced draw. */
    const placeLods = lods => {
      const uses = new Map();
      instances.forEach(({ levels, matrix }, i) => {
        for (const source of levels.get(lods[i].lod).meshes) {
          if (!uses.has(source)) uses.set(source, []);
          uses.get(source).push(new Matrix4().multiplyMatrices(matrix, source.matrixWorld));
        }
      });
      scene.remove(drawn);
      owned.instanced();
      drawn = new Group();
      for (const [source, matrices] of uses) {
        const mesh = matrices.length === 1 ? new Mesh(source.geometry, source.material) : new InstancedMesh(source.geometry, source.material, matrices.length);
        if (mesh.isInstancedMesh) matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
        else { mesh.matrixAutoUpdate = false; mesh.matrix.copy(matrices[0]); }
        mesh.castShadow = mesh.receiveShadow = true;
        drawn.add(mesh);
      }
      scene.add(drawn);
    };

    /** Picks every instance's level for a camera by its descriptor policy. Same camera and viewport, same answer. */
    const chooseLods = spec => instances.map(({ instance, levels, box, scale }) => {
      const distance = distanceToBox(spec.position, box.min.toArray(), box.max.toArray());
      const choice = chooseLevel(instance.lodPolicy, [...levels].map(([lod, l]) => ({ lod, geometricErrorMetres: l.error * scale })),
        { distance, verticalFovDegrees: spec.verticalFovDegrees, viewportHeight: height * (options.dpr ?? 1), pixelThreshold });
      if (!levels.has(choice.lod)) throw new Error(`Instance ${instance.id}: no lod${choice.lod}`);
      return { id: instance.id, node: instance.node, ...choice, distanceMetres: Math.round(distance * 100) / 100 };
    });

    const runtime = {
      renderer, scene, camera, backend,
      get state() { return state; }, get loss() { return loss; }, get errors() { return [...errors]; },
      cameras: pkg.scene.cameras.map(c => c.id), profiles: pkg.scene.lightingProfiles.map(p => p.id),
      /** Selects a frozen camera and a lighting profile from the descriptor. */
      select(cameraId, profileId) {
        const spec = pkg.scene.cameras.find(c => c.id === cameraId), raw = pkg.scene.lightingProfiles.find(p => p.id === profileId);
        if (!spec) throw new Error(`Unknown camera ${cameraId}`);
        if (!raw) throw new Error(`Unknown lighting profile ${profileId}`);
        const profile = normalizeLighting(raw);
        camera.fov = spec.verticalFovDegrees; camera.aspect = width / height; camera.near = spec.near; camera.far = spec.far;
        camera.position.fromArray(spec.position); camera.up.set(0, 1, 0); camera.lookAt(new Vector3().fromArray(spec.target));
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        const light = atmosphere.apply(profile);
        // An unlit sun would still cost four cascades.
        sun.position.fromArray(light.direction); sun.updateMatrixWorld();
        sun.intensity = light.sunLux * light.exposure; sun.color.setRGB(...profile.sun.color);
        sun.castShadow = light.sunLux > 0;
        const lamps = owned.materials.get(STRUCTURE_MATERIAL)?.userData.exposure;
        if (lamps) lamps.value = light.exposure;
        scene.environment = atmosphere.environment(renderer);
        const lods = chooseLods(spec);
        placeLods(lods);
        water.bakeHeights(renderer, scene, camera, bounds, {
          structures: drawn.children.filter(m => m.material.name === STRUCTURE_MATERIAL),
          afloat: drawn.children.filter(isAfloat), solid: drawn.children.filter(m => m.material.name !== STRUCTURE_MATERIAL && !isAfloat(m)),
        });
        shadowView.elements[0] = NaN; // new light, new maps
        current = { camera: spec, profile, lods, light };
      },
      render(timeSeconds = 0) {
        if (state === 'lost' || state === 'disposed') throw new BackendError(`runtime-${state}`, 'cannot render');
        water.setTime(timeSeconds);
        // Shadow maps are redrawn only when the view or the light changed; the scene itself is static.
        if (!shadowView.equals(camera.matrixWorld)) { shadowView.copy(camera.matrixWorld); sun.shadow.needsUpdate = true; }
        syncDepthMode(renderer, camera);
        water.renderReflection(renderer, scene, camera);
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        // three resets these counters with its own frame loop, so read them now. Shadow passes are included.
        const { drawCalls, triangles } = renderer.info.render, { geometries, textures } = renderer.info.memory;
        frame = { drawCalls, triangles, geometries, textures };
      },
      /** Compiles pipelines, draws, and waits for the GPU. Only then is the runtime ready. */
      async ready(cameraId, profileId, timeSeconds = 0) {
        await lap('setupMs', async () => { this.select(cameraId, profileId); await gpuIdle(renderer); });
        syncDepthMode(renderer, camera);
        sun.shadow.needsUpdate = true;
        await lap('compileMs', () => renderer.compileAsync(scene, camera));
        await lap('firstFrameMs', async () => { this.render(timeSeconds); await gpuIdle(renderer); });
        // The first frame creates the reflection and shadow resources; the second is the one to capture.
        await lap('frameMs', async () => { this.render(timeSeconds); await gpuIdle(renderer); });
        if (state === 'lost') throw new BackendError('device-lost', loss.reason);
        if (errors.length) throw new BackendError('gpu-error', errors.join('; '));
        if (!(frame.drawCalls > 0 && frame.triangles > 0)) throw new BackendError('empty-frame', 'nothing was drawn');
        state = 'ready';
        timings.totalMs = Math.round(performance.now() - started);
      },
      report() {
        return {
          state, backend, camera: current.camera, lighting: current.profile && { ...current.profile, exposure: current.light.exposure, skyHorizontalLux: current.light.skyHorizontalLux.map(Math.round) },
          lod: { method: 'scene descriptor policy per instance; projected error only where there is none', pixelThreshold, summary: summarizeLods(current.lods), instances: current.lods },
          reflection: { method: 'planar mirror pass', size: [water.reflectionTarget.width, water.reflectionTarget.height] },
          shadows: { method: 'fitted cascades', cascades: 4, mapSize: shadowMapSize },
          sampling, software, viewport: { width, height, dpr: options.dpr ?? 1 }, timingsMs: { ...timings }, frame,
          errors: [...errors],
        };
      },
      dispose,
    };
    return runtime;
  } catch (e) { dispose(); throw e; }
}
