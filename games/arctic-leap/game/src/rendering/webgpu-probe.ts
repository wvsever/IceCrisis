import type { RenderTarget as ThreeRenderTarget, Texture } from 'three';
import { WebGPUGraphics } from './webgpu-graphics';
import { observedBackend } from './shaders/capabilities';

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
  return observedBackend(backend) === 'webgpu'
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

/** Use the shared strict session and its owned device, never another adapter. */
async function runWebGPU(signal: AbortSignal): Promise<ProbeResult> {
  const opened = await WebGPUGraphics.open(signal);
  if (opened.status !== 'ready') return opened;
  const { session } = opened, { nodes: renderer, device } = session;
  const { MeshBasicNodeMaterial, Mesh, PlaneGeometry, Scene,
    OrthographicCamera, RenderTarget } = await import('three/webgpu').catch(error => {
      session.dispose();
      throw error;
    });
  let geometry: InstanceType<typeof PlaneGeometry> | undefined;
  let material: InstanceType<typeof MeshBasicNodeMaterial> | undefined;
  let target: ThreeRenderTarget<Texture> | undefined;
  let validationScope = false;
  const lost = () => session.diagnostics.phase === 'lost';
  try {
    if (signal.aborted) return { status: 'timed-out' };
    if (lost()) return { status: 'device-lost' };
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
    const scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 2;
    geometry = new PlaneGeometry(2, 2);
    material = new MeshBasicNodeMaterial({ color: 0xff0000 });
    // 64 RGBA8 pixels form a full 256-byte WebGPU-aligned readback row.
    target = new RenderTarget<Texture>(64, 4);
    scene.add(new Mesh(geometry, material));
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(target);
    await renderer.compileAsync(scene, camera);
    if (signal.aborted) return { status: 'timed-out' };
    if (lost()) return { status: 'device-lost' };
    session.render(scene, camera);
    const row = await renderer.readRenderTargetPixelsAsync(target, 0, 2, 64, 1);
    const pixel = Array.from(row).slice(128, 132);
    const error = await device.popErrorScope();
    validationScope = false;
    if (lost()) return { status: 'device-lost' };
    if (signal.aborted) return { status: 'timed-out' };
    if (error || classifyBackend(renderer.backend).status !== 'webgpu-initialized' || row.length !== 256 || !isRedWitness(pixel)) {
      return { status: 'frame-failed' };
    }
    return { status: 'webgpu-frame-verified', pixel, capabilities };
  } catch {
    return { status: lost() ? 'device-lost' : 'frame-failed' };
  } finally {
    if (validationScope) void device.popErrorScope().catch(() => {});
    try {
      try { renderer.setRenderTarget(null); }
      finally {
        try { target?.dispose(); }
        finally {
          try { geometry?.dispose(); }
          finally { material?.dispose(); }
        }
      }
    } finally { session.dispose(); }
  }
}

/** Only an opt-in diagnostic. A verified synthetic frame is not gameplay qualification. */
export async function probeWebGPU(): Promise<ProbeResult> {
  if (!globalThis.isSecureContext) return { status: 'insecure-context' };
  if (!('gpu' in navigator) || !navigator.gpu) return { status: 'api-unavailable' };
  return boundedProbe(runWebGPU, 8000);
}
