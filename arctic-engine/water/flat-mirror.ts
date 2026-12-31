/** What stands on and above the water, seen in it: the scene itself, drawn from below the water into a smaller picture before each frame. For what is near; far things can do with coarse-mirror.ts. */
import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, RenderTarget, Vector2, type Object3D, type Scene } from 'three';
import { texture, uniform, vec2, vec4 } from 'three/tsl';
import { RendererUtils, type Node, type WebGPURenderer } from 'three/webgpu';
import type { Releasable } from '../contracts/memory.ts';
import { clipBelow, intoMirror } from './mirror-camera.ts';
import type { Reflections } from './reflections.ts';

type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
const STATE = RendererUtils as unknown as { resetRendererState(r: WebGPURenderer, s?: object): object; restoreRendererState(r: WebGPURenderer, s: object): void };
/** Metres above the water from which things are drawn, so that no waterline shows. */
const ABOVE = 0.02;

export interface FlatMirrorOptions {
  /** Points of the screen for one point of the picture, on each side. */ shrink?: number;
  /** Metres above 0 at which the water lies. */ height?: number;
  /** The way back to light, where the materials of the scene give finished colours. */ light?(shown: Vec3): Vec3;
}
export interface FlatMirrorView {
  /** Must not be in the picture, such as the water itself. */ hidden: readonly Object3D[];
  /** Lamps with shadows. Those of the picture before do for this one. */ lamps: readonly { shadow: { autoUpdate: boolean } }[];
}

/** The sky is in the picture like everything else, so what `at` gives always has an alpha of 1. */
export class FlatMirror implements Reflections, Releasable {
  private readonly picture = new RenderTarget(1, 1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  private readonly look = uniform(new Matrix4()); private readonly camera = new PerspectiveCamera(); private readonly size = new Vector2();
  private readonly shrink: number; private readonly height: number; private readonly light: (shown: Vec3) => Vec3;
  constructor({ shrink = 2, height = 0, light = (shown) => shown }: FlatMirrorOptions = {}) { this.shrink = shrink; this.height = height; this.light = light; this.picture.texture.name = 'Reflection'; this.picture.texture.anisotropy = 8; }

  at(place: Vec3, smear: Vec2) {
    const seen = this.look.mul(vec4(place, 1)).toVar(), at = seen.xy.div(seen.w.max(0.05)).mul(vec2(0.5, -0.5)).add(0.5);
    return vec4(this.light((texture(this.picture.texture, at).grad(vec2(smear.x, 0), vec2(0, smear.y)) as unknown as Node<'vec4'>).rgb), 1);
  }
  render(renderer: WebGPURenderer, scene: Scene, eye: PerspectiveCamera, { hidden, lamps }: FlatMirrorView) {
    const { picture, camera, shrink, height } = this; renderer.getDrawingBufferSize(this.size); const w = Math.max(1, Math.ceil(this.size.x / shrink)), h = Math.max(1, Math.ceil(this.size.y / shrink)); if (picture.width !== w || picture.height !== h) picture.setSize(w, h);
    intoMirror(camera, eye, height); clipBelow(camera, height + ABOVE); this.look.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const were = hidden.map((o) => o.visible), auto = lamps.map((l) => l.shadow.autoUpdate), state = STATE.resetRendererState(renderer); for (const o of hidden) o.visible = false; for (const l of lamps) l.shadow.autoUpdate = false;
    renderer.setRenderTarget(picture);
    try { renderer.render(scene, camera); } finally { STATE.restoreRendererState(renderer, state); lamps.forEach((l, n) => { l.shadow.autoUpdate = auto[n]!; }); hidden.forEach((o, n) => { o.visible = were[n]!; }); }
  }
  dispose() { this.picture.dispose(); }
}
