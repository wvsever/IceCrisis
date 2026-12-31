import { LinearSRGBColorSpace, NoToneMapping, PCFShadowMap, setConsoleFunction } from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { inOrder } from './order.ts';

export type Backend = 'webgpu' | 'webgl2';
export type Requested = 'auto' | Backend;
/** What was opened. Games, tests and captures all read this one. */
export interface Opened {
  /** What was really started, never what was asked for. */
  backend: Backend;
  requested: Requested;
  /** Why it is this backend. */
  reason: string;
  /** The graphics card, in the words of the browser. */
  gpu: string;
  /** What the device can do besides the usual. Only what is listed here may be used. */
  features: readonly string[];
  /** What it allows, for those limits that something here asks more of than the usual. Empty on WebGL 2. */
  limits: Readonly<Partial<Record<Limit, number>>>;
}
export interface Graphics extends Opened {
  renderer: WebGPURenderer;
  /** May be another element than the one that was given. */
  canvas: HTMLCanvasElement;
  /** Says why, when the graphics card goes away without `close`. */
  lost: Promise<string>;
  /** Calls `tell` each time that the graphics card refuses something, such as a shader, also for what it refused before. The renderer then leaves things out without a word. */
  faults(tell: (what: string) => void): void;
  /** Gives the graphics card back. That is not a loss. */
  close(): void;
}
/** Only what was opened, as plain data. */
export const describe = ({ backend, requested, reason, gpu, features, limits }: Opened): Opened => ({ backend, requested, reason, gpu, features, limits });
export interface GraphicsSettings {
  /** False when something else smooths the edges on WebGPU, such as a last pass: the canvas then needs no samples of its own. */ smooth?: boolean;
  /** The game puts only a finished picture on the canvas, with both backends: the canvas then has no samples and no depth. */ bare?: boolean;
  /** Sets up what WebGPU needs before the first picture, such as a last pass. When it throws, 'auto' goes on with WebGL 2. */ opened?(renderer: WebGPURenderer): void;
  /** A graphics card that does not answer within so many milliseconds is passed over. */ patience?: number;
  /** Whether WebGPU may be drawn in software. Usually only for who asks for WebGPU, as in a check. */ software?: boolean;
}

class Refusal extends Error {
  readonly reason: string;
  constructor(reason: string, cause?: unknown) { super(`Graphics: ${reason}`, { cause }); this.reason = reason; }
}
const real = (r: WebGPURenderer): Backend | null => { const b = r.backend as { isWebGPUBackend?: boolean; isWebGLBackend?: boolean }; return b.isWebGPUBackend ? 'webgpu' : b.isWebGLBackend ? 'webgl2' : null; };
/** A canvas keeps the kind of context it had first, so another kind needs a new element. */
function renew(canvas: HTMLCanvasElement) { const fresh = canvas.cloneNode(false) as HTMLCanvasElement; canvas.replaceWith(fresh); return fresh; }

type Started = Pick<Graphics, 'renderer' | 'gpu' | 'features' | 'limits' | 'lost' | 'faults' | 'close'>;

/** three.js has one place for its messages, whichever renderer they are about. */
const hearing = new Set<(what: string) => void>();
setConsoleFunction((type: 'log' | 'warn' | 'error', message: string, ...more: unknown[]) => { console[type](message, ...more); if (type === 'error' && /shader|pipeline|program/i.test(message)) for (const hear of hearing) hear(message); });

function finish(renderer: WebGPURenderer, card: Pick<Opened, 'gpu' | 'features' | 'limits'>, gone: Promise<string> | null, release: () => void): Started {
  // The materials or the last pass give finished colours (see film.ts), so the renderer has nothing left to do to them.
  renderer.toneMapping = NoToneMapping; renderer.outputColorSpace = LinearSRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; inOrder(renderer);
  let closed = false;
  const usual = renderer.onDeviceLost, lost = new Promise<string>((tell) => {
    const say = (why: string) => { if (!closed) tell(why); };
    renderer.onDeviceLost = (info) => { if (closed) return; usual.call(renderer, info); say(`${info.api}: ${info.message}`); };
    // The renderer keeps silent about a device that was destroyed, but if we did not do it, it is a loss all the same.
    void gone?.then(say);
  });
  // What was refused before anyone listened is kept, but not without end.
  const early: string[] = [], report = renderer.onError; let tell: ((what: string) => void) | null = null;
  const refused = (what: string) => { if (closed) return; if (tell) tell(what); else if (early.length < 20) early.push(what); };
  hearing.add(refused);
  renderer.onError = (info: unknown) => { const { api, type, message } = info as { api: string; type: string; message: string }; report.call(renderer, info as never); refused(`${api} ${type}: ${message}`); };
  return {
    renderer, ...card, lost, faults(to) { tell = to; early.splice(0).forEach(to); },
    close() { if (closed) return; closed = true; hearing.delete(refused); void renderer.dispose().catch(() => {}).then(release); },
  };
}

/** What the game and three.js can make use of. A device only has what was asked for, so all of it that is there is asked for. */
const EXTRAS = ['float32-filterable', 'float32-blendable', 'rg11b10ufloat-renderable', 'bgra8unorm-storage', 'texture-formats-tier1', 'shader-f16', 'subgroups', 'indirect-first-instance', 'texture-compression-bc', 'texture-compression-etc2', 'texture-compression-astc'];
const LIMITS = ['maxStorageBuffersPerShaderStage', 'maxStorageTexturesPerShaderStage', 'maxSampledTexturesPerShaderStage', 'maxStorageBufferBindingSize', 'maxBufferSize', 'maxTextureDimension2D', 'maxComputeWorkgroupStorageSize', 'maxComputeInvocationsPerWorkgroup', 'maxComputeWorkgroupSizeX', 'maxComputeWorkgroupSizeY'] as const;
type Limit = (typeof LIMITS)[number];
const wishes = ({ features, limits }: GPUAdapter): GPUDeviceDescriptor => ({ requiredFeatures: EXTRAS.filter((f) => features.has(f)) as GPUFeatureName[], requiredLimits: Object.fromEntries(LIMITS.filter((l) => limits[l] !== undefined).map((l) => [l, limits[l]])) });

async function openWebGPU(canvas: HTMLCanvasElement, { smooth = true, bare = false, opened: ready, patience = 5000, software = false }: GraphicsSettings): Promise<Started> {
  if (!isSecureContext) throw new Refusal('insecure-context');
  if (!navigator.gpu) throw new Refusal('api-unavailable');
  let late = false, device: GPUDevice | undefined, started: Started | undefined, timer = 0;
  const work = async () => {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Refusal('adapter-unavailable');
    const { info } = adapter;
    // Older browsers have this on the adapter itself.
    if (!software && (info.isFallbackAdapter || (adapter as { isFallbackAdapter?: boolean }).isFallbackAdapter)) throw new Refusal('software-adapter');
    if (late) throw new Refusal('timed-out');
    device = await adapter.requestDevice(wishes(adapter)).catch(async (e: unknown) => {
      // An adapter may promise more than it gives, and is used up by the attempt.
      console.info('WebGPU without extras:', e); return (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))!.requestDevice();
    }).catch((e: unknown) => { throw new Refusal('device-unavailable', e); });
    if (late) { device.destroy(); throw new Refusal('timed-out'); }
    const gone = device.lost.then((i) => `WebGPU: ${i.reason}: ${i.message}`), renderer = new WebGPURenderer({ canvas, device, antialias: smooth && !bare, depth: !bare, alpha: false, powerPreference: 'high-performance' });
    await Promise.race([renderer.init(), gone.then(() => { throw new Refusal('device-lost'); })]);
    if (real(renderer) !== 'webgpu') throw new Refusal('initialization-failed');
    const mine = device;
    // Takes the canvas now, while there is still a way back.
    renderer.getContext();
    if (late) throw new Refusal('timed-out');
    started = finish(renderer, { gpu: [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ') || 'unknown', features: [...device.features].sort(), limits: Object.fromEntries(LIMITS.map((l) => [l, mine.limits[l]])) }, gone, () => mine.destroy());
    ready?.(renderer);
    return started;
  };
  try {
    return await Promise.race([work(), new Promise<never>((_, no) => { timer = window.setTimeout(() => { late = true; no(new Refusal('timed-out')); }, patience); })]);
  } catch (e) { late = true; if (started) started.close(); else device?.destroy(); throw e instanceof Refusal ? e : new Refusal('initialization-failed', e); }
  finally { clearTimeout(timer); }
}

async function openWebGL(canvas: HTMLCanvasElement, { bare = false }: GraphicsSettings): Promise<Started> {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: !bare, powerPreference: 'high-performance' });
  if (!gl) throw new Refusal('webgl2-unavailable');
  const renderer = new WebGPURenderer({ canvas, context: gl, forceWebGL: true, antialias: !bare, depth: !bare, alpha: false });
  await renderer.init();
  if (real(renderer) !== 'webgl2') throw new Refusal('initialization-failed');
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return finish(renderer, { gpu: String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), features: [...(gl.getSupportedExtensions() ?? [])].sort(), limits: {} }, null, () => gl.getExtension('WEBGL_lose_context')?.loseContext());
}

/**
 * Starts drawing on `canvas`: WebGPU, or WebGL 2 where that is not there. Who asks for one of them gets that one or an error.
 * `avoid` is a reason to pass over WebGPU, which counts for 'auto' only.
 */
export async function openGraphics(canvas: HTMLCanvasElement, requested: Requested, avoid = '', settings: GraphicsSettings = {}): Promise<Graphics> {
  const tell = (reason: string, backend = '', gpu = '') => { Object.assign(canvas.dataset, { backend, backendRequested: requested, backendReason: reason, gpu }); };
  let reason = requested === 'webgl2' ? 'explicit-webgl2' : avoid;
  try {
    if (requested === 'webgpu' || !reason) {
      try {
        const opened = await openWebGPU(canvas, { software: requested === 'webgpu', ...settings }); reason = 'native-webgpu'; tell(reason, 'webgpu', opened.gpu);
        return { ...opened, canvas, backend: 'webgpu', requested, reason };
      } catch (e) {
        reason = (e as Refusal).reason;
        if (requested === 'webgpu') throw e;
        console.info(`WebGPU is not used: ${reason}`); canvas = renew(canvas);
      }
    }
    const opened = await openWebGL(canvas, settings); tell(reason, 'webgl2', opened.gpu);
    return { ...opened, canvas, backend: 'webgl2', requested, reason };
  } catch (e) { tell(e instanceof Refusal ? e.reason : 'initialization-failed'); throw e; }
}
