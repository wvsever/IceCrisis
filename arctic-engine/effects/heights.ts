/** How high the ice or land stands around the camera, as a picture seen from above, so that things in the air can follow it on the graphics card. */
import { HalfFloatType, LinearFilter, NoBlending, OrthographicCamera, RedFormat, RenderTarget, Scene, Vector2, type Object3D, type Vector3 } from 'three';
import { float, positionWorld, select, texture, uniform, vec2, vec4 } from 'three/tsl';
import { NodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';

type F = Node<'float'>;
/** Metres that the picture covers, and its points. */
const WIDE = 80, SIZE = 256;
export class Heights {
  private readonly target = new RenderTarget(SIZE, SIZE, { format: RedFormat, type: HalfFloatType, generateMipmaps: false }); private readonly middle = uniform(new Vector2());
  private readonly eye = new OrthographicCamera(-WIDE / 2, WIDE / 2, WIDE / 2, -WIDE / 2, 1, 80); private readonly above = new Scene(); private readonly height = new NodeMaterial(); private turn = 0;
  constructor() {
    const { target, height, above, eye } = this; target.texture.minFilter = target.texture.magFilter = LinearFilter;
    height.blending = NoBlending; height.fog = false; height.lights = false; height.fragmentNode = vec4(positionWorld.y, 0, 0, 1); above.overrideMaterial = height; eye.up.set(0, 0, -1);
  }
  /** Metres above the sea at this place (rows of the picture run along z, on both backends): 0 where there is water, and outside the picture. */
  readonly at = (x: F, z: F) => {
    const uv = vec2(x.sub(this.middle.x).div(WIDE).add(0.5), z.sub(this.middle.y).div(WIDE).add(0.5));
    const inside = uv.x.greaterThanEqual(0).and(uv.x.lessThanEqual(1)).and(uv.y.greaterThanEqual(0)).and(uv.y.lessThanEqual(1));
    // Texture samplers clamp to the edge. Never extend the last ice texel over open water.
    return select(inside, texture(this.target.texture, uv).level(float(0)).r, 0) as unknown as F;
  };
  /** Call before each picture. Ice drifts slowly, so one picture in three is often enough.
   * Prepare the ground only on a picture that actually draws the height map. */
  look(renderer: WebGPURenderer, ground: Object3D, at: Vector3, prepareGround?: () => void) {
    if (this.turn++ % 3) return;
    prepareGround?.(); const { middle, eye, above, target } = this, step = WIDE / SIZE; middle.value.set(Math.round(at.x / step) * step, Math.round(at.z / step) * step);
    eye.position.set(middle.value.x, 50, middle.value.y); eye.lookAt(middle.value.x, 0, middle.value.y); eye.updateMatrixWorld();
    // The ground stays where it is in its own scene, and is only borrowed here.
    above.children = [ground]; const before = renderer.getRenderTarget();
    try { renderer.setRenderTarget(target); renderer.render(above, eye); }
    finally { above.children = []; renderer.setRenderTarget(before); }
  }
  dispose() { this.target.dispose(); this.height.dispose(); }
}
