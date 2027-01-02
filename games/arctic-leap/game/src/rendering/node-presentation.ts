import { MAX_GPU_FRAMES_IN_FLIGHT } from './gpu-frames';
import { ColorManagement, HalfFloatType, NoToneMapping, Vector2, type Camera, type Scene } from 'three';
import { GPUTimer, MeshBasicNodeMaterial, QuadMesh, RenderTarget, type Node, type WebGPURenderer } from 'three/webgpu';
import { Fn, If, luminance, max, min, renderOutput, screenCoordinate, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Glare } from './glare';
import { gtaoFrame } from '../../../../../arctic-engine/picture/gtao-frame.ts';
import type { OpaqueGtaoSettings } from '../../../../../arctic-engine/picture/opaque-gtao.ts';
import type { WebGPUGraphics } from './webgpu-graphics';
import type { NodeStats } from './node-stats';
import { ResolutionTiming } from './resolution-timing';
import { HdrTargetAccounting } from './hdr-target-accounting';
import { StartupTiming } from './startup-timing';
import { TemporalSequence, type TemporalReset } from './temporal-sequence';
import type { TimedRenderPass, WebGPUFrameTiming } from '../../../../../arctic-engine/debug/pass-timing.ts';

type Vec3 = Node<'vec3'>;

/**
 * A playable frame has three explicitly ordered parts. Keep linear HDR scene
 * radiance in an owned offscreen target (as in the composition witness), spread
 * the glare of its bright places in small targets, then present both on the native canvas with the renderer's output transform.
 * No CPU readback, backend fallback or hidden frame. The canvas always has its
 * full size; `share` tells how much of its width and height the scene gets.
 * The first frame waits for the graphics card after every pass. Later ones are
 * submitted before `render` returns, and its promise resolves when they are done.
 */
export interface EarlierPass {
  /** Makes its pipelines. */
  prepare(): Promise<void>;
  /** Draws on a target of its own and leaves the renderer as it was. */
  draw(): void;
}

/**
 * Graphics time of what a picture costs besides its timed passes, in milliseconds: merging the samples of the scene and
 * copying it to the canvas. Measured at 1920 x 1080 on an integrated Intel Arc. Timing the copy itself would count
 * something else: its pass begins with waiting until the browser hands over the canvas, often longer than all drawing together.
 */
export const SHOWING = 2;

/** How strongly a picture that was drawn smaller is sharpened again, at the least share of its size. */
const SHARPEN = 0.42;

export class NodePresentation {
  private readonly target = new RenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  private readonly accounting = new HdrTargetAccounting(4, false);
  get targetAccounting() { return this.accounting.report(); }
  private readonly material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  private readonly quad = new QuadMesh(this.material);
  private readonly glare = new Glare(this.target);
  /** Size of a pixel of the scene in the picture, and how much to sharpen: nothing at full size. */
  private readonly texel = uniform(new Vector2(1, 1));
  private readonly sharpen = uniform(0);
  private disposed = false;
  private compiled = false;
  private presented = 0;
  private timer?: GPUTimer;
  private readonly resolutionTiming = new ResolutionTiming();
  private readonly temporal = new TemporalSequence(MAX_GPU_FRAMES_IN_FLIGHT);
  /** Bookkeeping only until the reconstruction pass is qualified. */
  get temporalDiagnostics() { return this.temporal.diagnostics(); }
  resetTemporal(reason: TemporalReset) { this.temporal.invalidate(reason); }
  /** Graphics time of a picture. Return true if the sample selected a new resolution, immediately fencing old queries. */
  onTime?: (milliseconds: number, begun: number) => boolean | void;
  /** Actual render or canvas dimensions changed, so the adaptation window must restart. */
  onResolutionChange?: () => void;
  get completedFrames() { return this.presented; }
  stage: 'idle' | 'compile' | 'scene' | 'present' | 'presented' = 'idle';

  private ao?: { scene: Scene; camera: Camera; frame: ReturnType<typeof gtaoFrame> };
  get gtaoDiagnostics() { return this.ao?.frame.diagnostics ?? null; }

  constructor(private readonly graphics: WebGPUGraphics, private readonly gtao?: OpaqueGtaoSettings | null) {
    this.accounting.configured(this.target.width, this.target.height);
  }

  private drawMain(renderer: WebGPURenderer, scene: Scene, camera: Camera) {
    if (!this.gtao) { renderer.render(scene, camera); return; }
    if (this.ao?.scene !== scene || this.ao.camera !== camera) {
      this.ao?.frame.dispose();
      this.ao = { scene, camera, frame: gtaoFrame(renderer, scene, camera, this.gtao) };
    }
    this.ao.frame.draw(this.target);
  }

  /** Returns the size of the picture of the scene. */
  resize(share = 1) {
    const { width, height } = this.graphics.canvas;
    const w = Math.max(1, Math.round(width * share)), h = Math.max(1, Math.round(height * share));
    if (this.disposed) return { width: w, height: h };
    if (w !== this.target.width || h !== this.target.height) {
      this.target.setSize(w, h);
      this.accounting.configured(this.target.width, this.target.height);
    }
    this.glare.resize();
    this.texel.value.set(1 / w, 1 / h);
    this.sharpen.value = SHARPEN * Math.min(1, Math.max(0, 1 - w / width) / 0.4 + (w < width ? 0.4 : 0));
    if (this.resolutionTiming.resize(w, h, width, height)) {
      this.resetTemporal('resolution');
      this.onResolutionChange?.();
    }
    return { width: w, height: h };
  }

  private live(): boolean {
    return !this.disposed && this.graphics.lifecyclePhase === 'ready';
  }

  /** Resolves to true when this very picture has been shown. */
  async render(scene: Scene, camera: Camera, stats?: NodeStats, mirror?: EarlierPass): Promise<boolean> {
    if (!this.live()) {
      if (!this.disposed && this.graphics.lifecyclePhase === 'lost' && this.temporalDiagnostics.lastReset !== 'device-loss')
        this.resetTemporal('device-loss');
      return false;
    }
    const sample = this.temporal.begin();
    try {
      const shown = await this.renderFrame(scene, camera, stats, mirror);
      if (shown) this.temporal.complete(sample);
      return shown;
    } finally {
      // A completed or superseded ticket is a no-op. No rejected frame may
      // advance the sequence, including device loss during a queue fence.
      this.temporal.abort(sample, this.graphics.lifecyclePhase === 'lost' ? 'device-loss' : 'failed-frame');
    }
  }

  private async renderFrame(scene: Scene, camera: Camera, stats?: NodeStats, mirror?: EarlierPass): Promise<boolean> {
    const { nodes: renderer, device } = this.graphics;
    const first = !this.compiled, { matrixWorldAutoUpdate } = scene;
    const supported = device.features.has('timestamp-query');
    const timing = stats?.timingForFrame(supported);
    const startup = first && stats ? new StartupTiming(performance.now()) : undefined;
    // Warm-up and unsupported devices do not need a timestamp query at all.
    const timer = !first && supported ? this.timer ??= new GPUTimer(renderer) : undefined;
    const times: Promise<PassTime>[] = [];
    const begun = performance.now(), began = timing && !first ? begun : undefined;
    renderer.setRenderTarget(this.target);
    try {
      if (first) {
        this.stage = 'compile';
        await mirror?.prepare();
        startup?.mark('mirrorPreparation', performance.now());
        if (!this.live()) return false;
        await renderer.compileAsync(scene, camera);
        this.glare.expose(renderer.toneMappingExposure);
        await this.glare.prepare(renderer);
        startup?.mark('sceneCompilation', performance.now());
        await device.queue.onSubmittedWorkDone();
        startup?.mark('compileFence', performance.now());
        if (!this.live()) return false;
        this.compiled = true;
      }
      this.stage = 'scene';
      stats?.begin();
      // Nothing moves between the mirror image and the view, so the places of all objects are worked out once.
      if (matrixWorldAutoUpdate) scene.updateMatrixWorld();
      scene.matrixWorldAutoUpdate = false;
      // Timed apart: between the two the graphics card may be done and wait for the page.
      if (mirror) {
        timed(timer, times, () => mirror.draw(), 'mirror', timing, () => this.live());
        stats?.drew('mirror');
      }
      timed(timer, times, () => this.drawMain(renderer, scene, camera), 'scene', timing, () => this.live());
      startup?.mark('sceneSubmission', performance.now());
      timed(timer, times, () => this.glare.draw(renderer), 'glare', timing, () => this.live());
      if (first) await device.queue.onSubmittedWorkDone();
      startup?.mark('sceneFence', performance.now());
      if (!this.live()) return false;
      stats?.drew('main');
      stats?.end();
    } finally {
      scene.matrixWorldAutoUpdate = matrixWorldAutoUpdate;
      if (!this.disposed) renderer.setRenderTarget(null);
    }
    if (!this.live()) return false;
    this.stage = 'present';
    this.show(renderer);
    const generation = this.resolutionTiming.generation;
    startup?.mark('presentationSubmission', performance.now());
    const time = times.length ? Promise.all(times).then(sumOfTimes) : undefined;
    if (time) this.graphics.readings.add(time);
    const submitted = began === undefined ? undefined : performance.now();
    if (submitted !== undefined) timing?.cpuSubmission(submitted - began!);
    // The first picture also waits for its pipelines. Never count that warm-up
    // or a missing/failed query as a steady-state GPU measurement.
    const tracked = time ? timing : undefined;
    tracked?.queryStarted();
    void time?.then(measured => {
      const live = this.live();
      tracked?.queryFinished(live ? measured : undefined);
      if (!first && measured !== undefined && live) {
        this.resolutionTiming.accept(generation, () => this.onTime?.(measured + SHOWING, begun));
      }
    }, () => { tracked?.queryFinished(undefined); });
    await device.queue.onSubmittedWorkDone();
    if (!this.live()) return false;
    if (submitted !== undefined) timing?.queueFence(performance.now() - submitted);
    if (startup) {
      startup.mark('presentationFence', performance.now());
      stats?.recordStartup(startup.report());
    }
    this.stage = 'presented';
    this.presented++;
    return true;
  }

  /** The film curve is part of the material. Left to the renderer, it would take a second picture of the same size and one more pass. */
  private show(renderer: WebGPURenderer) {
    const { toneMapping, outputColorSpace } = renderer;
    // The scene chooses its film after this has been made.
    this.material.colorNode ??= this.finished(toneMapping, outputColorSpace);
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = ColorManagement.workingColorSpace;
    try { this.quad.render(renderer); } finally { Object.assign(renderer, { toneMapping, outputColorSpace }); }
  }

  private finished(toneMapping: WebGPURenderer['toneMapping'], outputColorSpace: string) {
    return Fn(() => {
      const own = texture(this.target.texture, uv()).toVar(), color = own.rgb.toVar();
      // A picture drawn smaller gets its edges back, less where the contrast is high already. It never leaves the range of its neighbours, so no halo can appear.
      If(this.sharpen.greaterThan(0), () => {
        const [a, b, c, d] = ([[-1, 0], [1, 0], [0, -1], [0, 1]] as const).map(([x, y]) => texture(this.target.texture, uv().add(this.texel.mul(vec2(x, y)))).rgb.toVar()) as unknown as [Vec3, Vec3, Vec3, Vec3];
        const least = min(color, min(min(a, b), min(c, d))).toVar(), most = max(color, max(max(a, b), max(c, d))).toVar();
        const contrast = luminance(most.sub(least)).div(luminance(most.add(least)).max(1e-4));
        color.assign(color.add(color.mul(4).sub(a).sub(b).sub(c).sub(d).mul(this.sharpen).mul(contrast.oneMinus())).clamp(least, most));
      });
      const shown = renderOutput(vec4(this.glare.over(color, own.a), 1), toneMapping, outputColorSpace as never).rgb;
      // Half a step of the screen up or down, fixed to its pixels: without it a dark sky shows bands.
      const grain = screenCoordinate.xy.floor().dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract().sub(0.5);
      return vec4(shown.add(vec3(grain.div(255))), 1);
    })();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.resetTemporal('disposed');
    this.graphics.nodes.setRenderTarget(null);
    this.material.dispose();
    this.glare.dispose();
    this.ao?.frame.dispose();
    this.ao = undefined;
    try { this.target.dispose(); } finally { this.accounting.release(); }
    // QuadMesh uses Three's shared fullscreen geometry. Do not dispose it.
  }
}

type PassTime = { delta: number } | null;

/** Measures the passes that `draw` submits, if there is a timer. */
function timed(timer: GPUTimer | undefined, times: Promise<PassTime>[], draw: () => void,
  pass: TimedRenderPass, timing: WebGPUFrameTiming | undefined, live: () => boolean) {
  if (!timer) { draw(); return; }
  timer.begin();
  let submitted = false;
  try { draw(); submitted = true; } finally {
    const result = timer.end();
    times.push(result);
    if (submitted) timing?.observePass(pass, result, live);
  }
}

/** Milliseconds of all parts together, or undefined if one of them could not be measured. */
export const sumOfTimes = (parts: readonly PassTime[]) =>
  parts.reduce<number | undefined>((sum, part) => (sum === undefined || !part ? undefined : sum + part.delta), 0);
