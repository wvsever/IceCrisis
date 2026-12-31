import { AR01_TEST, AR01_WITNESS, validAr01Receipt } from './ar01-receipt-contract.mjs';
import { validPlayableParity } from './playable-parity-contract.mjs';
import { validCoreWitness } from './core-witness-contract.mjs';
import { validPlayableLoss } from './playable-loss-contract.mjs';
import { validLiveRecovery } from './live-recovery-contract.mjs';
import { validLiveScene } from './live-scene-contract.mjs';
import { PB09_TEST, PB09_WITNESS, validPb09Receipt } from './pb09-receipt-contract.mjs';

// Explicit inventory of merged, mandatory witnesses. Additional tests may run,
// but deleting, filtering or skipping an inventoried test cannot pass the lane.
const requirement = (file, title, witnesses) => ({ file, title, witnesses });
export function requiredProbes(suite, backend) {
  if (!['webgpu', 'webgl2'].includes(backend)) throw Error('Unknown requested backend: ' + backend);
  if (suite === 'tsl-fixtures') return [
    requirement('ar09-rigid-depth.spec.ts', 'AR-09 rigid motion reprojects actual native depth attachment', [
      { name: 'ar09-rigid-depth-witness', actual: 'webgpu', status: 'rendered' },
    ]),
    requirement('ar09-temporal-reprojection.spec.ts', 'AR-09 static reprojection executes on actual native WebGPU', [
      { name: 'ar09-static-reprojection-witness', actual: 'webgpu', status: 'rendered' },
    ]),
    ...['webgl2', 'webgpu'].map(api => requirement('shader-foundation.spec.ts', 'GPU-02 shared TSL graph on actual ' + api, [
      { name: 'shader-backend-witness', actual: api, status: 'rendered' },
      { name: 'shader-normal-graph-witness', actual: api },
    ])),
    ...['webgl', 'webgpu'].map(api => requirement('fur-node-skin.spec.ts', 'synthetic node base coat: ' + api, [
      { name: 'backend-status', actual: api, status: 'ready' },
      { name: 'synthetic-node-coat-measurements', actual: api, array: true },
    ])),
    ...['webgl', 'webgpu'].map(api => requirement('fur-node-lock.spec.ts', 'synthetic node fur lock and shadow: ' + api, [
      { name: 'backend-status', actual: api, status: 'ready' },
      { name: 'synthetic-lock-measurements', actual: api, array: true },
    ])),
  ];
  if (suite !== 'capability') throw Error('Unknown suite: ' + suite);
  return [
    ...(backend === 'webgpu' ? [requirement('native-compute.spec.mjs', AR01_TEST, [{ name: AR01_WITNESS, bound: true, ar01: true }])] : []),
    requirement('capability.spec.mjs', 'actual software graphics API, shader compilation, pipeline and readback', [{ name: 'capability', actual: backend, status: 'verified', bound: true, core: true }]),
    requirement('capability.spec.mjs', 'built game reports observed canvas backend and retains local-only startup', [{ name: 'game-startup', bound: true, gameStartup: true, core: true }]),
    requirement('negative-paths.spec.mjs', 'backend rejects invalid shader input and remains usable', [{ name: 'negative-shader-paths', actual: backend, bound: true, core: true }]),
    requirement('negative-paths.spec.mjs', 'built CSP blocks external connections and scripts, permits local fetch', [{ name: 'csp-negative-paths', bound: true, core: true }]),
    requirement('negative-paths.spec.mjs', 'non-trustworthy HTTP origin does not expose WebGPU', [{ name: 'insecure-context', bound: true, core: true }]),
    requirement('gpu01-playable.spec.mjs', 'GPU-01 explicit playable WebGPU uses the real shared game loop', [{ name: 'gpu01-playable', bound: true, playable: true }]),
    ...(backend === 'webgpu' ? [requirement('gpu10-playable-parity.spec.mjs', 'GPU-10 actual playable backends consume identical short gameplay tape', [{ name: 'gpu10-playable-parity', replayParity: true }])] : []),
    ...(backend === 'webgpu' ? [requirement('playable-device-loss.spec.mjs', 'WG-09 actual gameplay device loss freezes state and permits a fresh native session', [{ name: 'playable-device-loss', bound: true, playableLoss: true }])] : []),
    requirement('gpu01-session.spec.mjs', 'GPU-01 built game probe verifies a real Three frame without switching gameplay', [{ name: 'gpu01-frame-probe', bound: true, gpu01: 'frame' }]),
    requirement('wg02-live-recovery.spec.mjs', 'WG-02 live gameplay device loss preserves the paused game and replaces the canvas', [{ name: 'wg02-live-recovery', bound: true, liveRecovery: true }]),
    requirement('gpu01-session.spec.mjs', 'GPU-01 recovers a lost WebGPU session and verifies a fresh frame', [{ name: 'gpu01-device-recovery', bound: true, gpu01: 'recovery' }]),
    requirement('ocean-wave.spec.mjs', 'GPU-04 actual-backend ocean node draws change with presentation time and quality', [{ name: 'ocean-wave.json', artifact: true, bound: true, ocean: true }]),
    requirement('ice-material.spec.mjs', 'GPU-05 actual-backend material fixture and authored floe comparison', [{ name: 'ice-material.json', artifact: true, bound: true, ice: true }]),
    requirement('node-composition.spec.mjs', 'GPU-01 composes canonical models, node ocean, snow and daylight on actual backend', [{ name: 'node-composition.json', artifact: true, bound: true, composition: true }]),
    ...(backend === 'webgpu' ? [requirement('node-composition.spec.mjs', 'WG-05 native reflection coverage fades smoothly to sky outside the captured image', [{ name: 'wg05-reflection-edge', bound: true, reflectionEdge: true }])] : []),
    requirement('effects-runtime.spec.mjs', 'GPU-07 all pooled effect passes render on the actual requested backend', [
      { name: 'effects-runtime-witness', bound: true, effects: true },
    ]),
    requirement('far-berg-node.spec.mjs', 'distant iceberg node material renders all quality variants on requested backend', [
      { name: 'backend-status', actual: backend, status: 'ready' },
      { name: 'far-berg-evidence', bound: true, farBerg: true },
    ]),
    requirement('daylight-lighting.spec.mjs', 'GPU-06 daylight and numeric cloud transmission on actual requested backend', [
      { name: 'gpu06-lighting-witness', actual: backend, status: 'verified', bound: true, daylight: true },
    ]),
    requirement('wg04-playable-night.spec.mjs', 'WG-04 actual playable polar night on the requested backend', [{ name: 'wg04-playable-night', actual: backend, bound: true, playableNight: true }]),
    requirement('live-scene.spec.mjs', 'WG-04 polar night of the live node scene looks like the WebGL game at every quality', [{ name: 'wg04-live-night', bound: true, liveScene: 'night' }]),
    requirement('live-scene.spec.mjs', 'WG-03 live node scene goes through every light in fresh sessions and comes back to the same picture', [{ name: 'wg03-live-lights', bound: true, liveScene: 'lights' }]),
    requirement('node-night-sky.spec.mjs', 'VQ-07 node night sky responds to explicit time and celestial visibility', [
      { name: 'vq07-night-evidence', bound: true, night: true },
    ]),
    requirement('scenery-node.spec.mjs', 'painted panorama and near-iceberg slush render on the actual requested backend', [
      { name: 'backend-status', actual: backend, status: 'ready' },
      { name: 'scenery-node-evidence', bound: true, scenery: true },
    ]),
    requirement('pack-node.spec.mjs', 'native pack ice retains near and far instance selection on actual backend', [
      { name: 'backend-status', actual: backend, status: 'ready' },
      { name: 'pack-node-evidence', bound: true, pack: true },
    ]),
    requirement('pb09-registered.spec.mjs', PB09_TEST, [{ name: PB09_WITNESS, bound: true, actual: backend, pb09: true }]),
    requirement('brash-spatial.spec.mjs', 'spatial brash node material renders on actual requested backend', [
      { name: 'backend-status', actual: backend, status: 'ready' },
      { name: 'brash-evidence', bound: true, brash: true },
    ]),
  ];
}

function matches(w, value, head, backend) {
  if (!value || typeof value !== 'object') return false;
  if (w.ar01) return validAr01Receipt(value, head, backend);
  if (w.replayParity) return validPlayableParity(value, head);
  if (w.array) return Array.isArray(value) && value.length > 0 && value.every(v => v?.actual === w.actual);
  if (Array.isArray(value)) return false;
  if (w.bound && (value.head !== head || (value.requested !== backend && !w.brash && !w.farBerg))) return false;
  if (w.actual && value.actual !== w.actual) return false;
  if (w.status && value.status !== w.status) return false;
  if (w.playableNight) return value.status === 'playable-night' && value.light === 'aurora'
    && value.quality === 'low' && value.seed === 123
    && value.before?.backend === backend && value.before.phase === 'ready'
    && value.after?.backend === backend && value.after.phase === 'ready'
    && (backend !== 'webgpu' || [value.before, value.after].every(g => g.gpuFailure === null && g.gpuFramesCompleted > 0))
    && value.draws > 0 && value.triangles > 0
    && Number.isInteger(value.airborneTick) && value.airborneTick > 0
    && Number.isInteger(value.frozenTick) && value.frozenTick >= value.airborneTick
    && value.pausedTick === value.frozenTick && value.canvasRemoved === true
    && Array.isArray(value.errors) && value.errors.length === 0
    && Array.isArray(value.external) && value.external.length === 0;
  if (w.playableLoss) return validPlayableLoss(value, head);
  if (w.liveScene) return validLiveScene(value, head, backend, w.liveScene);
  if (w.liveRecovery) return validLiveRecovery(value, head, backend);
  if (w.core && !validCoreWitness(w.name, value, backend)) return false;
  if (w.gameStartup) return ['backend-observed-startup-only', 'fallback-observed-not-qualified'].includes(value.status)
    && ['webgpu', 'webgl2'].includes(value.actual) && value.sessions?.length === 2
    && value.sessions.every(api => api === value.actual)
    && (backend === 'webgpu' || value.actual === 'webgl2')
    && value.status === (value.actual === backend ? 'backend-observed-startup-only' : 'fallback-observed-not-qualified');
  if (w.playable) {
    if (backend === 'webgl2') return value.status === 'explicit-webgpu-rejected' && value.actual === null;
    const c = value.compositor;
    return value.status === 'playable-vertical-slice' && value.actual === 'webgpu'
      && c?.actual === 'webgpu' && c.validation === null && c.loss === null
      && c.total > 0 && c.red / c.total >= 0.99
      && [value.before, value.finalGraphics].every(g => g?.backend === 'webgpu' && g.phase === 'ready'
        && g.gpuFailure === null && g.gpuFramesCompleted > 0 && g.nodePresentedFrames >= g.gpuFramesCompleted)
      && value.finalGraphics.gpuFramesCompleted >= value.before.gpuFramesCompleted
      && Number.isInteger(value.aimedTick) && Number.isInteger(value.airborneTick) && Number.isInteger(value.frozen)
      && value.airborneTick >= value.aimedTick && value.frozen >= value.airborneTick
      && value.report?.passes?.main?.calls > 0 && value.report.passes.main.triangles > 0
      && Array.isArray(value.errors) && value.errors.length === 0;
  }
  if (w.gpu01) {
    const reports = w.gpu01 === 'frame' ? value.results : [value.report];
    return Array.isArray(reports) && reports.length === (w.gpu01 === 'frame' ? 2 : 1)
      && reports.every(r => r?.backend === 'webgl2' && r.phase === 'ready'
        && (backend === 'webgpu'
          ? r.probe?.status === (w.gpu01 === 'frame' ? 'webgpu-frame-verified' : 'webgpu-recovery-verified')
          : ['api-unavailable', 'fallback', 'initialization-failed'].includes(r.probe?.status)));
  }
  if (w.ocean) return value.status?.actual === backend && value.status.status === 'ready'
    && value.measurements?.length > 0 && value.measurements.every(m => m.actual === backend);
  if (w.ice) return value.status?.actual === backend && value.status.status === 'ready'
    && value.measurements?.length > 0 && value.measurements.every(m => m.actual === backend)
    && value.navigations === 1 && value.fixtureDelivery === 'prebuilt-static-preview'
    && Array.isArray(value.errors) && value.errors.length === 0
    && Array.isArray(value.external) && value.external.length === 0;
  if (w.composition) return value.result?.actual === backend && value.result.status === 'rendered'
    && [value.result.first, value.result.second].every(frame => frame?.stateUnchanged === true
      && frame.draws > 0 && frame.triangles > 0 && frame.distinctColors > 16)
    && Array.isArray(value.errors) && value.errors.length === 0
    && Array.isArray(value.external) && value.external.length === 0
    && Array.isArray(value.result.errors) && value.result.errors.length === 0;
  if (w.reflectionEdge) {
    const r = value.result, s = r?.samples;
    if (r?.actual !== 'webgpu' || r.status !== 'rendered' ||
        JSON.stringify(r.widths) !== '[0.01,0.02]' ||
        !Array.isArray(r.errors) || r.errors.length || !Array.isArray(value.errors) || value.errors.length) return false;
    const zero = ['outsideLeft','leftEdge','outsideRight','outsideTop','outsideBottom','behind','atEye'];
    const high = ['leftInside','center'];
    const half = ['leftHalf','rightHalf','bottomHalf','topHalf'];
    const names = [...zero,...high,...half,'cornerHalf'];
    if (!names.every(n => Array.isArray(s?.[n]) && Number.isInteger(s[n][0]) && s[n][0] >= 0 && s[n][0] <= 255)) return false;
    const v = n => s[n][0];
    return zero.every(n => v(n) <= 2) && high.every(n => v(n) >= 250) &&
      half.every(n => v(n) > 30 && v(n) < 230 && Math.abs(v(n)-v('leftHalf')) <= 2) &&
      v('cornerHalf') > 0 && v('cornerHalf') < v('leftHalf');
  }
  if (w.effects) {
    const frames = value.frames;
    if (value.status?.actual !== backend || value.status.status !== 'ready' || value.status.seed !== 123 ||
        !Array.isArray(value.status.passes) || !['prints', 'foam', 'air', 'snowfall'].every(p => value.status.passes.includes(p)) ||
        !Array.isArray(frames) || !frames.length ||
        !Array.isArray(value.errors) || value.errors.length || !Array.isArray(value.external) || value.external.length) return false;
    if (!frames.every(f => f.actual === backend && Number.isFinite(f.time) && f.draws > 0 && f.changed > 0 &&
        Number.isInteger(f.hash) && f.hash >= 0 && f.hash <= 0xffffffff &&
        ['prints','foam','air'].every(p => Number.isInteger(f.alive?.[p]) && f.alive[p] >= 0))) return false;
    return ['prints','foam','air','snowfall','all'].every(p => frames.some(f => f.pass === p));
  }
  if (w.farBerg) return Array.isArray(value.frames) && value.frames.length >= 5 &&
    ['low','medium','high'].every(q => value.frames.some(f => f.quality === q)) &&
    value.frames.every(f => f.requested === backend && f.actual === backend && f.expectedTriangles > 0 &&
      f.submitted === f.expectedTriangles && f.draws > 0 && f.triangles >= f.submitted && f.distinctColors > 1);
  if (w.daylight) {
    const modes = ['combined','direct-only','environment-only','no-shadows','no-haze','no-layered-clouds','sunward'];
    const frames = value.frames;
    return Array.isArray(frames) && modes.every(mode => frames.some(f => f.mode === mode)) &&
      frames.every(f => f.actual === backend && f.draws > 0 && f.triangles > 0 &&
        f.readback?.distinctColors > 16 && (f.mode === 'combined' ? f.readback.changedPixels === 0 : f.readback.changedPixels > 0)) &&
      Array.isArray(value.samples) && value.samples.length === 3 &&
      value.samples.every(s => Number.isFinite(s.reference) && Array.isArray(s.pixel) && s.pixel.length === 4 &&
        s.pixel.every(p => Number.isInteger(p) && p >= 0 && p <= 255) &&
        Math.abs(s.pixel[0] - Math.round(s.reference * 255)) <= 2 && s.pixel[1] <= 2 && s.pixel[2] <= 2 && s.pixel[3] >= 253);
  }
  if (w.night) return Array.isArray(value.frames) && value.frames.length === 4 &&
    [[0,1],[0,0],[45,1],[0,1]].every(([t,s],i) => {
      const f = value.frames[i]; return f?.actual === backend && f.seconds === t && f.intensity === s && f.draws > 0;
    }) && Array.isArray(value.changedChannels) && value.changedChannels.length === 2 &&
    value.changedChannels.every(n => Number.isInteger(n) && n > 0);
  if (w.scenery || w.pack) {
    if (!Array.isArray(value.frames) || !Array.isArray(value.errors) || value.errors.length ||
        !Array.isArray(value.external) || value.external.length ||
        !value.frames.every(f => f.requested === backend && f.actual === backend && f.draws > 0 &&
          f.triangles > 0 && f.distinctColors > 1 && Number.isInteger(f.digest))) return false;
    if (w.scenery) {
      if (value.frames.length !== 10) return false;
      for (const [i,profile] of ['daylight','aurora'].entries()) {
        const f = value.frames.slice(i*5,i*5+5);
        if (![['baseline',0],['node',0],['slush',0],['slush',12],['slush',0]].every(([mode,time],j) =>
          f[j].profile === profile && f[j].mode === mode && f[j].time === time) ||
          f[0].digest !== f[1].digest || f[2].digest === f[1].digest || f[3].digest === f[2].digest ||
          f[4].digest !== f[2].digest) return false;
      }
      return value.frames[0].digest !== value.frames[5].digest;
    }
    const [a,b,c] = value.frames;
    return value.frames.length === 3 && a.yaw === 0 && b.yaw === Math.PI && c.yaw === 0 &&
      a.selected?.near === 2 && a.selected?.far === 1 && b.selected?.near === 1 && b.selected?.far === 0 &&
      c.selected?.near === a.selected.near && c.selected?.far === a.selected.far &&
      value.frames.every(f => f.submitted > 0 && f.submitted === f.selected?.triangles && f.triangles >= f.submitted) &&
      a.digest !== b.digest && a.digest === c.digest;
  }
  if (w.pb09) return validPb09Receipt(value, head, backend);
  if (w.brash) return value.frames?.length > 0 && value.frames.every(m => m.actual === backend);
  return true;
}

export function inspectRequired({ suite, backend, head, tests, artifacts = [] }) {
  const missing = [];
  if (!/^[0-9a-f]{40}$/.test(head ?? '')) missing.push({ reason: 'Missing exact checked-out head' });
  for (const { file, title, witnesses } of requiredProbes(suite, backend)) {
    const candidates = tests.filter(t => t.name.includes(file) && t.name.endsWith(' > ' + title));
    if (candidates.length !== 1) {
      missing.push({ file, title, reason: 'Expected one test, found ' + candidates.length });
      continue;
    }
    const test = candidates[0];
    if (test.outcome !== 'expected' || test.attempts.length !== 1 || test.attempts[0].status !== 'passed') {
      missing.push({ file, title, reason: 'Test did not pass exactly once' });
      continue;
    }
    for (const w of witnesses) {
      const records = (w.artifact ? artifacts : test.attempts[0].witnesses).filter(a => a.name === w.name);
      let valid = false;
      if (records.length === 1) {
        try { valid = matches(w, JSON.parse(records[0].body), head, backend); } catch { /* malformed evidence */ }
      }
      if (!valid) missing.push({ file, title, witness: w.name, reason: 'Missing, duplicate, malformed or mismatched witness' });
    }
  }
  return missing;
}
