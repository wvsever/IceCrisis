import { Mesh, PerspectiveCamera, Scene } from 'three';
import { RenderTarget, WebGPURenderer } from 'three/webgpu';
import { Effects, EFFECTS } from '../../src/rendering/effects.ts';
import { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { createComputeSnowfall } from '../../src/rendering/effects/snowfall-compute.ts';
import { createComputeBursts } from '../../src/rendering/effects/burst-compute.ts';
import { createSpindrift } from '../../src/rendering/effects/spindrift-compute.ts';
import { spindriftRadius } from '../../src/rendering/effects/spindrift-support.ts';
import { createNodeEffectMaterials } from '../../src/rendering/effects/node-factory.ts';
import { DAYLIGHT } from '../../src/rendering/light.ts';
import { floePose, floeTop } from '../../src/simulation/course.ts';
import { createGame } from '../../src/simulation/simulation.ts';
import { generateCourse } from '../../src/world/generate.ts';

const requested = new URLSearchParams(location.search).get('backend');
const width = 480, height = 320, seed = 123;
const course = generateCourse(seed), { bear } = createGame(course);
const atTime = t => course.floes.map(f => floePose(f, t));
const start = floePose(course.floes[0], 1);
const at = { x: start.x, y: floeTop(course.floes[0]), z: start.z };
const water = { x: at.x + 0.65, y: 0, z: at.z };
const mouth = { x: at.x, y: at.y + 0.55, z: at.z + 0.25 };

async function initialize() {
  const renderer = new WebGPURenderer({ antialias: false, forceWebGL: requested === 'webgl2' });
  await renderer.init();
  const actual = renderer.backend.isWebGPUBackend ? 'webgpu' : renderer.backend.isWebGLBackend ? 'webgl2' : 'unknown';
  if (actual !== requested) { renderer.dispose(); throw Error('Requested ' + requested + ', initialized ' + actual); }
  const device = actual === 'webgpu' ? renderer.backend.device : undefined;
  if (actual === 'webgpu' && !device) throw Error('Missing renderer device');
  const gpuErrors = [];
  let loss;
  if (device) {
    device.lost.then(info => { loss = { reason: info.reason, message: info.message }; });
    device.addEventListener('uncapturederror', event => gpuErrors.push(event.error.message));
  }
  async function checked(operation) {
    if (device) device.pushErrorScope('validation');
    try {
      const result = await operation();
      if (device) await device.queue.onSubmittedWorkDone();
      return result;
    } finally {
      if (device) {
        const validation = await device.popErrorScope();
        if (validation) gpuErrors.push(validation.message);
      }
      if (loss || gpuErrors.length) throw Error(JSON.stringify({ loss, gpuErrors }));
    }
  }
  renderer.setPixelRatio(1);
  renderer.setSize(width, height);
  renderer.setClearColor(0x263e58);
  renderer.info.autoReset = false;
  const target = new RenderTarget(width, height);
  renderer.setRenderTarget(target);
  const capture = document.createElement('canvas');
  capture.id = 'effects-capture';
  capture.width = width; capture.height = height;
  const ctx = capture.getContext('2d');
  if (!ctx) throw Error('Missing capture context');
  document.body.append(capture);
  const scene = new Scene(), camera = new PerspectiveCamera(55, width / height, 0.1, 200);
  camera.position.set(at.x, at.y + 1.8, at.z + 3.2);
  camera.lookAt(at.x + 0.2, at.y + 0.25, at.z - 0.2);
  camera.coordinateSystem = renderer.coordinateSystem;
  camera.updateProjectionMatrix();
  const names = ['prints', 'foam', 'air', 'snowfall'];
  let effects, meshes, baseline, disposed = false, compute, computedSnowfall, computedBursts, drift;
  const release = () => {
    if (!effects) return;
    scene.remove(effects.group);
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    }
    effects.dispose();
    effects = undefined;
    meshes = [];
  };
  const make = () => {
    effects = new Effects(course, 'high', undefined, DAYLIGHT, createNodeEffectMaterials(undefined, computedSnowfall, computedBursts, drift));
    meshes = effects.group.children.filter(child => child instanceof Mesh);
    if (meshes.length !== names.length || meshes.some(mesh => !mesh.material.isNodeMaterial)) throw Error('Unexpected node effect passes');
    scene.add(effects.group);
  };
  const seedEvents = () => {
    effects.reset();
    effects.handle({ type: 'land', position: at, yaw: 0, floe: 0, speed: 5, inset: 1 }, 1);
    effects.handle({ type: 'splash', position: water, speed: 7 }, 1.2);
    effects.handle({ type: 'fish-out', position: water, fish: 0 }, 1.2);
  };
  const update = (t, phase = 0) => effects.update(t, atTime(t), at, 0, mouth, bear, phase);
  const pixels = async () => {
    renderer.info.reset();
    return checked(async () => {
      renderer.render(scene, camera);
      const draws = renderer.info.render.drawCalls, triangles = renderer.info.render.triangles;
      const bytes = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
      if (bytes.length !== width * height * 4) throw Error('Invalid readback');
      return { bytes: new Uint8Array(bytes), draws, triangles };
    });
  };
  make();
  effects.group.visible = false;
  baseline = (await pixels()).bytes;
  effects.group.visible = true;
  seedEvents();
  update(1.55);
  await checked(() => renderer.compileAsync(scene, camera));
  const frame = async (pass, time, phase = 0, fullCapacity = false) => {
    update(time, phase);
    const visibility = meshes.map(mesh => mesh.visible);
    const counts = meshes.map(mesh => mesh.geometry.instanceCount);
    const capacities = [effects.prints.capacity, effects.foam.capacity, effects.air.capacity, meshes[3].geometry.instanceCount];
    if (computedBursts) capacities.push(computedBursts.capacity);
    if (drift) capacities.push(drift.capacity);
    if (fullCapacity) meshes.forEach((mesh, i) => { mesh.geometry.instanceCount = capacities[i]; });
    const alive = { prints: effects.prints.alive(time), foam: effects.foam.alive(time), air: effects.air.alive(time) };
    for (let i = 0; i < meshes.length; i++) meshes[i].visible = visibility[i] && (pass === 'all' || pass === names[i]);
    try {
      const { bytes, draws, triangles } = await pixels();
      // Report actual CPU-side instance storage, not claimed GPU allocation.
      // The legacy alias and node origin refer to the same buffer.
      const instanceAttributeBytes = meshes.reduce((sum, mesh) => sum +
        [...new Set(Object.values(mesh.geometry.attributes))]
          .filter(attribute => attribute.isInstancedBufferAttribute)
          .reduce((n, attribute) => n + attribute.array.byteLength, 0), 0);
      let changed = 0, hash = 2166136261;
      for (let i = 0; i < bytes.length; i += 4) {
        if (bytes[i] !== baseline[i] || bytes[i+1] !== baseline[i+1] || bytes[i+2] !== baseline[i+2]) changed++;
        for (let j = 0; j < 4; j++) hash = Math.imul(hash ^ bytes[i+j], 16777619) >>> 0;
      }
      ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes), width, height), 0, 0);
      const submittedInstances = meshes.reduce((sum, mesh) => sum + (mesh.visible ? mesh.geometry.instanceCount : 0), 0);
      return { actual, pass, time, changed, hash, draws, triangles, alive, visible: visibility, fullCapacity, submittedInstances, instanceAttributeBytes, capacities, nativeSnowfall: computedSnowfall ? compute.snapshot() : null, ...(computedBursts ? { nativeBursts: computedBursts.snapshot() } : {}), ...(drift ? { nativeWeather: { severity: computedSnowfall.storm.value, capacity: drift.capacity, bytes: drift.bytes } } : {}) };
    } finally { meshes.forEach((mesh, i) => { mesh.visible = visibility[i]; mesh.geometry.instanceCount = counts[i]; }); }
  };
  window.drawEffects = frame;
  window.replayEffects = () => { seedEvents(); };
  window.seedLandingEffects = () => {
    effects.reset();
    effects.handle({ type: 'land', position: at, yaw: 0, floe: 0, speed: 5, inset: 1 }, 0.1);
  };
  window.seedBurstEffects = () => {
    effects.reset();
    for (let i = 0; i < 80; i++) {
      effects.handle({ type: 'fish-out', position: water, fish: 0 }, 0.1);
      effects.handle({ type: 'fish-in', position: water, fish: 0 }, 0.1);
    }
  };
  window.seedWetEffects = () => {
    effects.reset();
    effects.handle({ type: 'climb', position: at, yaw: 0, floe: 0 }, 5);
    effects.handle({ type: 'climbed', position: at, yaw: 0, floe: 0 }, 5);
    update(5);
  };
  window.recreateEffects = () => { release(); make(); seedEvents(); };
  window.enableComputeSnowfall = () => checked(async () => {
    if (!device || actual !== 'webgpu' || computedSnowfall) throw Error('Native snowfall requires a fresh WebGPU experiment');
    const capacity = EFFECTS.high.flakes;
    // Fixture-only exact storage ceiling, not a proposed hardware budget.
    compute = new NativeCompute(renderer, device, capacity * 16 + EFFECTS.high.air * 64 + 240 * 16);
    computedSnowfall = createComputeSnowfall(compute, capacity);
    release();
    make();
    seedEvents();
    update(1.55);
    await renderer.compileAsync(scene, camera);
    return compute.snapshot();
  });
  window.enableComputeBursts = () => checked(async () => {
    if (!device || actual !== 'webgpu' || !compute || computedBursts) throw Error('Native bursts require the admitted experimental session');
    computedBursts = createComputeBursts(compute, EFFECTS.high.air);
    release();
    names.push('native-burst');
    make();
    window.seedLandingEffects();
    update(0.25);
    await renderer.compileAsync(scene, camera);
    return compute.snapshot();
  });
  window.inspectNativeBursts = () => checked(async () => {
    if (!computedBursts) throw Error('Native burst experiment not enabled');
    const data = new Float32Array(await renderer.getArrayBufferAsync(computedBursts.storageAttribute));
    let occupied = 0;
    for (let i = 0; i < computedBursts.capacity; i++) if (data[i * 16 + 7] > 0) occupied++;
    return { occupied, finite: data.every(Number.isFinite), bytes: data.byteLength, allZero: data.every(v => v === 0) };
  });
  window.seedNativeSplash = (count = 1) => {
    effects.reset();
    for (let i = 0; i < count; i++)
      effects.handle({ type: 'splash', position: water, speed: 7 }, 0.1);
  };
  window.enableNativeWeather = () => checked(async () => {
    if (!device || !compute || !computedBursts || drift) throw Error('Native weather requires the admitted experimental session');
    drift = createSpindrift(compute, 240);
    release();
    names.push('spindrift');
    make();
    seedEvents();
    update(1.55);
    await renderer.compileAsync(scene, camera);
    return compute.snapshot();
  });
  window.setStormSeverity = severity => computedSnowfall.setStorm(severity);
  window.resetNativeWeather = () => effects.reset();
  window.inspectSpindrift = time => checked(async () => {
    const data = new Float32Array(await renderer.getArrayBufferAsync(drift.storageAttribute));
    const floe = course.floes[bear.floe], pose = floePose(floe, time), radius = spindriftRadius(floe.model);
    let active = 0, outside = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i+3] <= 0) continue;
      active++;
      if (Math.hypot(data[i] - pose.x, data[i+2] - pose.z) > radius + 0.0001 ||
          data[i+1] < floeTop(floe) + 0.0599 || data[i+1] > floeTop(floe) + 0.1801) outside++;
    }
    return { active, outside, finite: data.every(Number.isFinite), bytes: data.byteLength };
  });
  window.disposeEffects = () => {
    if (disposed) return;
    disposed = true;
    release();
    renderer.setRenderTarget(null);
    target.dispose();
    capture.remove();
    compute?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
  window.effectsStatus = { status: 'ready', actual, seed, passes: names };
}
initialize().catch(error => { window.effectsStatus = { status: 'failed', reason: String(error) }; });
