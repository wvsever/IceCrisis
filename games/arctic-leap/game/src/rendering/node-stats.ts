import type { WebGPURenderer } from 'three/webgpu';
import type { HdrTargetReport } from './hdr-target-accounting';
import { observedBackend } from '../../../../../arctic-engine/gpu/capabilities.ts';
import { Recent } from '../../../../../arctic-engine/gpu/recent.ts';
import type { Drawn, Report } from './stats';
import { FrameCadence, type FrameCadenceReport } from '../../../../../arctic-engine/debug/frame-cadence.ts';
import { WebGPUFrameTiming } from '../../../../../arctic-engine/debug/pass-timing.ts';
import type { StartupTimingReport } from './startup-timing';
import type { ShadowTrackingDiagnostics } from '../../../../../arctic-engine/light/stable-sun-shadow.ts';

const nothing = (): Drawn => ({ calls: 0, triangles: 0 });

export interface TargetAccountingReport { presentation: HdrTargetReport | null; reflection: HdrTargetReport | null }
export interface NodeCoatReport { shellLayers: number; shellBudget: number; locks: number }
/** The mirror image on the water: size, pictures drawn so far, and what they show: the scene itself, or simplified stand-ins that are counted. */
export type NodeReflectionReport = { dimensions: readonly [number, number]; passes: number } & ({ source: 'scene' } | { source: 'proxies'; proxies: number; visibleProxies: number; triangles: number })

/** What WebGL calls the graphics card. */
function cardOf(renderer: WebGPURenderer): string {
  const gl = renderer.domElement.getContext('webgl2'), named = gl?.getExtension('WEBGL_debug_renderer_info');
  return String(gl?.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? 'WebGL 2');
}

/** Splits the renderer's draw counters by picture. These are
 * counts only: do not claim independent shadow or mirror timings, or GPU elapsed
 * measurements, from CPU submission time. */
export class NodeStats {
  private readonly frames = new FrameCadence();
  private readonly cpu = new Recent(600);
  private readonly timing = new WebGPUFrameTiming();
  private startup?: StartupTimingReport;
  recordStartup(value: StartupTimingReport) { this.startup = value; }
  private started = 0;
  private playing = false;
  private readonly passes = { shadow: nothing(), mirror: nothing(), main: nothing(), total: nothing() };
  private readonly peak = { main: nothing(), total: nothing() };
  /** What already belongs to a picture. */
  private seen = nothing();
  private shadowFocus: ShadowTrackingDiagnostics | undefined;
  private readonly name: string;
  private readonly render: WebGPURenderer['render'];
  private drawing = false;
  constructor(private readonly renderer: WebGPURenderer, private readonly quality: string,
    private readonly coatReport: () => NodeCoatReport | null = () => null,
    private readonly reflectionReport: () => NodeReflectionReport | null = () => null, private readonly share: () => number = () => 1,
    private readonly targets: () => TargetAccountingReport = () => ({ presentation: null, reflection: null })) {
    this.name = observedBackend(renderer.backend) === 'webgl2' ? cardOf(renderer) : 'WebGPU';
    renderer.info.autoReset = false;
    // Three draws a shadow map from inside the first picture that needs it, so a picture within a picture is a shadow.
    this.render = renderer.render;
    renderer.render = (scene, camera) => {
      const nested = this.drawing, before = this.counted();
      this.drawing = true;
      try { this.render.call(renderer, scene, camera); } finally { this.drawing = nested; }
      if (!nested) return;
      const after = this.counted(), { shadow } = this.passes;
      const drawn = { calls: after.calls - before.calls, triangles: after.triangles - before.triangles };
      for (const sum of [shadow, this.seen]) { sum.calls += drawn.calls; sum.triangles += drawn.triangles; }
    };
  }
  frame(now: number, playing: boolean) {
    this.frames.observe(now, playing);
    this.playing = playing;
  }
  /** Only steady-state frames submitted during play contribute timing samples. */
  timingForFrame(supported: boolean) {
    this.timing.capability(supported);
    return this.playing ? this.timing : undefined;
  }
  private counted(): Drawn {
    const { drawCalls, triangles } = this.renderer.info.render;
    return { calls: drawCalls, triangles };
  }
  begin() {
    this.renderer.info.reset();
    this.seen = nothing();
    for (const pass of ['shadow', 'mirror', 'main'] as const) this.passes[pass] = nothing();
    this.started = performance.now();
  }
  /** Everything drawn since the previous call, apart from shadows, belongs to this picture. */
  drew(pass: 'mirror' | 'main') {
    const all = this.counted();
    this.passes[pass] = { calls: all.calls - this.seen.calls, triangles: all.triangles - this.seen.triangles };
    this.seen = all;
  }
  end() {
    if (this.playing) this.cpu.add(performance.now() - this.started);
    this.passes.total = this.counted();
    for (const key of ['main', 'total'] as const) {
      this.peak[key].calls = Math.max(this.peak[key].calls, this.passes[key].calls);
      this.peak[key].triangles = Math.max(this.peak[key].triangles, this.passes[key].triangles);
    }
  }
  shadowTracking(value: ShadowTrackingDiagnostics) { this.shadowFocus = value; }
  /** `share` is the part of the full width and height that the scene is drawn at. */
  report(): Report & { nodeCoat: NodeCoatReport | null; nodeReflection: NodeReflectionReport | null; share: number; frameCadence: FrameCadenceReport; targetAccounting: TargetAccountingReport } {
    const { width, height } = this.renderer.domElement;
    return structuredClone({ renderer: this.name,
      targetAccounting: this.targets(), nodeCoat: this.coatReport(), nodeReflection: this.reflectionReport(), share: this.share(), quality: this.quality, width, height, pixelRatio: this.renderer.getPixelRatio(),
      frame: this.frames.spread(), frameCadence: this.frames.report(), cpu: this.cpu.spread(), webgpuTiming: this.timing.report(),
      ...(this.startup ? { webgpuStartup: this.startup } : {}),
      ...(this.shadowFocus ? { shadowTracking: this.shadowFocus } : {}),
      passes: this.passes, peak: this.peak });
  }
  /** No GPU queries or DOM panel owned. */
  dispose() { this.renderer.render = this.render; }
}
