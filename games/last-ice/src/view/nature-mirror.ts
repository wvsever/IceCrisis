import { DataTexture, DataUtils, DepthTexture, HalfFloatType, LinearFilter, Matrix4, PerspectiveCamera, RenderTarget, RGBAFormat, Vector2, type Camera, type Object3D, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { clipAbove, clipBelow, intoMirror } from '../../../../arctic-engine/water/mirror-camera.ts';
import { CULL, dips, Held, without } from './light-cull';
import { inFront } from './light-first';
import { toPicture } from './light-screen';
import { SHARE } from './light-shade';
import { texture, uniform } from './tsl';

/** The scene as the nearest water (or wet floor) mirrors it, and as it looks below that water. There is only ever one of each, whatever level is drawn. */
const over = new RenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, samples: 4 }), under = new RenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, depthTexture: new DepthTexture(4, 4) });
/** What ice reads while the mirror itself is drawn: a picture cannot be read and drawn at once. */
const blank = new DataTexture(new Uint16Array(4), 1, 1, RGBAFormat, HalfFloatType); blank.minFilter = blank.magFilter = LinearFilter; blank.needsUpdate = true;
/** Stands in for how open everything is, which is only known for the main picture: all open, and nothing near for particles to touch. */
const open = new DataTexture(new Uint16Array([1, 9000, 0, 1].map((v) => DataUtils.toHalfFloat(v))), 1, 1, RGBAFormat, HalfFloatType); open.needsUpdate = true;

/** Shared by water and ice; `on` is 0 while there is no mirror. Places in both pictures run from 0 to 1, from the top left corner. */
export const MIRROR = {
  map: texture(blank), matrix: uniform(new Matrix4()), /** Height of the mirror. */ high: uniform(0), on: uniform(0),
  below: texture(under.texture), depth: texture(under.depthTexture), /** Points in the picture. */ size: uniform(new Vector2(4, 4)), screen: uniform(new Matrix4()), back: uniform(new Matrix4()), sees: uniform(0),
};

/** Draws both pictures before the scene itself is drawn. */
export class Mirrors {
  private readonly eye = new PerspectiveCamera();
  private camera: PerspectiveCamera | undefined;
  private busy = false; private readonly held = new Held();
  constructor(private readonly renderer: WebGPURenderer, private readonly scene: Scene, /** Not drawn into the pictures: the water itself, and what is too small. */ private readonly water: Object3D[], private readonly small: Object3D[]) {
    // A new level starts without the pictures of the last one.
    MIRROR.on.value = MIRROR.sees.value = 0;
  }
  /** Remembers the camera of the main picture; called by something that is always in view. */
  seen(camera: Camera) { if (!this.busy && camera instanceof PerspectiveCamera) this.camera = camera; }

  /** `high`: height of the mirror, or undefined for none. */
  draw(high: number | undefined, below: boolean) {
    const { renderer, camera, eye } = this;
    if (high === undefined || !camera || camera.position.y < high + 0.05) { MIRROR.on.value = MIRROR.sees.value = 0; this.held.drop(); return; }
    const size = renderer.getDrawingBufferSize(new Vector2()); if (!this.held.due(camera, `${high} ${below} ${size.x} ${size.y}`)) return;
    camera.updateMatrixWorld(); MIRROR.on.value = MIRROR.sees.value = 0;
    /* Ice is never quite flat, so what it mirrors is soft in any case. */ const part = below ? 0.6 : 0.35, w = Math.ceil(size.x * part), h = Math.ceil(size.y * part); over.setSize(w, h); under.setSize(w, h); MIRROR.size.value.set(w, h);
    const half = toPicture(renderer), target = renderer.getRenderTarget(), ao = SHARE.ao.value, hide = [...this.water, ...this.small], shown = hide.map((o) => o.visible);
    this.busy = true; SHARE.quick.value = 1; for (const o of hide) o.visible = false; SHARE.ao.value = open; MIRROR.map.value = blank;
    const show = (to: RenderTarget, fine: number, only?: (o: Object3D) => boolean, real?: Camera) => { renderer.setRenderTarget(to); const all = () => without(renderer, 0.012, () => renderer.render(this.scene, eye), only, real, fine); if (real && !SHARE.lite.value) inFront(renderer, this.scene, eye, fine, all, real); else all(); };
    intoMirror(eye, camera, high);
    MIRROR.matrix.value.copy(half).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    clipBelow(eye, high - 0.02); show(over, 0.003, undefined, camera);
    if (below) {
      eye.position.copy(camera.position); eye.quaternion.copy(camera.quaternion); eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix);
      clipAbove(eye, high + 0.04);
      MIRROR.screen.value.copy(half).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse); MIRROR.back.value.copy(MIRROR.screen.value).invert(); CULL.later = true; try { show(under, 0.004, (o) => dips(o, high)); } finally { CULL.later = false; }
    }
    hide.forEach((o, n) => { o.visible = shown[n]!; }); renderer.setRenderTarget(target); SHARE.ao.value = ao; SHARE.quick.value = 0; this.busy = false;
    MIRROR.map.value = over.texture; MIRROR.high.value = high; MIRROR.on.value = 1; MIRROR.sees.value = below ? 1 : 0;
  }
}
