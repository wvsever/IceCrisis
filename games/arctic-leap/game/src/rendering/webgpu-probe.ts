import type { RenderTarget as ThreeRenderTarget, Texture } from 'three';

/** Experimental isolated backend qualification, never selection of the playable scene. */
export type ProbeResult =
  | { status: 'not-requested' | 'insecure-context' | 'api-unavailable' | 'fallback' | 'initialization-failed' | 'timed-out' | 'frame-failed' | 'device-lost' }
  | { status: 'webgpu-initialized' }
  | { status: 'webgpu-frame-verified'; pixel: number[]; capabilities: ProbeCapabilities };

export interface ProbeCapabilities {
  features: string[];
  limits: { maxTextureDimension2D: number; maxBufferSize: number; maxBindGroups: number };
}

/** Three may initialize its WebGL backend successfully after a WebGPU failure. */
export function classifyBackend(backend: unknown): ProbeResult {
  return typeof backend === 'object' && backend !== null &&
    'isWebGPUBackend' in backend && backend.isWebGPUBackend === true
    ? { status: 'webgpu-initialized' } : { status: 'fallback' };
}

/** A clear or empty frame is not proof of a functioning Three.js drawing pipeline. */
export function isRedWitness(pixel: ArrayLike<number>): boolean {
  return pixel.length === 4 && pixel[0]! >= 240 && pixel[0]! <= 255 &&
    pixel[1]! >= 0 && pixel[1]! <= 15 && pixel[2]! >= 0 && pixel[2]! <= 15 &&
    pixel[3]! >= 240 && pixel[3]! <= 255;
}

/** Bound startup delay. Cancellation prevents late initialization from drawing; the
 * operation still owns cleanup of any resources obtained after the deadline. */
export async function boundedProbe(
  run: (signal: AbortSignal) => Promise<ProbeResult>, milliseconds: number,
): Promise<ProbeResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<ProbeResult>(resolve => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ status: 'timed-out' });
      }, milliseconds);
    });
    const operation = Promise.resolve().then(() => run(controller.signal))
      .catch((): ProbeResult => ({ status: 'initialization-failed' }));
    return await Promise.race([operation, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Actual Three renderer/device; do not make a second adapter or device request. */
async function runWebGPU(signal: AbortSignal): Promise<ProbeResult> {
  const { WebGPURenderer, MeshBasicNodeMaterial, Mesh, PlaneGeometry, Scene,
    OrthographicCamera, RenderTarget } = await import('three/webgpu');
  if (signal.aborted) return { status: 'timed-out' };
  const renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  let device: GPUDevice | undefined;
  let geometry: InstanceType<typeof PlaneGeometry> | undefined;
  let material: InstanceType<typeof MeshBasicNodeMaterial> | undefined;
  let target: ThreeRenderTarget<Texture> | undefined;
  let initialized = false, lost = false, validationScope = false;
  const backendDevice = () => (renderer.backend as unknown as { device?: GPUDevice }).device;
  try {
    await renderer.init();
    initialized = true;
    const observed = classifyBackend(renderer.backend);
    if (observed.status !== 'webgpu-initialized') return observed;
    device = backendDevice();
    if (!device) return { status: 'frame-failed' };
    void device.lost.then(() => { lost = true; });
    if (signal.aborted) return { status: 'timed-out' };
    const capabilities = {
      features: Array.from(device.features).sort(),
      limits: {
        maxTextureDimension2D: device.limits.maxTextureDimension2D,
        maxBufferSize: device.limits.maxBufferSize,
        maxBindGroups: device.limits.maxBindGroups,
      },
    };
    device.pushErrorScope('validation');
    validationScope = true;
    // Render into an owned target, not the visible game canvas or a screenshot.
    const scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 2;
    geometry = new PlaneGeometry(2, 2);
    material = new MeshBasicNodeMaterial({ color: 0xff0000 });
    target = new RenderTarget<Texture>(4, 4);
    scene.add(new Mesh(geometry, material));
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(target);
    await renderer.compileAsync(scene, camera);
    if (signal.aborted) return { status: 'timed-out' };
    renderer.render(scene, camera);
    const pixels = await renderer.readRenderTargetPixelsAsync(target, 2, 2, 1, 1);
    const error = await device.popErrorScope();
    validationScope = false;
    if (lost) return { status: 'device-lost' };
    if (signal.aborted) return { status: 'timed-out' };
    if (error || classifyBackend(renderer.backend).status !== 'webgpu-initialized' || !isRedWitness(pixels)) {
      return { status: 'frame-failed' };
    }
    return { status: 'webgpu-frame-verified', pixel: Array.from(pixels), capabilities };
  } catch {
    return { status: lost ? 'device-lost' : initialized ? 'frame-failed' : 'initialization-failed' };
  } finally {
    // Cleanup remains local to this isolated probe, even after the caller times out.
    if (validationScope && device) void device.popErrorScope().catch(() => {});
    const ownedDevice = device ?? backendDevice();
    const fallbackContext = initialized && classifyBackend(renderer.backend).status === 'fallback'
      ? renderer.domElement.getContext('webgl2') : null;
    try {
      try { renderer.setRenderTarget(null); }
      finally {
        try { target?.dispose(); }
        finally {
          try { geometry?.dispose(); }
          finally { material?.dispose(); }
        }
      }
    } finally {
      try { renderer.dispose(); }
      finally {
        try {
          ownedDevice?.destroy();
          fallbackContext?.getExtension('WEBGL_lose_context')?.loseContext();
        } finally { renderer.domElement.remove(); }
      }
    }
  }
}

/** Only an opt-in diagnostic. A verified synthetic frame is not gameplay qualification. */
export async function probeWebGPU(): Promise<ProbeResult> {
  if (!globalThis.isSecureContext) return { status: 'insecure-context' };
  if (!('gpu' in navigator) || !navigator.gpu) return { status: 'api-unavailable' };
  return boundedProbe(runWebGPU, 8000);
}
