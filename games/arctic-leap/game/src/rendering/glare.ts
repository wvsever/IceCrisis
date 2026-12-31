import { HalfFloatType, type Camera, type Texture } from 'three';
import { MeshBasicNodeMaterial, QuadMesh, RenderTarget, type Node, type WebGPURenderer } from 'three/webgpu';
import { Fn, float, luminance, max, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { Vector2 } from 'three';

type Vec2 = Node<'vec2'>;
type Vec3 = Node<'vec3'>;

/** Steps of half the size each, beginning at a quarter of the picture of the scene. */
const STEPS = 5;
/** Share of the light of a bright place that an eye or a lens spreads around it, and how much each wider ring keeps of it. */
const SPREAD = 0.20, WIDER = 0.62;
/** Brightest light that takes part, in the units of the film, so that one spark of the sun on a wave does not flash. */
const MOST = 26;

/** Light, after the exposure, from which glare can be seen, and from which it is whole. Sunlit snow stays just below: a white picture with a veil over it is
 * only milky. In the dark the eye is open wider, so the moon and the northern lights glow at less. */
export const glareKnee = (exposure: number): readonly [number, number] => exposure > 4 ? [0.55, 3.2] : [2.1, 6.5];

/** Sizes of the steps for a picture of this size. */
export const glareSizes = (width: number, height: number) =>
  Array.from({ length: STEPS }, (_, i) => [Math.max(1, Math.round(width / 4 / 2 ** i)), Math.max(1, Math.round(height / 4 / 2 ** i))] as const);

/**
 * Glare around the sun, its path on the water, wet ice and the northern lights, from the linear light of the scene.
 * What is spread around a bright place is taken away from that place, so that the picture as a whole gets no brighter.
 * Alpha of the scene is 1 everywhere but under the marks that help the player, which do not glow.
 * Nine small passes with 4 or 5 lookups; at 1920 x 1080 they write 0.35 million pixels together and hold 2.8 MB.
 */
export class Glare {
  private readonly down = Array.from({ length: STEPS }, () => step());
  private readonly up = Array.from({ length: STEPS - 1 }, () => step());
  private readonly passes: { quad: QuadMesh; target: RenderTarget; texel: { value: Vector2 }; from: () => { width: number; height: number } }[] = [];
  private readonly exposure = uniform(1);
  private readonly knee = uniform(new Vector2(...glareKnee(1)));

  constructor(private readonly scene: RenderTarget) {
    const add = (target: RenderTarget, from: () => { width: number; height: number }, look: (texel: Vec2) => Vec3) => {
      const texel = uniform(new Vector2(1, 1)), material = new MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, fog: false, toneMapped: false });
      material.colorNode = vec4(look(texel as unknown as Vec2), 1);
      this.passes.push({ quad: new QuadMesh(material), target, texel, from });
    };
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
    add(this.down[0]!, () => this.scene, (texel) => Fn(() => {
      // Each lookup is the mean of four pixels, so the four cover sixteen. Sparks count less than calm light, or they would flicker.
      const sum = vec4(0).toVar();
      for (const [x, y] of corners) {
        const c = texture(this.scene.texture, uv().add(texel.mul(vec2(x, y)))).toVar();
        const light = this.bright(c.rgb, c.a).toVar(), weight = luminance(light).mul(this.exposure).add(1).reciprocal();
        sum.addAssign(vec4(light, 1).mul(weight));
      }
      return sum.rgb.div(sum.a);
    })());
    for (let i = 1; i < STEPS; i++) {
      const source = this.down[i - 1]!;
      add(this.down[i]!, () => source, (texel) => {
        const middle: Vec3 = texture(source.texture, uv()).rgb.mul(4);
        return corners.reduce<Vec3>((sum, [x, y]) => sum.add(texture(source.texture, uv().add(texel.mul(vec2(x, y)))).rgb), middle).div(8);
      });
    }
    for (let i = STEPS - 2; i >= 0; i--) {
      const wide = i === STEPS - 2 ? this.down[STEPS - 1]! : this.up[i + 1]!, own = this.down[i]!;
      add(this.up[i]!, () => wide, (texel) => corners.reduce<Vec3>((sum, [x, y]) => sum.add(texture(wide.texture, uv().add(texel.mul(vec2(x, y)).mul(0.75))).rgb), vec3(0))
        .mul(0.25 * WIDER).add(texture(own.texture, uv()).rgb.mul(1 - WIDER)));
    }
  }

  /** The part of a pixel's light that takes part. */
  private bright(color: Vec3, alpha: Node<'float'>): Vec3 {
    const shown = luminance(color).mul(this.exposure).toVar();
    return color.mul(smoothstep(this.knee.x, this.knee.y, shown)).mul(float(MOST).div(max(shown, MOST))).mul(alpha.clamp(0, 1));
  }

  /** The light of the scene at a pixel with the glare of everything around it. */
  over(color: Vec3, alpha: Node<'float'>): Vec3 {
    return color.sub(this.bright(color, alpha).mul(SPREAD)).add(texture(this.up[0]!.texture, uv()).rgb.mul(SPREAD));
  }

  /** Follows the size of the picture of the scene. */
  resize() {
    const sizes = glareSizes(this.scene.width, this.scene.height);
    for (const chain of [this.down, this.up]) chain.forEach((target, i) => { if (target.width !== sizes[i]![0] || target.height !== sizes[i]![1]) target.setSize(...sizes[i]!); });
    for (const { texel, from } of this.passes) { const { width, height } = from(); texel.value.set(1 / width, 1 / height); }
  }

  expose(exposure: number) {
    this.exposure.value = exposure;
    this.knee.value.set(...glareKnee(exposure));
  }

  /** Makes the pipelines. Leaves the target of the renderer as it was. */
  async prepare(renderer: WebGPURenderer) {
    const before = renderer.getRenderTarget(), made: Promise<unknown>[] = [];
    try {
      for (const { quad, target } of this.passes) { renderer.setRenderTarget(target); made.push(renderer.compileAsync(quad, quad.camera as Camera)); }
    } finally { renderer.setRenderTarget(before); }
    await Promise.all(made);
  }

  draw(renderer: WebGPURenderer) {
    const before = renderer.getRenderTarget();
    try {
      for (const { quad, target } of this.passes) { renderer.setRenderTarget(target); quad.render(renderer); }
    } finally { renderer.setRenderTarget(before); }
  }

  get textures(): readonly Texture[] { return [...this.down, ...this.up].map((t) => t.texture); }

  dispose() {
    for (const { quad } of this.passes) (quad.material as MeshBasicNodeMaterial).dispose();
    for (const target of [...this.down, ...this.up]) target.dispose();
  }
}

const step = () => new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
