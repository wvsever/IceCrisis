// Isolated test page. ?camera=ID&profile=ID[&mode=auto|forceWebGPU|webgl2][&package=/package/][&time=0][&threshold=1][&anisotropy=8][&water-optical-profile=legacy|clear|fjord|harbour][&shore-foam-profile=legacy|coastal][&cloud-model=projected|volume][&aurora-model=off|curtain][&reflection-profile=legacy|confidence][&sea-state=legacy|calm|moderate|storm]
import { createRuntime, loadScenePackage } from './src/index.js';
import { parseReviewLod } from './src/lod.js';

const query = new URLSearchParams(location.search), status = document.getElementById('status');
const receipt = window.__afReceipt = { schemaVersion: 1, commit: import.meta.env.VITE_AF_COMMIT || null, state: 'loading', backend: null, errors: [] };
const note = message => { receipt.errors.push(String(message)); };
addEventListener('error', e => note(e.message));
addEventListener('unhandledrejection', e => note(e.reason?.message ?? e.reason));

let runtime = null, pkg = null;
let captureSequence = 0;

async function draw(camera, profile, time) {
  const previousErrors = [...receipt.errors];
  await runtime.ready(camera, profile, time);
  const report = runtime.report();
  // Retain errors reported outside the runtime as well as GPU diagnostics.
  const errors = [...new Set([...previousErrors, ...receipt.errors, ...report.errors])];
  Object.assign(receipt, report, { errors, package: pkg.receipt, timeSeconds: time, captureSequence: ++captureSequence });
  status.textContent = '';
}

// Only the local, isolated capture page exposes this data-only camera switch.
// Mark loading synchronously so the caller cannot mistake the previous frame for a new one.
function nextCapture(camera, profile) {
  if (receipt.state !== 'ready' || runtime.state !== 'ready') throw new Error('capture runtime is not ready');
  receipt.state = 'loading';
  void draw(camera, profile, Number(query.get('time') ?? 0)).catch(e => {
    note(e.message);
    receipt.state = runtime.state === 'lost' ? 'lost' : 'failed';
    receipt.failure = e.code ?? 'error';
    status.textContent = `This view could not render.\n${e.message}`;
  });
}
async function start() {
  const canvas = document.createElement('canvas');
  canvas.id = 'view'; document.getElementById('view').replaceWith(canvas);
  runtime = await createRuntime(pkg, {
    canvas, width: innerWidth, height: innerHeight, dpr: devicePixelRatio, mode: query.get('mode') ?? 'auto',
    pixelThreshold: Number(query.get('threshold') ?? 1),
    reviewLod: parseReviewLod(query.get('review-lod')),
    waterOpticalProfile: query.get('water-optical-profile') ?? 'legacy',
    shoreFoamProfile: query.get('shore-foam-profile') ?? 'legacy',
    reflectionProfile: query.get('reflection-profile') ?? 'legacy',
    seaState: query.get('sea-state') ?? 'legacy',
    cloudModel: query.get('cloud-model') ?? 'projected',
    auroraModel: query.get('aurora-model') ?? 'off',
    anisotropy: query.has('anisotropy') ? Number(query.get('anisotropy')) : undefined,
    onLost: info => { receipt.state = 'lost'; status.textContent = `Graphics device lost (${info.reason}). Reload the page.`; },
  });
  receipt.backend = runtime.backend;
  const time = Number(query.get('time') ?? 0);
  await draw(query.get('camera') ?? runtime.cameras[0], query.get('profile') ?? runtime.profiles[0], time);
}
try {
  const t = performance.now();
  pkg = await loadScenePackage(query.get('package') ?? '/package/', { buildKind: 'isolated' });
  receipt.packageLoadMs = Math.round(performance.now() - t);
  await start();
  window.__afCaptureNext = nextCapture;
  window.__afTest = {
    loseDevice: () => runtime.backend.actual === 'webgpu' ? runtime.renderer.backend.device.destroy() : runtime.renderer.backend.gl.getExtension('WEBGL_lose_context').loseContext(),
    device: () => runtime.renderer.backend.device,
    state: () => runtime.state,
    render: () => runtime.render(0),
    memory: () => ({ ...runtime.renderer.info.memory }),
    restart: async () => { runtime.dispose(); receipt.errors = []; await start(); return runtime.state; },
    dispose: () => { runtime.dispose(); return runtime.state; },
  };
} catch (e) {
  note(e.message); receipt.state = 'failed'; receipt.failure = e.code ?? 'error';
  receipt.stack = e.stack; receipt.timingsMs = runtime?.report().timingsMs;
  status.textContent = `This scene could not start.\n${e.message}`;
}
