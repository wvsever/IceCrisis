import { DataTexture, DataUtils, DepthTexture, HalfFloatType, LinearFilter, Matrix4, PerspectiveCamera, Plane, RenderTarget, RGBAFormat, Vector2, Vector3, Vector4, type Camera, type Object3D, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { CULL, dips, Held, without } from './light-cull';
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
    const w = Math.ceil(size.x * 0.6), h = Math.ceil(size.y * 0.6); over.setSize(w, h); under.setSize(w, h); MIRROR.size.value.set(w, h);
    const half = toPicture(renderer), target = renderer.getRenderTarget(), ao = SHARE.ao.value, hide = [...this.water, ...this.small], shown = hide.map((o) => o.visible);
    this.busy = true; SHARE.quick.value = 1; for (const o of hide) o.visible = false; SHARE.ao.value = open; MIRROR.map.value = blank; eye.coordinateSystem = renderer.coordinateSystem;
    const show = (to: RenderTarget, only?: (o: Object3D) => boolean, real?: Camera) => { renderer.setRenderTarget(to); without(renderer, 0.012, () => renderer.render(this.scene, eye), only, real); };
    // From below the mirror, looking up the same way.
    const at = camera.position, ahead = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(at); eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion); eye.up.y *= -1;
    eye.position.set(at.x, 2 * high - at.y, at.z); eye.lookAt(ahead.x, 2 * high - ahead.y, ahead.z); eye.near = camera.near; eye.far = camera.far; eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix);
    MIRROR.matrix.value.copy(half).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    clip(eye, new Plane(new Vector3(0, 1, 0), -high + 0.02)); show(over, undefined, camera);
    if (below) {
      eye.position.copy(at); eye.quaternion.copy(camera.quaternion); eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix);
      clip(eye, new Plane(new Vector3(0, -1, 0), high + 0.04));
      MIRROR.screen.value.copy(half).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse); MIRROR.back.value.copy(MIRROR.screen.value).invert(); CULL.later = true; try { show(under, (o) => dips(o, high)); } finally { CULL.later = false; }
    }
    hide.forEach((o, n) => { o.visible = shown[n]!; }); renderer.setRenderTarget(target); SHARE.ao.value = ao; SHARE.quick.value = 0; this.busy = false;
    MIRROR.map.value = over.texture; MIRROR.high.value = high; MIRROR.on.value = 1; MIRROR.sees.value = below ? 1 : 0;
  }
}
/** Bends the near plane of the camera so that nothing before the plane is drawn (after Eric Lengyel). Depth starts at 0 on WebGPU and at -1 on WebGL. */
function clip(camera: PerspectiveCamera, world: Plane) {
  const plane = world.applyMatrix4(camera.matrixWorldInverse), p = camera.projectionMatrix.elements, c = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), whole = camera.coordinateSystem === 2001;
  const q = new Vector4((Math.sign(c.x) + p[8]!) / p[0]!, (Math.sign(c.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!); c.multiplyScalar((whole ? 1 : 2) / c.dot(q));
  p[2] = c.x; p[6] = c.y; p[10] = c.z + (whole ? 0 : 1); p[14] = c.w; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
