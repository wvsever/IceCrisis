import type { RenderTarget as ThreeRenderTarget, Texture } from 'three';
import { WebGPUGraphics } from './webgpu-graphics';
import { observedBackend } from '../../../../../arctic-engine/gpu/capabilities.ts';
import { RecoveryLifecycle } from './recovery-lifecycle';

/** Experimental isolated backend qualification, never selection of the playable scene. */
export type ProbeResult =
  | { status: 'not-requested' | 'insecure-context' | 'api-unavailable' | 'fallback' | 'initialization-failed' | 'timed-out' | 'frame-failed' | 'device-lost' | 'adapter-unavailable' | 'device-requirements' }
  | { status: 'webgpu-initialized' }
  | { status: 'webgpu-frame-verified'; pixel: number[]; capabilities: ProbeCapabilities }
  | { status: 'webgpu-recovery-verified'; initial: number[]; replacement: number[]; loss: 'destroyed'; capabilities: ProbeCapabilities }
  | { status: 'recovery-failed'; stage: 'loss' | 'replacement' | 'replacement-frame' };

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

/** Build and release an independent witness scene on an owned session. */
async function witness(session: WebGPUGraphics, signal: AbortSignal): Promise<ProbeResult> {
  const { nodes: renderer, device } = session;
  const { MeshBasicNodeMaterial, Mesh, PlaneGeometry, Scene,
    OrthographicCamera, RenderTarget } = await import('three/webgpu');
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
    try { renderer.setRenderTarget(null); }
    finally {
      try { target?.dispose(); }
      finally {
        try { geometry?.dispose(); }
        finally { material?.dispose(); }
      }
    }
  }
}

function isDisposed(session: WebGPUGraphics): boolean {
  return session.diagnostics.phase === 'disposed';
}

/** Deliberate loss is confined to this opt-in detached diagnostic, never the active game. */
async function runWebGPU(signal: AbortSignal, recovery: boolean): Promise<ProbeResult> {
  const opened = await WebGPUGraphics.open(signal);
  if (opened.status !== 'ready') return opened;
  const { session } = opened;
  try {
    const initial = await witness(session, signal);
    if (!recovery || initial.status !== 'webgpu-frame-verified') return initial;
    if (signal.aborted) return { status: 'timed-out' };
    const previousDevice = session.device, previousCanvas = session.canvas;
    const loss = previousDevice.lost;
    previousDevice.destroy();
    const reason = (await loss).reason;
    if (signal.aborted) return { status: 'timed-out' };
    if (reason !== 'destroyed' || session.diagnostics.phase !== 'lost') {
      return { status: 'recovery-failed', stage: 'loss' };
    }
    if (session.loss?.reason !== 'destroyed') return { status: 'recovery-failed', stage: 'loss' };
    session.dispose();
    type Verified = Extract<ProbeResult, { status: 'webgpu-frame-verified' }>;
    type Candidate = { session: WebGPUGraphics; evidence: Verified; dispose(): void };
    const recoveryLifecycle = new RecoveryLifecycle<Candidate>();
    let accepted: Candidate | undefined;
    const stage = { value: 'replacement' as 'replacement' | 'replacement-frame' };
    const result = await recoveryLifecycle.recover(0, async attemptSignal => {
      stage.value = 'replacement';
      const next = await WebGPUGraphics.open(attemptSignal);
      if (next.status !== 'ready') throw Error(next.status);
      let transferred = false;
      try {
        if (next.session.device === previousDevice || next.session.canvas === previousCanvas ||
            previousCanvas.isConnected || !isDisposed(session)) throw Error('replacement ownership mismatch');
        stage.value = 'replacement-frame';
        const evidence = await witness(next.session, attemptSignal);
        if (evidence.status !== 'webgpu-frame-verified' || next.session.diagnostics.phase !== 'ready') throw Error(evidence.status);
        transferred = true;
        return { session: next.session, evidence, dispose: () => next.session.dispose() };
      } finally { if (!transferred) next.session.dispose(); }
    }, candidate => { accepted = candidate; }, { maxAttempts: 2, milliseconds: 15000, signal });
    if (result !== 'recovered' || !accepted) {
      return signal.aborted ? { status: 'timed-out' } : { status: 'recovery-failed', stage: stage.value };
    }
    try {
      if (signal.aborted) return { status: 'timed-out' };
      return { status: 'webgpu-recovery-verified', initial: initial.pixel, replacement: accepted.evidence.pixel,
        loss: 'destroyed', capabilities: accepted.evidence.capabilities };
    } finally { accepted.dispose(); }
  } finally { session.dispose(); }
}

/** Only an opt-in diagnostic. A verified synthetic frame is not gameplay qualification. */
export async function probeWebGPU(recovery = false): Promise<ProbeResult> {
  if (!globalThis.isSecureContext) return { status: 'insecure-context' };
  if (!('gpu' in navigator) || !navigator.gpu) return { status: 'api-unavailable' };
  return boundedProbe(signal => runWebGPU(signal, recovery), recovery ? 20000 : 8000);
}
