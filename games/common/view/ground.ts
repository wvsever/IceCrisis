/** How high the ice stands around the camera, as a picture seen from above, so that things in the air can follow it on the graphics card. */
import { HalfFloatType, LinearFilter, NoBlending, OrthographicCamera, RedFormat, RenderTarget, Scene, Vector2, type Object3D, type Vector3 } from 'three';
import { float, positionWorld, texture, uniform, vec2, vec4 } from 'three/tsl';
import { NodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';

type F = Node<'float'>;
const WIDE = 80, SIZE = 256, target = new RenderTarget(SIZE, SIZE, { format: RedFormat, type: HalfFloatType, generateMipmaps: false }), middle = uniform(new Vector2());
target.texture.minFilter = target.texture.magFilter = LinearFilter;
/** Metres above the sea of the ice at this place (rows of the picture run along z, on both backends): 0 where there is water, and outside the picture. */
export const groundAt = (x: F, z: F) => texture(target.texture, vec2(x.sub(middle.x).div(WIDE).add(0.5), z.sub(middle.y).div(WIDE).add(0.5))).level(float(0)).r as unknown as F;

const eye = new OrthographicCamera(-WIDE / 2, WIDE / 2, WIDE / 2, -WIDE / 2, 1, 80), above = new Scene(), height = new NodeMaterial(); let turn = 0;
height.blending = NoBlending; height.fog = false; height.lights = false; height.fragmentNode = vec4(positionWorld.y, 0, 0, 1); above.overrideMaterial = height; eye.up.set(0, 0, -1);
/** Ice drifts slowly, so one picture in three is often enough. */
export function seeGround(renderer: WebGPURenderer, ice: Object3D, at: Vector3) {
  if (turn++ % 3) return; const step = WIDE / SIZE; middle.value.set(Math.round(at.x / step) * step, Math.round(at.z / step) * step);
  eye.position.set(middle.value.x, 50, middle.value.y); eye.lookAt(middle.value.x, 0, middle.value.y); eye.updateMatrixWorld();
  // The ice stays where it is in its own scene, and is only borrowed here.
  above.children = [ice]; const before = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.render(above, eye); renderer.setRenderTarget(before);
}
