import { ColorManagement, HalfFloatType, NoToneMapping, type Camera, type Scene } from 'three';
import { GPUTimer, MeshBasicNodeMaterial, QuadMesh, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { renderOutput, texture, vec4 } from 'three/tsl';
import type { WebGPUGraphics } from './webgpu-graphics';
import type { NodeStats } from './node-stats';
import type { Stats } from './stats';
import { ResolutionTiming } from './resolution-timing';
import { StartupTiming } from './startup-timing';

/**
 * A playable frame has two explicitly ordered passes. Keep linear HDR scene
 * radiance in an owned offscreen target (as in the composition witness), then
 * present it on the native canvas with the renderer's output transform.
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

export class NodePresentation {
  private readonly target = new RenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  private readonly material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  private readonly quad = new QuadMesh(this.material);
  private disposed = false;
  private compiled = false;
  private presented = 0;
  private timer?: GPUTimer;
  private readonly resolutionTiming = new ResolutionTiming();
  /** Return true if the sample selected a new resolution, immediately fencing old queries. */
  onTime?: (milliseconds: number) => boolean | void;
  /** Actual render or canvas dimensions changed, so the adaptation window must restart. */
  onResolutionChange?: () => void;
  get completedFrames() { return this.presented; }
  stage: 'idle' | 'compile' | 'scene' | 'present' | 'presented' = 'idle';

  constructor(private readonly graphics: WebGPUGraphics) {}

  /** Returns the size of the picture of the scene. */
  resize(share = 1) {
    const { width, height } = this.graphics.canvas;
    const w = Math.max(1, Math.round(width * share)), h = Math.max(1, Math.round(height * share));
    if (this.disposed) return { width: w, height: h };
    if (w !== this.target.width || h !== this.target.height) this.target.setSize(w, h);
    if (this.resolutionTiming.resize(w, h, width, height)) this.onResolutionChange?.();
    return { width: w, height: h };
  }

  private live(): boolean {
    return !this.disposed && this.graphics.diagnostics.phase === 'ready';
  }

  /** Resolves to true when this very picture has been shown. */
  async render(scene: Scene, camera: Camera, stats?: NodeStats | Stats, mirror?: EarlierPass): Promise<boolean> {
    if (!this.live()) return false;
    const { nodes: renderer, device } = this.graphics;
    const first = !this.compiled, { matrixWorldAutoUpdate } = scene;
    const nodeStats = stats && 'timingForFrame' in stats ? stats : undefined;
    const supported = device.features.has('timestamp-query');
    const timing = nodeStats?.timingForFrame(supported);
    const startup = first && nodeStats ? new StartupTiming(performance.now()) : undefined;
    // Warm-up and unsupported devices do not need a timestamp query at all.
    const timer = !first && supported ? this.timer ??= new GPUTimer(renderer) : undefined;
    const began = timing && !first ? performance.now() : undefined;
    renderer.setRenderTarget(this.target);
    try {
      if (first) {
        this.stage = 'compile';
        await mirror?.prepare();
        startup?.mark('mirrorPreparation', performance.now());
        if (!this.live()) return false;
        await renderer.compileAsync(scene, camera);
        startup?.mark('sceneCompilation', performance.now());
        await device.queue.onSubmittedWorkDone();
        startup?.mark('compileFence', performance.now());
        if (!this.live()) return false;
        this.compiled = true;
      }
      this.stage = 'scene';
      stats?.begin();
      timer?.begin();
      // Nothing moves between the mirror image and the view, so the places of all objects are worked out once.
      if (matrixWorldAutoUpdate) scene.updateMatrixWorld();
      scene.matrixWorldAutoUpdate = false;
      if (mirror) {
        mirror.draw();
        stats?.drew('mirror');
      }
      renderer.render(scene, camera);
      startup?.mark('sceneSubmission', performance.now());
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
    const time = timer?.end();
    if (time) this.graphics.readings.add(time);
    const submitted = began === undefined ? undefined : performance.now();
    if (submitted !== undefined) timing?.cpuSubmission(submitted - began!);
    // The first picture also waits for its pipelines. Never count that warm-up
    // or a missing/failed query as a steady-state GPU measurement.
    const tracked = time ? timing : undefined;
    tracked?.queryStarted();
    void time?.then(measured => {
      const live = this.live();
      tracked?.queryFinished(live ? measured?.delta : undefined);
      if (!first && measured && live) {
        this.resolutionTiming.accept(generation, () => this.onTime?.(measured.delta));
      }
    }, () => { tracked?.queryFinished(undefined); });
    await device.queue.onSubmittedWorkDone();
    if (!this.live()) return false;
    if (submitted !== undefined) timing?.queueFence(performance.now() - submitted);
    if (startup) {
      startup.mark('presentationFence', performance.now());
      nodeStats?.recordStartup(startup.report());
    }
    this.stage = 'presented';
    this.presented++;
    return true;
  }

  /** The film curve is part of the material. Left to the renderer, it would take a second picture of the same size and one more pass. */
  private show(renderer: WebGPURenderer) {
    const { toneMapping, outputColorSpace } = renderer;
    // The scene chooses its film after this has been made.
    this.material.colorNode ??= renderOutput(vec4(texture(this.target.texture).rgb, 1), toneMapping, outputColorSpace);
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = ColorManagement.workingColorSpace;
    try { this.quad.render(renderer); } finally { Object.assign(renderer, { toneMapping, outputColorSpace }); }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.graphics.nodes.setRenderTarget(null);
    this.material.dispose();
    this.target.dispose();
    // QuadMesh uses Three's shared fullscreen geometry. Do not dispose it.
  }
}
