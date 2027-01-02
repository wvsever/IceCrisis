// The isolated scene: verified package in, rendered fixed-camera frames and a receipt out.
import { Box3, Group, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Scene, SpotLight, Vector3 } from 'three/webgpu';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';
import { BackendError, gpuIdle, startRenderer } from './backend.js';
import { normalizeLighting, exposureFromEv100 } from './lighting.js';
import { readContent } from './content.js';
import { chooseReviewLevel, distanceToBox, summarizeLods, TERRAIN_REVIEW_MAX_ERROR_PIXELS, reviewLodChoice } from './lod.js';
import { createNoiseTexture, createWaveTexture } from './noise.js';
import { STRUCTURE_MATERIAL } from './structure.js';
import { createSun, shadowReceiver } from './shadows.js';
import { createAtmosphere } from './sky.js';
import { createWater } from './water.js';
import { planPhotographicLights, planLocalShadows, LOCAL_SHADOW_LIMIT } from './yard-lights.js';
import { validateWaterOpticalProfile } from './water-optics.js';
import { validateShoreFoamProfile } from './shore-foam.js';
import { validateReflectionProfile } from './water-reflection.js';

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

/**
 * Creates the runtime for a package returned by loadScenePackage().
 * options: canvas, width, height, dpr, mode, pixelThreshold, anisotropy (default 8, or 4 on a software adapter), shadowMapSize, reflectionScale, waterOpticalProfile, shoreFoamProfile, reflectionProfile, cloudModel, auroraModel, onLost, onError.
 */
export async function createRuntime(pkg, options) {
  const { width, height, pixelThreshold = 1, shadowMapSize = 2048, reflectionScale = 0.5, waterOpticalProfile = 'legacy', shoreFoamProfile = 'legacy', reflectionProfile = 'legacy', cloudModel = 'projected', auroraModel = 'off' } = options;
  if (!['off', 'curtain'].includes(auroraModel)) throw new BackendError('invalid-aurora-model', auroraModel);
  if (!['projected', 'volume'].includes(cloudModel)) throw new BackendError('invalid-cloud-model', cloudModel);
  validateShoreFoamProfile(shoreFoamProfile);
  validateReflectionProfile(reflectionProfile);
  validateWaterOpticalProfile(waterOpticalProfile);
  const started = performance.now(), timings = {}, errors = [];
  const lap = async (name, work) => { const t = performance.now(); const r = await work(); timings[name] = Math.round(performance.now() - t); return r; };
  let state = 'starting', loss = null, disposing = false;
  const fail = message => { errors.push(message); options.onError?.(message); };

  const { renderer, backend } = await lap('initMs', () => startRenderer({
    ...options, onError: fail,
    onLost: info => { if (disposing || state === 'lost') return; state = 'lost'; loss = info; errors.push(`device lost: ${info.reason}`); options.onLost?.(info); },
  }));

  const software = backend.adapter?.isFallbackAdapter === true || /swiftshader|llvmpipe/i.test(`${backend.adapter?.architecture} ${backend.adapter?.description}`);
  // CPU rasterisers pay for every anisotropic tap; hardware barely does.
  const sampling = { anisotropy: options.anisotropy ?? (software ? 4 : 8) };
  const owned = { textures: [], geometries: new Set(), materials: null, atmosphere: null, water: null, sun: null };
  const dispose = () => {
    if (state === 'disposed') return;
    disposing = true; state = 'disposed';
    owned.instanced?.();
    owned.clearYardLights?.();
    owned.water?.dispose(); owned.atmosphere?.dispose(); owned.sun?.dispose();
    for (const g of owned.geometries) g.dispose();
    for (const m of owned.materials?.values() ?? []) m.dispose();
    for (const t of owned.textures) { t.dispose(); t.image?.close?.(); }
    renderer.dispose();
  };

  try {
    if (auroraModel === 'curtain' && backend.actual !== 'webgpu') throw new BackendError('aurora-model-backend', 'curtain requires actual WebGPU');
    if (cloudModel === 'volume' && backend.actual !== 'webgpu') throw new BackendError('cloud-model-backend', 'volume requires actual WebGPU');
    const scene = new Scene();
    const sun = owned.sun = createSun({ mapSize: shadowMapSize });
    const yardLights = new Group(); scene.add(yardLights);
    let yardPlan = [], localShadowPlan = [];
    owned.clearYardLights = () => {
      for (const child of [...yardLights.children]) { yardLights.remove(child); if (child.isLight) child.dispose(); }
    };
    const selectYardLights = (profile, spec) => {
      owned.clearYardLights();
      yardPlan = planPhotographicLights(pkg.scene.instances, profile.sky.model, exposureFromEv100(profile.lampExposureEv100));
      localShadowPlan = planLocalShadows(yardPlan, spec.target);
      const shadows = new Map(localShadowPlan.map(s => [s.id, s]));
      for (const item of yardPlan) {
        const lamp = new SpotLight(0xffffff, item.intensity, item.range, item.angle, item.penumbra, 2);
        lamp.name = `photographic-${item.id}`;
        lamp.color.setRGB(...item.color); lamp.position.fromArray(item.position); lamp.target.position.fromArray(item.target);
        const shadow = shadows.get(item.id);
        lamp.castShadow = Boolean(shadow);
        if (shadow) {
          lamp.shadow.mapSize.set(shadow.mapSize, shadow.mapSize);
          lamp.shadow.camera.near = shadow.near; lamp.shadow.camera.far = shadow.far;
          lamp.shadow.camera.updateProjectionMatrix();
          lamp.shadow.normalBias = shadow.normalBias; lamp.shadow.radius = shadow.radius;
          lamp.shadow.autoUpdate = false; lamp.shadow.needsUpdate = true;
        }
        yardLights.add(lamp, lamp.target);
      }
    };

    const noise = createNoiseTexture(), waves = createWaveTexture();
    owned.textures.push(noise, waves);
    const parts = await readContent(pkg, owned, { lap, noise, anisotropy: sampling.anisotropy, ring: options.ring, shadowPosition: shadowReceiver(sun.shadow) });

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

    const atmosphere = owned.atmosphere = createAtmosphere(noise, { cloudModel, auroraModel, renderer });
    scene.backgroundNode = atmosphere.background;
    scene.fogNode = atmosphere.haze;
    sun.shadow.casters = bounds;
    scene.add(sun);
    const water = owned.water = createWater(atmosphere, noise, waves, { reflectionScale, opticalProfile: waterOpticalProfile, shoreFoamProfile, reflectionProfile });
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
    const chooseLods = spec => {
      if (options.reviewLod && instances.filter(({instance}) => instance.id === options.reviewLod.instance).length !== 1) throw Error('review-lod instance must exist exactly once');
      return instances.map(({ instance, levels, box, scale }) => {
      const distance = distanceToBox(spec.position, box.min.toArray(), box.max.toArray());
      const errors = [...levels].map(([lod, l]) => ({ lod, geometricErrorMetres: l.error * scale }));
      const view = { distance, verticalFovDegrees: spec.verticalFovDegrees, viewportHeight: height * (options.dpr ?? 1), pixelThreshold };
      const choice = reviewLodChoice(options.reviewLod, instance.id, errors, view, chooseReviewLevel(instance.assetId, instance.lodPolicy, errors, view));
      if (!levels.has(choice.lod)) throw new Error(`Instance ${instance.id}: no lod${choice.lod}`);
      return { id: instance.id, node: instance.node, ...choice, distanceMetres: Math.round(distance * 100) / 100 };
    }); };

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
        if (auroraModel === 'curtain' && (profile.sky.model !== 'night' || profile.sun.elevationDegrees > -12)) throw new Error('Aurora curtains require a polar-night profile with sun elevation at most -12 degrees');
        camera.fov = spec.verticalFovDegrees; camera.aspect = width / height; camera.near = spec.near; camera.far = spec.far;
        camera.position.fromArray(spec.position); camera.up.set(0, 1, 0); camera.lookAt(new Vector3().fromArray(spec.target));
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        sun.shadow.subjectDistance = Math.hypot(...spec.position.map((v, i) => v - spec.target[i]));
        const light = atmosphere.apply(profile);
        // An unlit sun would still cost four cascades.
        sun.position.fromArray(light.direction); sun.updateMatrixWorld();
        sun.intensity = light.sunLux * light.exposure; sun.color.setRGB(...profile.sun.color);
        sun.castShadow = light.sunLux > 0;
        sun.shadow.receiverScale.value = sun.castShadow ? 1 : 0;
        const lamps = owned.materials.get(STRUCTURE_MATERIAL)?.userData.exposure;
        // Only the standalone photographic viewer uses this optional lamp exposure bracket.
        if (lamps) lamps.value = exposureFromEv100(profile.lampExposureEv100);
        // Height baking hides structures; remove old local lights before that pass.
        owned.clearYardLights();
        atmosphere.setCloudOrigin(camera.position);
        scene.environment = atmosphere.environment(renderer);
        const lods = chooseLods(spec);
        placeLods(lods);
        water.bakeHeights(renderer, scene, camera, bounds, {
          structures: drawn.children.filter(m => m.material.name === STRUCTURE_MATERIAL),
          afloat: drawn.children.filter(isAfloat), solid: drawn.children.filter(m => m.material.name !== STRUCTURE_MATERIAL && !isAfloat(m)),
        });
        // Allocate local shadows only after all structures are visible again.
        selectYardLights(profile, spec);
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
        // Shadow maps, heights and the mirror are drawn before the scene within the same frame, so the first one is complete.
        await lap('frameMs', async () => { this.render(timeSeconds); await gpuIdle(renderer); });
        if (state === 'lost') throw new BackendError('device-lost', loss.reason);
        if (errors.length) throw new BackendError('gpu-error', errors.join('; '));
        if (!(frame.drawCalls > 0 && frame.triangles > 0)) throw new BackendError('empty-frame', 'nothing was drawn');
        state = 'ready';
        timings.totalMs = Math.round(performance.now() - started);
      },
      report() {
        return {
          state, backend, waterOpticalProfile, shoreFoamProfile, reflectionProfile, cloudModel, auroraModel, camera: current.camera, lighting: current.profile && { ...current.profile, exposure: current.light.exposure, lampExposure: exposureFromEv100(current.profile.lampExposureEv100), sunLux: current.light.sunLux, skyHorizontalLux: current.light.skyHorizontalLux.map(v => Number(v.toPrecision(6))) },
          lod: { reviewOverride: options.reviewLod ?? null, method: 'scene descriptor policy per instance; terrain review refines by actual screen-space error', pixelThreshold, terrainReviewMaxErrorPixels: TERRAIN_REVIEW_MAX_ERROR_PIXELS, summary: summarizeLods(current.lods), instances: current.lods },
          localFixtures: { method: 'photographic spotlights with bounded local shadow maps', castShadows: localShadowPlan.length > 0,
            shadowBudget: LOCAL_SHADOW_LIMIT, shadowMaps: localShadowPlan, lights: yardPlan },
          reflection: { method: 'planar mirror pass', size: [water.reflectionTarget.width, water.reflectionTarget.height] },
          shadows: { method: 'fitted cascades', cascades: 4, mapSize: shadowMapSize,
            subjectDistanceMetres: sun.shadow.subjectDistance, splitDistancesMetres: sun.shadow.splitDistances,
            texelMetres: sun.shadow.texelMetres.value.toArray() },
          sampling, software, viewport: { width, height, dpr: options.dpr ?? 1 }, timingsMs: { ...timings }, frame,
          errors: [...errors],
        };
      },
      dispose,
    };
    return runtime;
  } catch (e) { dispose(); throw e; }
}
