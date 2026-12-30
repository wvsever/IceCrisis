import type { WebGPURenderer } from 'three/webgpu';
import { Recent, type Report } from './stats';
import { WebGPUFrameTiming } from './webgpu-frame-timing';
import type { StartupTimingReport } from './startup-timing';
import type { ShadowTrackingDiagnostics } from './stable-sun-shadow';

export interface NodeCoatReport { shellLayers: number; shellBudget: number; locks: number }
/** The mirror image on the water: size, pictures drawn so far, and what they show: the scene itself, or simplified stand-ins that are counted. */
export type NodeReflectionReport = { dimensions: readonly [number, number]; passes: number } & ({ source: 'scene' } | { source: 'proxies'; proxies: number; visibleProxies: number; triangles: number })

/** Node renderer's public counters are combined: do not claim independent
 * shadow/mirror timings or GPU elapsed measurements from CPU submission time. */
export class NodeStats {
  private readonly frames = new Recent(600);
  private readonly cpu = new Recent(600);
  private readonly timing = new WebGPUFrameTiming();
  private startup?: StartupTimingReport;
  recordStartup(value: StartupTimingReport) { this.startup = value; }
  private last = -1;
  private started = 0;
  private playing = false;
  private current = { calls: 0, triangles: 0 };
  private peak = { calls: 0, triangles: 0 };
  constructor(private readonly renderer: WebGPURenderer, private readonly quality: string,
    private readonly coatReport: () => NodeCoatReport | null = () => null,
    private readonly reflectionReport: () => NodeReflectionReport | null = () => null, private readonly share: () => number = () => 1) {
    renderer.info.autoReset = false;
  }
  frame(now: number, playing: boolean) {
    if (playing && this.last >= 0) this.frames.add(now - this.last);
    this.last = playing ? now : -1;
    this.playing = playing;
  }
  /** Only steady-state frames submitted during play contribute timing samples. */
  timingForFrame(supported: boolean) {
    this.timing.capability(supported);
    return this.playing ? this.timing : undefined;
  }
  begin() { this.renderer.info.reset(); this.started = performance.now(); }
  drew(_pass: 'mirror' | 'main') {
    const { drawCalls, triangles } = this.renderer.info.render;
    this.current = { calls: drawCalls, triangles };
  }
  end() {
    if (this.playing) this.cpu.add(performance.now() - this.started);
    this.peak.calls = Math.max(this.peak.calls, this.current.calls);
    this.peak.triangles = Math.max(this.peak.triangles, this.current.triangles);
  }
  shadowTracking(_value: ShadowTrackingDiagnostics) { /* Not split by node renderer. */ }
  /** `share` is the part of the full width and height that the scene is drawn at. */
  report(): Report & { nodeCoat: NodeCoatReport | null; nodeReflection: NodeReflectionReport | null; share: number } {
    const { width, height } = this.renderer.domElement;
    const none = { calls: 0, triangles: 0 };
    return structuredClone({ renderer: 'WebGPU (combined draw counters; no shadow split)',
      nodeCoat: this.coatReport(), nodeReflection: this.reflectionReport(), share: this.share(), quality: this.quality, width, height, pixelRatio: this.renderer.getPixelRatio(),
      frame: this.frames.spread(), cpu: this.cpu.spread(), webgpuTiming: this.timing.report(),
      ...(this.startup ? { webgpuStartup: this.startup } : {}),
      passes: { shadow: none, mirror: none, main: this.current, total: this.current },
      peak: { main: this.peak, total: this.peak } });
  }
  dispose() { /* No GPU queries or DOM panel owned. */ }
}
