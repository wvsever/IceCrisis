import type { WebGLRenderer } from 'three';
import type { WebGPUFrameTimingReport } from './webgpu-frame-timing';
import type { StartupTimingReport } from './startup-timing';
import type { ShadowTrackingDiagnostics } from './stable-sun-shadow';
import { createGpuTimer, type GpuDiagnostics, type GpuTimer } from './gpu-timer';

export interface Spread { p50: number; p95: number; p99: number; samples: number }
export interface Drawn { calls: number; triangles: number }
export type Pass = 'shadow' | 'mirror' | 'main';

/** The last measurements in a fixed amount of memory. */
export class Recent {
  private readonly values: Float64Array;
  private next = 0;
  private filled = 0;
  constructor(size: number) { this.values = new Float64Array(size); }

  add(value: number) {
    this.values[this.next] = value;
    this.next = (this.next + 1) % this.values.length;
    this.filled = Math.min(this.filled + 1, this.values.length);
  }

  /** The values that half, 95% and 99% of the measurements do not exceed. */
  spread(): Spread {
    const sorted = this.values.slice(0, this.filled).sort(), at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), samples: sorted.length };
  }
}

export interface Report {
  /** The hair on the bear, if it has any. */
  hair?: string | undefined;
  renderer: string; quality: string; width: number; height: number; pixelRatio: number;
  /** Milliseconds between active frames, and CPU elapsed time around rendering calls (not whole-frame CPU or GPU time). */
  frame: Spread; cpu: Spread;
  /** Delayed, completed GPU elapsed queries; not paired with the current CPU frame. */
  gpu?: GpuDiagnostics & { elapsed: Spread };
  /** WebGPU measurements are separate from WebGL elapsed-query diagnostics. */
  webgpuTiming?: WebGPUFrameTimingReport;
  /** Successful first presentation only; excludes asset loading and device initialization. */
  webgpuStartup?: StartupTimingReport;
  /** Latest directional shadow focus, available after the first scene render. */
  shadowTracking?: ShadowTrackingDiagnostics;
  /** The latest frame. */
  passes: Record<Pass | 'total', Drawn>;
  /** The most that one frame has drawn since the start. */
  peak: Record<'main' | 'total', Drawn>;
}

const ms = (s: Spread) => `p50 ${s.p50.toFixed(1)}  p95 ${s.p95.toFixed(1)}  p99 ${s.p99.toFixed(1)} ms`;
const line = (name: string, d: Drawn) => `${name.padEnd(9)}${String(d.calls).padStart(4)} calls ${d.triangles.toLocaleString('en').padStart(10)} triangles`;

export function describe(r: Report): string {
  return [
    r.renderer,
    `${r.quality} graphics, ${r.width} x ${r.height} drawn pixels, pixel ratio ${r.pixelRatio}`,
    ...(r.hair ? [`Hair     ${r.hair}`] : []),
    `Frame    ${ms(r.frame)}`,
    `         ${r.frame.p50 ? (1000 / r.frame.p50).toFixed(0) : 0} per second, last ${r.frame.samples} frames`,
    `Render CPU ${ms(r.cpu)} (${r.cpu.samples} samples)`,
    ...(r.gpu ? [r.gpu.status === 'available' && r.gpu.elapsed.samples > 0
      ? `GPU elapsed ${ms(r.gpu.elapsed)} (${r.gpu.elapsed.samples} samples)`
      : `GPU elapsed: ${r.gpu.status === 'available' ? 'awaiting valid samples' : r.gpu.status}`,
      `GPU queries: ${r.gpu.pending} pending, ${r.gpu.skipped} skipped, ${r.gpu.discarded} discarded, ${r.gpu.disjoint} disjoint`] : []),
    ...(['shadow', 'mirror', 'main', 'total'] as const).map((p) => line(p[0]!.toUpperCase() + p.slice(1), r.passes[p])),
    line('Main max', r.peak.main), line('All max', r.peak.total),
  ].join('\n');
}

/** Frames kept: about ten seconds. */
const FRAMES = 600;

/** Counts what each picture draws and shows it with the frame times. Created only with `?debug` in the address. */
export class Stats {
  private readonly frames = new Recent(FRAMES);
  private readonly cpu = new Recent(FRAMES);
  private readonly gpuSamples = new Recent(FRAMES);
  private readonly gpuTimer: GpuTimer<WebGLQuery> | null;
  private readonly passes = { shadow: { calls: 0, triangles: 0 }, mirror: { calls: 0, triangles: 0 }, main: { calls: 0, triangles: 0 }, total: { calls: 0, triangles: 0 } };
  private readonly peak = { main: { calls: 0, triangles: 0 }, total: { calls: 0, triangles: 0 } };
  private readonly panel = document.createElement('div');
  private readonly text = document.createElement('pre');
  private readonly name: string;
  private readonly renderShadows: WebGLRenderer['shadowMap']['render'];
  private shadowFocus: ShadowTrackingDiagnostics | undefined;
  private last = -1;
  private playing = false;
  private began = 0;
  private shown = 0;
  private seen = { calls: 0, triangles: 0 };

  constructor(container: HTMLElement, private readonly renderer: WebGLRenderer, private readonly quality: string, private readonly hair?: string) {
    const gl = renderer.getContext(), named = gl.getExtension('WEBGL_debug_renderer_info');
    this.name = String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.gpuTimer = createGpuTimer(gl as WebGL2RenderingContext, (ms) => this.gpuSamples.add(ms));
    renderer.info.autoReset = false;
    const { shadowMap } = renderer;
    this.renderShadows = shadowMap.render;
    shadowMap.render = (...scene) => {
      const { calls, triangles } = renderer.info.render, { shadow } = this.passes;
      this.renderShadows.apply(shadowMap, scene);
      const drawn = { calls: renderer.info.render.calls - calls, triangles: renderer.info.render.triangles - triangles };
      shadow.calls += drawn.calls;
      shadow.triangles += drawn.triangles;
      // Shadows are drawn in the middle of another picture and must not count for it.
      this.seen.calls += drawn.calls;
      this.seen.triangles += drawn.triangles;
    };
    this.build(container);
  }

  private build(container: HTMLElement) {
    // Set through script, because the content policy of a build refuses style attributes in the page.
    // Beside the jump and energy bars, which are 20rem wide in the middle.
    Object.assign(this.panel.style, { position: 'absolute', maxWidth: 'max(18rem, calc(50% - 12rem))', left: '1rem', bottom: '1rem', zIndex: '1', padding: '.4rem .6rem', borderRadius: '.4rem', background: '#0a1c25c0', pointerEvents: 'none' });
    Object.assign(this.text.style, { margin: '0', whiteSpace: 'pre-wrap', font: '11px/1.4 ui-monospace, Consolas, monospace', userSelect: 'text' });
    this.panel.id = 'stats';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.tabIndex = -1;
    copy.textContent = 'Copy';
    Object.assign(copy.style, { padding: '.15rem .6rem', fontSize: '11px', marginTop: '.3rem', pointerEvents: 'auto' });
    copy.addEventListener('click', async () => {
      const text = describe(this.report());
      // Space must keep meaning "jump".
      copy.blur();
      try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch {
        this.text.textContent = text;
        getSelection()?.selectAllChildren(this.text);
        copy.textContent = 'Press Ctrl+C';
        // Leave the selection alone for a while.
        this.shown = performance.now() + 15_000;
      }
      setTimeout(() => { copy.textContent = 'Copy'; }, 3000);
    });
    this.panel.append(this.text, copy);
    container.append(this.panel);
  }

  /** Call once per animation frame. Only the time between two frames of play counts. */
  frame(now: number, playing: boolean) {
    this.playing = playing;
    // Drain outstanding queries even while paused, without issuing new ones.
    if (playing || this.gpuTimer?.diagnostics().pending) this.gpuTimer?.poll();
    if (playing && this.last >= 0) this.frames.add(now - this.last);
    this.last = playing ? now : -1;
  }

  shadowTracking(value: ShadowTrackingDiagnostics) { this.shadowFocus = value; }

  begin() {
    this.began = performance.now();
    this.renderer.info.reset();
    Object.assign(this.seen, { calls: 0, triangles: 0 });
    Object.assign(this.passes.shadow, { calls: 0, triangles: 0 });
    Object.assign(this.passes.mirror, { calls: 0, triangles: 0 });
    if (this.playing) this.gpuTimer?.begin();
  }

  /** Everything drawn since the previous call, apart from shadows, belongs to this picture. */
  drew(pass: 'mirror' | 'main') {
    const { calls, triangles } = this.renderer.info.render;
    Object.assign(this.passes[pass], { calls: calls - this.seen.calls, triangles: triangles - this.seen.triangles });
    Object.assign(this.seen, { calls, triangles });
  }

  end() {
    const now = performance.now(), { passes, peak } = this, { calls, triangles } = this.renderer.info.render;
    this.gpuTimer?.end();
    if (this.playing) this.cpu.add(now - this.began);
    Object.assign(passes.total, { calls, triangles });
    for (const key of ['main', 'total'] as const) {
      peak[key].calls = Math.max(peak[key].calls, passes[key].calls);
      peak[key].triangles = Math.max(peak[key].triangles, passes[key].triangles);
    }
    if (now < this.shown + 500) return;
    this.shown = now;
    this.text.textContent = describe(this.report());
  }

  report(): Report {
    const { domElement } = this.renderer, pixelRatio = this.renderer.getPixelRatio();
    return structuredClone({
      renderer: this.name, quality: this.quality, hair: this.hair, width: domElement.width, height: domElement.height, pixelRatio,
      frame: this.frames.spread(), cpu: this.cpu.spread(), passes: this.passes, peak: this.peak,
      ...(this.shadowFocus ? { shadowTracking: this.shadowFocus } : {}),
      gpu: { ...(this.gpuTimer?.diagnostics() ?? { status: 'unsupported' as const, pending: 0, skipped: 0, discarded: 0, disjoint: 0 }), elapsed: this.gpuSamples.spread() },
    });
  }

  dispose() {
    this.gpuTimer?.dispose();
    this.renderer.shadowMap.render = this.renderShadows;
    this.panel.remove();
  }
}
