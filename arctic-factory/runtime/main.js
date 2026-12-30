// Isolated test page. ?camera=ID&profile=ID[&mode=auto|forceWebGPU|webgl2][&package=/package/][&time=0][&threshold=1][&anisotropy=8]
import { createRuntime, loadScenePackage } from './src/index.js';

const query = new URLSearchParams(location.search), status = document.getElementById('status');
const receipt = window.__afReceipt = { schemaVersion: 1, commit: import.meta.env.VITE_AF_COMMIT || null, state: 'loading', backend: null, errors: [] };
const note = message => { receipt.errors.push(String(message)); };
addEventListener('error', e => note(e.message));
addEventListener('unhandledrejection', e => note(e.reason?.message ?? e.reason));

let runtime = null, pkg = null;
async function start() {
  const canvas = document.createElement('canvas');
  canvas.id = 'view'; document.getElementById('view').replaceWith(canvas);
  runtime = await createRuntime(pkg, {
    canvas, width: innerWidth, height: innerHeight, dpr: devicePixelRatio, mode: query.get('mode') ?? 'auto',
    pixelThreshold: Number(query.get('threshold') ?? 1),
    anisotropy: query.has('anisotropy') ? Number(query.get('anisotropy')) : undefined,
    onLost: info => { receipt.state = 'lost'; status.textContent = `Graphics device lost (${info.reason}). Reload the page.`; },
  });
  receipt.backend = runtime.backend;
  const time = Number(query.get('time') ?? 0);
  await runtime.ready(query.get('camera') ?? runtime.cameras[0], query.get('profile') ?? runtime.profiles[0], time);
  Object.assign(receipt, runtime.report(), { package: pkg.receipt, timeSeconds: time });
  status.textContent = '';
}
try {
  const t = performance.now();
  pkg = await loadScenePackage(query.get('package') ?? '/package/', { buildKind: 'isolated' });
  receipt.packageLoadMs = Math.round(performance.now() - t);
  await start();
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
