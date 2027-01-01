import { REVISION, type Camera, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { GraphicsBackend, GraphicsDiagnostics, GraphicsPhase, SceneRenderer } from './graphics';
import { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { PendingReadings } from './pending-readings';
import { observedBackend } from '../../../../../arctic-engine/gpu/capabilities.ts';
import { webglDevice } from './webgl-device';
import { nativeTextureLimit } from './startup-requirements';
import { classifyDeviceLoss, type DeviceLoss } from './recovery-lifecycle';

export type WebGPUOpenFailure = 'insecure-context' | 'api-unavailable' | 'fallback' | 'initialization-failed' | 'timed-out' | 'device-lost' | 'adapter-unavailable' | 'device-requirements';
export type WebGPUOpen = { status: 'ready'; session: WebGPUGraphics } | { status: WebGPUOpenFailure };

/** A single renderer owns its device and canvas. `open` never passes a fallback renderer off as WebGPU; `openWebGL` asks for WebGL 2 by name. */
export class WebGPUGraphics implements SceneRenderer {
  private phase: GraphicsPhase = 'ready';
  private computeService?: NativeCompute;
  private lostDevice: DeviceLoss | null = null;
  /** What the device still has to hand over before it may be destroyed. */
  readonly readings = new PendingReadings();
  get loss(): DeviceLoss | null { return this.lostDevice && { ...this.lostDevice }; }
  onChange?: (phase: GraphicsPhase) => void;

  private constructor(readonly nodes: WebGPURenderer, readonly device: GPUDevice,
    private native: { instance: GPU; adapter: GPUAdapter } | null, private readonly backend: GraphicsBackend = 'webgpu') {
    this.canvas.tabIndex = -1;
    this.canvas.setAttribute('aria-label', 'Game view');
    void device.lost.then(info => {
      if (this.phase !== 'ready') return;
      this.lostDevice = classifyDeviceLoss(info);
      this.phase = 'lost';
      this.computeService?.invalidate();
      this.onChange?.('lost');
    });
  }

  get canvas() { return this.nodes.domElement; }
  /** Allocation-free lifecycle checks for the render loop. Diagnostics are for reporting. */
  get lifecyclePhase(): GraphicsPhase { return this.phase; }
  get activeBackend(): GraphicsBackend { return this.backend; }
  get diagnostics(): GraphicsDiagnostics {
    const info = this.native?.adapter.info;
    return { backend: this.backend, phase: this.phase, rendererIdentity: {
      threeRevision: REVISION,
      ...(info ? { adapter: { vendor: info.vendor, architecture: info.architecture, device: info.device,
        description: info.description, isFallbackAdapter: typeof info.isFallbackAdapter === 'boolean' ? info.isFallbackAdapter : null } } : {}),
      device: { features: Array.from(this.device.features).sort(), maxTextureDimension2D: this.device.limits.maxTextureDimension2D,
        maxBindGroups: this.device.limits.maxBindGroups },
    } };
  }

  /** Detached until the caller explicitly attaches it. A cancelled attempt never transfers ownership. */
  static async open(signal: AbortSignal, requiredTextureDimension?: number): Promise<WebGPUOpen> {
    if (signal.aborted) return { status: 'timed-out' };
    if (!globalThis.isSecureContext) return { status: 'insecure-context' };
    if (!('gpu' in navigator) || !navigator.gpu) return { status: 'api-unavailable' };
    let renderer: WebGPURenderer | undefined;
    let ownedDevice: GPUDevice | undefined;
    let initialized = false, transferred = false;
    try {
      const { WebGPURenderer } = await import('three/webgpu');
      if (signal.aborted) return { status: 'timed-out' };
      // Retain the native instance and adapter for the entire session, not just
      // the initial frame. Chromium software WebGPU can otherwise lose the
      // instance during asynchronous scene/pipeline creation.
      const instance = navigator.gpu;
      const adapter = await instance.requestAdapter({ powerPreference: 'high-performance' });
      if (signal.aborted) return { status: 'timed-out' };
      if (!adapter) return { status: requiredTextureDimension === undefined ? 'initialization-failed' : 'adapter-unavailable' };
      const requiredLimits = requiredTextureDimension === undefined ? undefined : nativeTextureLimit(adapter, requiredTextureDimension);
      if (requiredTextureDimension !== undefined && !requiredLimits) return { status: 'device-requirements' };
      // Lets the game see how long a picture takes the graphics card. Without it everything is drawn at full sharpness.
      ownedDevice = await adapter.requestDevice({ requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
        ...(requiredLimits ? { requiredLimits } : {}) });
      if (signal.aborted) return { status: 'timed-out' };
      renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance', device: ownedDevice });
      await renderer.init();
      initialized = true;
      if (signal.aborted) return { status: 'timed-out' };
      if (observedBackend(renderer.backend) !== 'webgpu') return { status: 'fallback' };
      const device = deviceOf(renderer);
      if (device !== ownedDevice) return { status: 'initialization-failed' };
      const session = new WebGPUGraphics(renderer, ownedDevice, { instance, adapter });
      // Observe an already-resolved device loss before handing ownership over.
      await Promise.resolve();
      if (session.lifecyclePhase !== 'ready') return { status: 'device-lost' };
      if (signal.aborted) return { status: 'timed-out' };
      transferred = true;
      return { status: 'ready', session };
    } catch {
      return { status: signal.aborted ? 'timed-out' : 'initialization-failed' };
    } finally {
      if (!transferred) {
        const attached = renderer && deviceOf(renderer) === ownedDevice;
        try { if (renderer) release(renderer, initialized); }
        finally { if (!attached) ownedDevice?.destroy(); }
      }
    }
  }

  /** The same scene on WebGL 2, for browsers without WebGPU. It has no compute passes. */
  static async openWebGL(signal?: AbortSignal): Promise<WebGPUOpen> {
    let renderer: WebGPURenderer | undefined, initialized = false;
    try {
      const { WebGPURenderer } = await import('three/webgpu');
      signal?.throwIfAborted();
      renderer = new WebGPURenderer({ antialias: false, forceWebGL: true, powerPreference: 'high-performance' });
      await renderer.init();
      initialized = true;
      signal?.throwIfAborted();
      if (observedBackend(renderer.backend) !== 'webgl2') throw Error('No WebGL 2');
      return { status: 'ready', session: new WebGPUGraphics(renderer, webglDevice(renderer), null, 'webgl2') };
    } catch {
      if (renderer) release(renderer, initialized);
      return { status: signal?.aborted ? 'timed-out' : 'initialization-failed' };
    }
  }

  /** One shared budget per admitted session; consumers must coordinate before allocation. */
  computeArchitecture(budgetBytes: number): NativeCompute | undefined {
    if (this.backend !== 'webgpu') return undefined;
    if (this.phase !== 'ready') throw new Error('Graphics session is ' + this.phase);
    if (this.computeService && this.computeService.snapshot().limit !== budgetBytes)
      throw new Error('Compute budget already configured for this session');
    return this.computeService ??= new NativeCompute(this.nodes, this.device, budgetBytes);
  }

  resize(width: number, height: number, density: number) {
    if (this.phase !== 'ready') return;
    this.nodes.setPixelRatio(density);
    this.nodes.setSize(width, height, false);
  }

  render(scene: Scene, camera: Camera) {
    if (this.phase === 'ready') this.nodes.render(scene, camera);
  }

  /** Replace only a lost session. The caller must first dispose its own scene resources. */
  async replaceLost(signal: AbortSignal): Promise<WebGPUOpen> {
    if (this.phase !== 'lost') throw new Error('WebGPU replacement requires a lost session');
    this.dispose();
    return WebGPUGraphics.open(signal);
  }

  /** Bound explicit game startup; never silently select another backend. */
  static async openForGame(milliseconds = 15000, requiredTextureDimension?: number): Promise<WebGPUOpen> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<WebGPUOpen>(resolve => {
        timer = setTimeout(() => { controller.abort(); resolve({ status: 'timed-out' }); }, milliseconds);
      });
      const opened = WebGPUGraphics.open(controller.signal, requiredTextureDimension).then(result => {
        if (controller.signal.aborted && result.status === 'ready') {
          result.session.dispose();
          return { status: 'timed-out' } as const;
        }
        return result;
      }).catch((): WebGPUOpen => ({ status: 'initialization-failed' }));
      return await Promise.race([opened, timeout]);
    } finally { clearTimeout(timer); }
  }

  /** Loss is terminal for this instance. A replacement must initialize and rebuild its resources. */
  dispose() {
    if (this.phase === 'disposed') return;
    this.phase = 'disposed';
    this.onChange = undefined;
    try { this.computeService?.dispose(); }
    finally { try { release(this.nodes, true, this.readings); }
      finally { if (this.native) this.native = null; } }
  }
}

function deviceOf(renderer: WebGPURenderer): GPUDevice | undefined {
  return (renderer.backend as unknown as { device?: GPUDevice }).device;
}

function release(renderer: WebGPURenderer, initialized: boolean, readings?: PendingReadings) {
  const device = deviceOf(renderer);
  const gl = initialized && observedBackend(renderer.backend) === 'webgl2'
    ? renderer.domElement.getContext('webgl2') : null;
  try { renderer.dispose(); }
  finally {
    try {
      if (readings) readings.settle(() => device?.destroy());
      else device?.destroy();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } finally { renderer.domElement.remove(); }
  }
}
