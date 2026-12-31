/** What stands on and above the sea, seen in it: the scene itself, drawn from below the water into a smaller picture before each frame. */
import { DirectionalLight, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, PerspectiveCamera, RenderTarget, Vector2, Vector3, Vector4, WebGPUCoordinateSystem, type Object3D, type Scene } from 'three';
import { mat3, sRGBTransferEOTF, texture, uniform, vec2, vec4 } from 'three/tsl';
import { asPass, lightOf as leftOf } from '../../../arctic-engine/picture/film.ts';
import { exposure } from './finish.ts';
import { RendererUtils, type Node, type WebGPURenderer } from 'three/webgpu';

type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
const STATE = RendererUtils as unknown as { resetRendererState(r: WebGPURenderer, s?: object): object; restoreRendererState(r: WebGPURenderer, s: object): void };
/** Things on this layer are not mirrored: what is too fine to be seen in broken water, or lies flat on the ice. Every camera of the game sees it. */
export const FINE = 1;
/** Points of the screen for one point of the picture, on each side. */
const SHRINK = 2;
const picture = new RenderTarget(1, 1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }); picture.texture.name = 'Reflection'; picture.texture.anisotropy = 8;
const look = uniform(new Matrix4());

// The scene gives finished colours (see film.ts of Ice Race). Water needs the light again, so this goes the way of the film backwards.
const inverse = (...m: [number, number, number, number, number, number, number, number, number]) => { const e = new Matrix3().set(...m).invert().elements; return mat3(e[0], e[3], e[6], e[1], e[4], e[7], e[2], e[5], e[8]) as unknown as Node<'mat3'>; };
const INPUT = inverse(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777), OUTPUT = inverse(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602), EXPOSURE = 0.95;
export const lightOf = (shown: Vec3): Vec3 => asPass((pass) => {
  // For the last pass materials leave their light in a way that is simpler to read.
  if (pass) return leftOf(shown.clamp(0, 0.985) as unknown as Vec3).div(exposure).max(0) as unknown as Vec3;
  const y = OUTPUT.mul(sRGBTransferEOTF(shown.clamp(0, 0.985)) as unknown as Vec3).clamp(0, 0.985).toVar() as unknown as Vec3, a = y.mul(-0.983729).add(1).toVar(), b = y.mul(-0.432951).add(0.0245786).toVar(), c = y.mul(0.238081).add(0.000090537);
  return INPUT.mul(b.negate().add(b.mul(b).add(a.mul(c).mul(4)).sqrt()).div(a.mul(2))).mul(0.6 / EXPOSURE).div(exposure).max(0) as unknown as Vec3;
});
/** The light that comes from a place in the world by way of the water, smeared by `smear`: parts of the picture sideways and upwards. */
export const mirrored = (place: Vec3, smear: Vec2): Vec3 => { const seen = look.mul(vec4(place, 1)).toVar(), at = seen.xy.div(seen.w.max(0.05)).mul(vec2(0.5, -0.5)).add(0.5); return lightOf((texture(picture.texture, at as unknown as Vec2).grad(vec2(smear.x, 0), vec2(0, smear.y)) as unknown as Node<'vec4'>).rgb as unknown as Vec3); };

export class Reflection {
  private readonly camera = new PerspectiveCamera(); private readonly size = new Vector2(); private readonly p = new Vector3(); private readonly plane = new Vector4(); private readonly corner = new Vector4(); private readonly m = new Matrix4();
  /** `hidden` are things that must not be in the picture, such as the water itself. */
  render(renderer: WebGPURenderer, scene: Scene, eye: PerspectiveCamera, sun: DirectionalLight, hidden: readonly Object3D[]) {
    renderer.getDrawingBufferSize(this.size); const w = Math.max(1, Math.ceil(this.size.x / SHRINK)), h = Math.max(1, Math.ceil(this.size.y / SHRINK)); if (picture.width !== w || picture.height !== h) picture.setSize(w, h);
    // The eye goes as far below the water as it is above. Left and right change places, so what faces it still does.
    const { camera, m, plane, corner } = this, e = m.copy(eye.matrixWorld).elements; for (const k of [1, 5, 9, 13]) e[k]! *= -1; for (const k of [0, 1, 2]) e[k]! *= -1;
    camera.coordinateSystem = eye.coordinateSystem; camera.near = eye.near; camera.far = eye.far; camera.fov = eye.fov; camera.aspect = eye.aspect;
    m.decompose(camera.position, camera.quaternion, camera.scale); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const q = camera.projectionMatrix.copy(eye.projectionMatrix).elements; q[8]! *= -1; q[12]! *= -1; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // The front of its view lies along the water (Lengyel, oblique near plane), so nothing under water gets in.
    this.p.set(0, 1, 0).transformDirection(camera.matrixWorldInverse); const d = -this.p.dot(new Vector3(0, 0.02, 0).applyMatrix4(camera.matrixWorldInverse)); plane.set(this.p.x, this.p.y, this.p.z, d);
    corner.set((Math.sign(plane.x) + q[8]!) / q[0]!, (Math.sign(plane.y) + q[9]!) / q[5]!, -1, (1 + q[10]!) / q[14]!);
    const half = renderer.coordinateSystem === WebGPUCoordinateSystem; plane.multiplyScalar((half ? 1 : 2) / plane.dot(corner)); q[2] = plane.x; q[6] = plane.y; q[10] = half ? plane.z : plane.z + 1; q[14] = plane.w;
    look.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    const were = hidden.map((o) => o.visible), auto = sun.shadow.autoUpdate, state = STATE.resetRendererState(renderer); for (const o of hidden) o.visible = false;
    // The shadows of the picture before do for this one.
    sun.shadow.autoUpdate = false; renderer.setRenderTarget(picture);
    try { renderer.render(scene, camera); } finally { STATE.restoreRendererState(renderer, state); sun.shadow.autoUpdate = auto; hidden.forEach((o, n) => { o.visible = were[n]!; }); }
  }
}
