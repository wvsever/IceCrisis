import { HalfFloatType, type Camera, type Scene } from 'three';
import { MeshBasicNodeMaterial, QuadMesh, RenderTarget } from 'three/webgpu';
import { texture } from 'three/tsl';
import type { WebGPUGraphics } from './webgpu-graphics';
import type { NodeStats } from './node-stats';
import type { Stats } from './stats';

/**
 * A playable frame has two explicitly ordered passes. Keep linear HDR scene
 * radiance in an owned offscreen target (as in the composition witness), then
 * present it on the native canvas with the renderer's output transform.
 * No CPU readback, backend fallback, resolution reduction or hidden frame.
 */
export class NodePresentation {
  private readonly target = new RenderTarget(1, 1, { type: HalfFloatType });
  private readonly material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, fog: false, toneMapped: true });
  private readonly quad = new QuadMesh(this.material);
  private disposed = false;
  private compiled = false;
  private presented = 0;
  get completedFrames() { return this.presented; }
  stage: 'idle' | 'reflection' | 'compile' | 'scene' | 'present' | 'presented' = 'idle';

  constructor(private readonly graphics: WebGPUGraphics) {
    this.material.colorNode = texture(this.target.texture).rgb;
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

  async render(scene: Scene, camera: Camera, stats?: NodeStats | Stats, reflection?: () => boolean) {
    if (!this.live()) return;
    const { nodes: renderer, device } = this.graphics;
    if (reflection) {
      this.stage = 'reflection';
      if (reflection()) await device.queue.onSubmittedWorkDone();
      if (!this.live()) return;
    }
    renderer.setRenderTarget(this.target);
    try {
      if (!this.compiled) {
        this.stage = 'compile';
        await renderer.compileAsync(scene, camera);
        await device.queue.onSubmittedWorkDone();
        if (!this.live()) return;
        this.compiled = true;
      }
      this.stage = 'scene';
      stats?.begin();
      renderer.render(scene, camera);
      await device.queue.onSubmittedWorkDone();
      if (!this.live()) return;
      stats?.drew('main');
      stats?.end();
    } finally {
      if (!this.disposed) renderer.setRenderTarget(null);
    }
    if (!this.live()) return;
    this.stage = 'present';
    this.quad.render(renderer);
    await device.queue.onSubmittedWorkDone();
    if (this.live()) { this.stage = 'presented'; this.presented++; }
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
