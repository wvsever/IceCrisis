import { AlwaysDepth, Matrix4, NoBlending, Texture, type RenderTarget } from 'three';
import { NodeMaterial, QuadMesh, type WebGPURenderer } from 'three/webgpu';
import { Fn, outputStruct, property, texture, uniform, uv, type N } from './tsl';

/**
 * A place for a picture that comes later. Until then it holds its own empty picture, `none`: three.js makes one texture of places that hold the same
 * picture while a shader is built, and they would stay one after that.
 */
export function place(): N { const node = texture(new Texture()); node.none = node.value; return node; }

/**
 * A step that works on the whole picture. `at` runs from 0 to 1, from the top left corner, on both backends: what is painted at `at` is read back at `at`.
 * `more`: for a target of several pictures, the `property` of four numbers in which `paint` leaves each picture after the first.
 * `depth`: paints only depth, over whatever is there.
 * Every input becomes `u.name`: a texture (or null, for one that comes later) or a number, vector, colour or matrix.
 */
export class Step {
  readonly u: Record<string, N>;
  private readonly quad: QuadMesh; private readonly material = new NodeMaterial();
  constructor(inputs: Record<string, unknown>, paint: (u: Record<string, N>, at: N) => N, more: readonly string[] = [], depth?: (u: Record<string, N>, at: N) => N) {
    this.u = Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v === null ? place() : (v as Texture).isTexture ? texture(v) : (v as N).isNode ? v : uniform(v)]));
    Object.assign(this.material, { depthTest: false, depthWrite: false, blending: NoBlending, fog: false, lights: false });
    const first = Fn(() => paint(this.u, uv()))(); this.material.fragmentNode = more.length ? outputStruct(first, ...more.map((m) => property('vec4', m))) : first;
    if (depth) Object.assign(this.material, { depthTest: true, depthWrite: true, depthFunc: AlwaysDepth, colorWrite: false, depthNode: Fn(() => depth(this.u, uv()))() });
    this.quad = new QuadMesh(this.material);
  }
  /** `to`: null for the page itself. */
  draw(renderer: WebGPURenderer, to: RenderTarget | null, values: Record<string, unknown> = {}) {
    for (const [k, v] of Object.entries(values)) this.u[k].value = v ?? this.u[k].none;
    renderer.setRenderTarget(to); this.quad.render(renderer);
  }
  dispose() { this.material.dispose(); }
}

/** From the space of a camera's projection to a place in its picture: x and y from 0 to 1 from the top left corner, z the depth as it is stored. The backends count depth differently. */
export function toPicture(renderer: WebGPURenderer): Matrix4 {
  return renderer.coordinateSystem === 2001 ? new Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1) : new Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
}
