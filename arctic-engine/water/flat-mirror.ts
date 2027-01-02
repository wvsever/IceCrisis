/** What stands on and above the water, seen in it: the scene itself, drawn from below the water into a smaller picture before each frame. For what is near; far things can do with coarse-mirror.ts. */
import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, RenderTarget, Vector2, type Object3D, type Scene } from 'three';
import { texture, uniform, vec2, vec4 } from 'three/tsl';
import { aside } from '../gpu/three-internals.ts';
import type { Node, WebGPURenderer } from 'three/webgpu';
import type { Releasable } from '../contracts/memory.ts';
import { clipBelow, intoMirror } from './mirror-camera.ts';
import { reflectionProjection, type Reflections } from './reflections.ts';

type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
/** Metres above the water from which things are drawn, so that no waterline shows. */
const ABOVE = 0.02;
/** The picture shows this much more than the eye sees, because waves also show what stands just outside the view. */
const WIDER = 1.07;

export interface FlatMirrorOptions {
  /** Points of the screen for one point of the picture, on each side. */ shrink?: number;
  /** Metres above 0 at which the water lies. */ height?: number;
  /** The way back to light, where the materials of the scene give finished colours. */ light?(shown: Vec3): Vec3;
}
export interface FlatMirrorView {
  /** Must not be in the picture, such as the water itself. */ hidden: readonly Object3D[];
  /** Lamps with shadows. Those of the picture before do for this one. */ lamps: readonly { shadow: { autoUpdate: boolean } }[];
}

/** The sky is in the picture like everything else. Alpha is capture confidence, including a roughness-dependent fade at its edges. */
export class FlatMirror implements Reflections, Releasable {
  private readonly picture = new RenderTarget(1, 1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  private readonly ready = uniform(0); private readonly look = uniform(new Matrix4()); private readonly camera = new PerspectiveCamera(); private readonly size = new Vector2();
  private readonly shrink: number; private readonly height: number; private readonly light: (shown: Vec3) => Vec3;
  constructor({ shrink = 2, height = 0, light = (shown) => shown }: FlatMirrorOptions = {}) { if (!Number.isFinite(shrink) || shrink < 1 || !Number.isFinite(height)) throw new Error('Invalid flat mirror options'); this.shrink = shrink; this.height = height; this.light = light; this.picture.texture.name = 'Reflection'; this.picture.texture.anisotropy = 8; }

  at(place: Vec3, smear: Vec2) {
    const blur = smear.div(WIDER).toVar(), { uv, confidence } = reflectionProjection(this.look.mul(vec4(place, 1)), blur as unknown as Vec2, this.ready);
    const light = this.light((texture(this.picture.texture, uv).grad(vec2(blur.x, 0), vec2(0, blur.y)) as unknown as Node<'vec4'>).rgb);
    return vec4(light.mul(confidence), confidence);
  }
  render(renderer: WebGPURenderer, scene: Scene, eye: PerspectiveCamera, { hidden, lamps }: FlatMirrorView) {
    const { picture, camera, shrink, height } = this;
    this.ready.value = 0;
    intoMirror(camera, eye, height);
    const q = camera.projectionMatrix.elements; for (const k of [0, 4, 8, 12, 1, 5, 9, 13]) q[k]! /= WIDER; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // A mirror behind or on the clipping plane cannot produce a valid image.
    if (!clipBelow(camera, height + ABOVE)) return;
    renderer.getDrawingBufferSize(this.size); const w = Math.max(1, Math.ceil(this.size.x * WIDER / shrink)), h = Math.max(1, Math.ceil(this.size.y * WIDER / shrink)); if (picture.width !== w || picture.height !== h) picture.setSize(w, h);
    this.look.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const objects = [...new Set(hidden)], lights = [...new Set(lamps)];
    const were = objects.map((o) => o.visible), auto = lights.map((l) => l.shadow.autoUpdate), back = aside(renderer);
    try {
      for (const o of objects) o.visible = false;
      for (const l of lights) l.shadow.autoUpdate = false;
      renderer.setRenderTarget(picture);
      renderer.render(scene, camera);
    } finally {
      try { back(); } finally {
        lights.forEach((l, n) => { l.shadow.autoUpdate = auto[n]!; });
        objects.forEach((o, n) => { o.visible = were[n]!; });
      }
    }
    this.ready.value = 1;
  }
  dispose() { this.ready.value = 0; this.picture.dispose(); }
}
