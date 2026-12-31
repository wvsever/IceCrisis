import type { PerspectiveCamera } from 'three';
import type { Bear, GameState, JumpPrediction } from '../simulation/simulation';
import type { SceneView } from './scene';
import { meetsDeviceRequirements } from './backend-selection';
import type { GraphicsBackend } from './graphics';
import { initializeNativeEnvironment } from './native-environment-startup';
import { WebGPUGraphics, type WebGPUOpen } from './webgpu-graphics';

export interface RecoveryFrame {
  state: GameState;
  previous: Bear;
  alpha: number;
  jump: JumpPrediction | null;
  camera: PerspectiveCamera;
  now: number;
  stride?: number;
  width: number;
  height: number;
  density: number;
}

export type RecoveryView = Pick<SceneView, 'canvas' | 'nodePresentedFrames' | 'resize' | 'render'>;

/** A separate asset/scene owner for a single attempt. The caller must implement
 * rollback for a throwing constructor, unpublished assets and completed scenes.
 * Source resources may be shared with the live scene only through a lease of
 * the session's asset library (see ownRecoverySceneSource). */
export interface RecoverySceneSource<S extends RecoveryView> {
  construct(container: HTMLElement, graphics: WebGPUGraphics): S;
  dispose(scene?: S): void;
}

export interface RecoverySceneRequest<S extends RecoveryView> {
  oldDevice: GPUDevice;
  oldCanvas: HTMLCanvasElement;
  /** The replacement draws with the same kind of graphics. */
  backend: GraphicsBackend;
  shadowSize: number;
  frame: RecoveryFrame;
  acquire(signal: AbortSignal): Promise<RecoverySceneSource<S>>;
  restore?(scene: S): void;
}

export interface PreparedRecoveryScene<S extends RecoveryView> {
  readonly scene: S;
  readonly graphics: WebGPUGraphics;
  dispose(): void;
}

interface PreparationDependencies {
  open(signal: AbortSignal, backend: GraphicsBackend): Promise<WebGPUOpen>;
  staging(): HTMLElement;
}

const defaults: PreparationDependencies = {
  open: (signal, backend) => backend === 'webgl2' ? WebGPUGraphics.openWebGL(signal) : WebGPUGraphics.open(signal),
  staging: () => document.createElement('div'),
};

/** Clone only presentation inputs, never the active simulation or camera owner.
 * The replacement's first picture is reconstructed at the frozen tick. */
export function freezeRecoveryFrame(frame: RecoveryFrame): RecoveryFrame {
  return { ...frame, state: structuredClone(frame.state), previous: structuredClone(frame.previous),
    jump: structuredClone(frame.jump), camera: frame.camera.clone() };
}

/** A resolved render promise by itself does not prove a picture was presented:
 * NodePresentation may return early on loss. Require a completed presentation
 * and a clean native validation scope before transferring the scene. */
export async function verifyRecoveryFrame(scene: RecoveryView, graphics: WebGPUGraphics,
  frame: RecoveryFrame, signal: AbortSignal): Promise<void> {
  const device = graphics.device;
  const ready = () => graphics.diagnostics.phase === 'ready';
  signal.throwIfAborted();
  if (!ready()) throw Error('replacement device lost before first frame');
  const before = scene.nodePresentedFrames ?? 0;
  device.pushErrorScope('validation');
  try {
    scene.resize(frame.width, frame.height, frame.density);
    await scene.render(frame.state, frame.previous, frame.alpha, frame.jump, frame.camera, 0, frame.now, frame.stride);
  } finally {
    const validation = await device.popErrorScope();
    if (validation) throw Error('replacement frame validation: ' + validation.message);
  }
  signal.throwIfAborted();
  if (!ready()) throw Error('replacement device lost during first frame');
  if ((scene.nodePresentedFrames ?? 0) <= before) throw Error('replacement did not present a frame');
}

/** Prepare a strict native replacement, outside the active DOM and without
 * mutating authoritative state. Intended as RecoveryLifecycle.prepare.
 * Abort destroys the candidate's device to interrupt native work; preparation
 * retains ownership until in-flight construction/render operations settle.
 * The lifecycle must not start another attempt after an incident timeout. */
export async function prepareRecoveryScene<S extends RecoveryView>(request: RecoverySceneRequest<S>,
  signal: AbortSignal, deps: PreparationDependencies = defaults): Promise<PreparedRecoveryScene<S>> {
  signal.throwIfAborted();
  const frame = freezeRecoveryFrame(request.frame);
  const opened = await deps.open(signal, request.backend);
  if (opened.status !== 'ready') throw Error('replacement open: ' + opened.status);
  const graphics = opened.session;
  // A faulty opener must not transfer or destroy the old owner's device/canvas.
  if (graphics.device === request.oldDevice || graphics.canvas === request.oldCanvas) {
    throw Error('replacement reused the previous graphics owner');
  }
  let source: RecoverySceneSource<S> | undefined;
  let scene: S | undefined;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    try { source?.dispose(scene); } finally { graphics.dispose(); }
  };
  const interrupt = () => { graphics.device.destroy(); };
  signal.addEventListener('abort', interrupt, { once: true });
  let transferred = false;
  try {
    signal.throwIfAborted();
    if (graphics.diagnostics.backend !== request.backend || graphics.diagnostics.phase !== 'ready' ||
        graphics.canvas.isConnected || !meetsDeviceRequirements(graphics.device, request.shadowSize)) {
      throw Error('replacement device or canvas failed admission');
    }
    source = await request.acquire(signal);
    signal.throwIfAborted();
    const owner = source;
    const staging = deps.staging();
    if (staging.isConnected) throw Error('replacement staging must be detached');
    await initializeNativeEnvironment(graphics.device, () => {
      scene = owner.construct(staging, graphics);
    }, () => graphics.diagnostics.phase === 'ready');
    if (!scene || scene.canvas !== graphics.canvas || scene.canvas.parentElement !== staging || scene.canvas.isConnected) {
      throw Error('replacement scene did not retain its detached canvas');
    }
    signal.throwIfAborted();
    request.restore?.(scene);
    await verifyRecoveryFrame(scene, graphics, frame, signal);
    signal.throwIfAborted();
    if (scene.canvas.isConnected || scene.canvas.parentElement !== staging) throw Error('replacement canvas escaped staging');
    transferred = true;
    return { scene, graphics, dispose };
  } finally {
    signal.removeEventListener('abort', interrupt);
    if (!transferred) dispose();
  }
}
