import type { DepthTexture, LightShadow } from 'three';
import type { Node } from 'three/webgpu';
import { float, Fn, If, ivec2, reference, renderGroup, texture, textureLoad, vec2, vec4 } from 'three/tsl';

/** Materials with this mark in `userData` get a shadow that is sharp where something stands on them and softer further away. */
export const SOFT_SHADOW = 'softSunShadow';

/** Metres between two steps of the depth of the sun's camera, from its near to its far side. */
export const sunDepthMetres = ({ camera }: LightShadow) => (camera as { far?: number }).far! - (camera as { near?: number }).near!;

/**
 * How wide the edge of a shadow is at this distance behind what throws it, in shares of the usual width.
 * Much wider than under the real sun, whose edges are finer than the shadow map; only the way it grows is that of nature.
 */
export const EDGE = { least: 0.2, perMetre: 0.85, most: 2.2 } as const;
export const edgeShare = (metres: number) => Math.min(EDGE.most, Math.max(EDGE.least, metres * EDGE.perMetre));

/** Places spread evenly over a disc of radius 1, always the same ones: turned for every pixel, they would show as a grid of dots. */
export const discPlaces = (count: number): readonly (readonly [number, number])[] => Array.from({ length: count }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / count), a = i * Math.PI * (3 - Math.sqrt(5));
  return [r * Math.cos(a), r * Math.sin(a)];
});

type Inputs = { depthTexture: DepthTexture; shadowCoord: Node<'vec3'>; shadow: LightShadow };
type Compared = { gather(): Compared; compare(depth: Node<'float'>): unknown };

/**
 * Filter of the sun's shadow map. On the ice it first looks how far away what throws the shadow is: 8 plain reads, and in full
 * light nothing more. Near a shadow it compares `places` times 2 x 2 texels and blends them itself, so the steps of the map do not show.
 * Everything else, such as the many layers of the coat, compares at five fixed places as before.
 */
export function sunShadowFilter(places: number) {
  const near = discPlaces(8), wide = discPlaces(places), few = discPlaces(5);
  return Fn((inputs: unknown, builder: { renderer?: { backend?: unknown }; material?: { userData?: Record<string, unknown> } | null }) => {
    const { depthTexture, shadowCoord, shadow } = inputs as Inputs;
    const size = reference('mapSize', 'vec2', shadow as never).setGroup(renderGroup) as unknown as Node<'vec2'>;
    const radius = (reference('radius', 'float', shadow as never).setGroup(renderGroup) as unknown as Node<'float'>).div(size.x);
    const at = shadowCoord.xy, depth = shadowCoord.z;
    // WebGL 2 can neither read a shadow map plainly nor compare four texels at once.
    if (!builder.material?.userData?.[SOFT_SHADOW] || !(builder.renderer?.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend)
      return few.map(([x, y]) => (texture(depthTexture, at.add(vec2(x, y).mul(radius))) as unknown as { compare(d: Node<'float'>): Node<'float'> }).compare(depth))
        .reduce((a, b) => a.add(b)).div(few.length);
    const light = float(1).toVar(), place = at.toVar(), z = depth.toVar();
    // Outer places count less, so that something new comes in gently.
    const found = near.map(([x, y], i): Node<'vec2'> => {
      const there = (textureLoad(depthTexture, ivec2(place.add(vec2(x, y).mul(radius).mul(EDGE.most)).mul(size)) as never) as unknown as Node<'float'>).x;
      const covers = there.lessThan(z).select(float(1 - 0.75 * (i + 0.5) / near.length), float(0));
      return vec2(covers, covers.mul(z.sub(there)));
    }).reduce((a, b) => a.add(b)).toVar();
    If(found.x.greaterThan(0), () => {
      const share = found.y.div(found.x).mul(sunDepthMetres(shadow) * EDGE.perMetre).clamp(EDGE.least, EDGE.most);
      const reach = radius.mul(share).max(float(1.1).div(size.x)).toVar();
      let sum: Node<'float'> = float(0), total = 0;
      for (const [x, y] of wide) {
        const texel = place.add(vec2(x, y).mul(reach)).mul(size).sub(0.5).toVar(), corner = texel.floor().toVar(), part = texel.sub(corner).toVar();
        // In the order in which the four texels come: below left, below right, above right, above left.
        const four = (texture(depthTexture, corner.add(1).div(size)) as unknown as Compared).gather().compare(z) as Node<'vec4'>;
        const weight = 1 - 0.55 * (x * x + y * y);
        total += weight;
        sum = sum.add(four.dot(vec4(part.x.oneMinus().mul(part.y), part.x.mul(part.y), part.x.mul(part.y.oneMinus()), part.x.oneMinus().mul(part.y.oneMinus()))).mul(weight));
      }
      light.assign(sum.div(total));
    });
    return light;
  });
}
