import { ColorManagement, HalfFloatType, NoToneMapping, type Camera, type Scene } from 'three';
import { MeshBasicNodeMaterial, QuadMesh, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { renderOutput, texture, vec4 } from 'three/tsl';
import type { WebGPUGraphics } from './webgpu-graphics';
import type { NodeStats } from './node-stats';
import type { Stats } from './stats';

/**
 * A playable frame has two explicitly ordered passes. Keep linear HDR scene
 * radiance in an owned offscreen target (as in the composition witness), then
 * present it on the native canvas with the renderer's output transform.
 * No CPU readback, backend fallback, resolution reduction or hidden frame.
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
  get completedFrames() { return this.presented; }
  stage: 'idle' | 'compile' | 'scene' | 'present' | 'presented' = 'idle';

  constructor(private readonly graphics: WebGPUGraphics) {
  }

  resize() {
    if (this.disposed) return;
    const { width, height } = this.graphics.canvas;
    const w = Math.max(1, width), h = Math.max(1, height);
    if (w !== this.target.width || h !== this.target.height) this.target.setSize(w, h);
  }

  private live(): boolean {
    return !this.disposed && this.graphics.diagnostics.phase === 'ready';
  }

  async render(scene: Scene, camera: Camera, stats?: NodeStats | Stats, mirror?: EarlierPass) {
    if (!this.live()) return;
    const { nodes: renderer, device } = this.graphics;
    const first = !this.compiled;
    renderer.setRenderTarget(this.target);
    try {
      if (first) {
        this.stage = 'compile';
        await mirror?.prepare();
        if (!this.live()) return;
        await renderer.compileAsync(scene, camera);
        await device.queue.onSubmittedWorkDone();
        if (!this.live()) return;
        this.compiled = true;
      }
      this.stage = 'scene';
      stats?.begin();
      mirror?.draw();
      renderer.render(scene, camera);
      if (first) await device.queue.onSubmittedWorkDone();
      if (!this.live()) return;
      stats?.drew('main');
      stats?.end();
    } finally {
      if (!this.disposed) renderer.setRenderTarget(null);
    }
    if (!this.live()) return;
    this.stage = 'present';
    this.show(renderer);
    await device.queue.onSubmittedWorkDone();
    if (this.live()) { this.stage = 'presented'; this.presented++; }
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
