import { DepthTexture, HalfFloatType, LinearFilter, Matrix4, PerspectiveCamera, Plane, Vector2, Vector3, Vector4, WebGLRenderTarget, type Camera, type Object3D, type Scene, type Texture, type WebGLRenderer } from 'three';

/** The scene as the nearest water (or wet floor) mirrors it, and as it looks below that water. Shared by water and ice; `on` is 0 while it is not drawn. */
export const MIRROR = {
  map: { value: null as Texture | null }, matrix: { value: new Matrix4() }, /** Height of the mirror. */ high: { value: 0 }, on: { value: 0 },
  below: { value: null as Texture | null }, depth: { value: null as Texture | null }, screen: { value: new Matrix4() }, back: { value: new Matrix4() }, sees: { value: 0 },
};
const HALF = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** Draws both pictures before the scene itself is drawn. */
export class Mirrors {
  private readonly over = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 0, generateMipmaps: false, minFilter: LinearFilter });
  private readonly under = new WebGLRenderTarget(4, 4, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, depthTexture: new DepthTexture(4, 4) });
  private readonly eye = new PerspectiveCamera();
  private camera: PerspectiveCamera | undefined;
  private busy = false;
  constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene, /** Not drawn into the pictures: the water itself, and what is too small. */ private readonly water: Object3D[], private readonly small: Object3D[]) {
    // A new level starts without the pictures of the last one.
    MIRROR.on.value = MIRROR.sees.value = 0;
  }
  /** Remembers the camera of the main picture; called by something that is always in view. */
  seen(camera: Camera) { if (!this.busy && camera instanceof PerspectiveCamera) this.camera = camera; }

  /** `high`: height of the mirror, or undefined for none. */
  draw(high: number | undefined, below: boolean) {
    const { renderer, camera, eye, over, under } = this; MIRROR.on.value = MIRROR.sees.value = 0; MIRROR.map.value = MIRROR.below.value = MIRROR.depth.value = null;
    if (high === undefined || !camera || camera.position.y < high + 0.05) return;
    camera.updateMatrixWorld();
    const size = renderer.getDrawingBufferSize(new Vector2()), w = Math.ceil(size.x * 0.6), h = Math.ceil(size.y * 0.6); over.setSize(w, h); under.setSize(w, h);
    const target = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, hide = [...this.water, ...this.small], shown = hide.map((o) => o.visible); this.busy = true; renderer.shadowMap.autoUpdate = false; for (const o of hide) o.visible = false;
    const show = (to: WebGLRenderTarget) => { renderer.setRenderTarget(to); renderer.clear(); renderer.render(this.scene, eye); };
    // From below the mirror, looking up the same way.
    const at = camera.position, ahead = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(at); eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion); eye.up.y *= -1;
    eye.position.set(at.x, 2 * high - at.y, at.z); eye.lookAt(ahead.x, 2 * high - ahead.y, ahead.z); eye.near = camera.near; eye.far = camera.far; eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix);
    MIRROR.matrix.value.copy(HALF).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    clip(eye, new Plane(new Vector3(0, 1, 0), -high + 0.02)); show(over);
    if (below) {
      eye.position.copy(at); eye.quaternion.copy(camera.quaternion); eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix);
      clip(eye, new Plane(new Vector3(0, -1, 0), high + 0.04));
      MIRROR.screen.value.copy(HALF).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse); MIRROR.back.value.copy(MIRROR.screen.value).invert(); show(under);
    }
    hide.forEach((o, n) => { o.visible = shown[n]!; }); renderer.shadowMap.autoUpdate = shadows; renderer.setRenderTarget(target); this.busy = false;
    MIRROR.map.value = over.texture; MIRROR.high.value = high; MIRROR.on.value = 1;
    if (below) { MIRROR.below.value = under.texture; MIRROR.depth.value = under.depthTexture; MIRROR.sees.value = 1; }
  }
}
/** Bends the near plane of the camera so that nothing before the plane is drawn (after Eric Lengyel). */
function clip(camera: PerspectiveCamera, world: Plane) {
  const plane = world.applyMatrix4(camera.matrixWorldInverse), p = camera.projectionMatrix.elements, c = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  const q = new Vector4((Math.sign(c.x) + p[8]!) / p[0]!, (Math.sign(c.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!); c.multiplyScalar(2 / c.dot(q));
  p[2] = c.x; p[6] = c.y; p[10] = c.z + 1; p[14] = c.w; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
