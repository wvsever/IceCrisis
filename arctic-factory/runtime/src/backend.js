// Renderer start-up, backend identification, readiness, loss and disposal.
import { AgXToneMapping, PCFShadowMap, REVISION, SRGBColorSpace, WebGPURenderer } from 'three/webgpu';

export class BackendError extends Error {
  constructor(code, message) { super(`${code}: ${message}`); this.name = 'BackendError'; this.code = code; }
}

/** Reads the backend from the object three created and its live context, never from the request. */
export function describeBackend(renderer) {
  const b = renderer.backend;
  if (b?.isWebGPUBackend === true && b.device && typeof b.device.createRenderPipeline === 'function') {
    const info = b.device.adapterInfo ?? {};
    return {
      actual: 'webgpu', compatibilityMode: b.compatibilityMode === true,
      adapter: { vendor: info.vendor ?? '', architecture: info.architecture ?? '', device: info.device ?? '', description: info.description ?? '', isFallbackAdapter: info.isFallbackAdapter ?? null },
      limits: { maxTextureDimension2D: b.device.limits.maxTextureDimension2D, maxSampledTexturesPerShaderStage: b.device.limits.maxSampledTexturesPerShaderStage },
    };
  }
  if (b?.isWebGLBackend === true && b.gl) {
    const gl = b.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { actual: 'webgl2', compatibilityMode: false, adapter: { vendor: gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR), description: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) }, limits: { maxTextureDimension2D: gl.getParameter(gl.MAX_TEXTURE_SIZE) } };
  }
  return { actual: 'unknown', adapter: null, limits: null };
}

/**
 * mode 'auto'         native WebGPU; three falls back to its own WebGL 2 backend when there is none.
 * mode 'forceWebGPU'  qualification: throws unless native WebGPU is what actually started.
 * mode 'webgl2'       compatibility check of the same renderer and TSL materials on WebGL 2.
 */
export async function startRenderer({ canvas, width, height, dpr = 1, mode = 'auto', antialias = true, onLost, onError }) {
  if (!['auto', 'forceWebGPU', 'webgl2'].includes(mode)) throw new BackendError('invalid-mode', mode);
  if (mode === 'forceWebGPU') {
    if (!globalThis.isSecureContext) throw new BackendError('insecure-context', 'WebGPU needs a secure context');
    if (!navigator.gpu) throw new BackendError('webgpu-unavailable', 'navigator.gpu is missing');
  }
  const renderer = new WebGPURenderer({ canvas, antialias, alpha: false, reversedDepthBuffer: true, forceWebGL: mode === 'webgl2', powerPreference: 'high-performance' });
  // A lost device or an uncaptured error must reach the receipt, not only the console.
  renderer.onDeviceLost = info => { renderer._isDeviceLost = true; onLost?.({ reason: info.reason ?? 'unknown', message: info.message ?? '' }); };
  renderer.onError = info => onError?.(`${info.api} ${info.type ?? 'error'}: ${info.message}`);
  try { await renderer.init(); }
  catch (e) { throw new BackendError('initialization-failed', e.message); }
  const backend = describeBackend(renderer);
  if (backend.actual === 'unknown' || (mode === 'forceWebGPU' && backend.actual !== 'webgpu')) {
    renderer.dispose();
    throw new BackendError('backend-refused', `required native WebGPU, ${backend.actual} started`);
  }
  // three ignores deliberate destruction; a runtime that still wants the device must not.
  if (backend.actual === 'webgpu') renderer.backend.device.lost.then(info => { if (info.reason === 'destroyed') onLost?.({ reason: 'destroyed', message: info.message }); });
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1; // lights are pre-exposed
  renderer.dithering = true; // wide sky gradients band in 8 bits
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  return { renderer, backend: { requested: mode, ...backend, rendererRevision: REVISION, reversedDepth: renderer.reversedDepthBuffer, toneMapping: 'AgX' } };
}

/** Resolves once the GPU has finished everything submitted so far. */
export async function gpuIdle(renderer) {
  const b = renderer.backend;
  if (b.isWebGPUBackend) await b.device.queue.onSubmittedWorkDone();
  else b.gl.finish();
}
