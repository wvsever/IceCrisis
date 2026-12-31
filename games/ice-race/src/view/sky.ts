import { BackSide, HalfFloatType, LinearFilter, NoBlending, RenderTarget, RGFormat, type Texture, type Vector3 } from 'three';
import { exp, float, Fn, If, max, mix, mx_fractal_noise_float, normalize, positionLocal, pow, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { horizon, shownOf, SUN } from './film.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
/** The map of the clouds is a disc with the horizon as its rim, a little inside the edge, so it has no seam. */
const RIM = 0.97, SIZE = 3072;

let made: { renderer: WebGPURenderer; sun: string; map: Texture } | null = null;
/**
 * The clouds, drawn once: red how thick, green how much sun is on them. Thin high ice cloud, combed out by the wind, and long
 * low banks over the far ice. Each frame reads this once, so the clouds can be as finely made as they need to be.
 */
function clouds(renderer: WebGPURenderer, sun: Vector3): Texture {
  const from = sun.toArray().join(); if (made?.renderer === renderer && made.sun === from) return made.map;
  const target = new RenderTarget(SIZE, SIZE, { format: RGFormat, depthBuffer: false, generateMipmaps: false }), noise = (p: Node, octaves: number, shrink = 0.52) => mx_fractal_noise_float(p as Vec3, octaves, 2.07, shrink) as unknown as Float;
  target.texture.minFilter = target.texture.magFilter = LinearFilter;
  const toSun = vec3(sun.x, sun.y, sun.z);
  /** Thickness of the clouds in a direction. */
  const thick = Fn(([n]: [Vec3]) => {
    const h = max(n.y, 0).toVar(), p = n.xz.div(h.add(0.2)).mul(1.3).toVar();
    // No finer than a few points of the map, or the threads turn into steps.
    // High: long threads along the wind that curl a little, in fields with open sky between them.
    const wind = vec2(p.x.mul(0.86).add(p.y.mul(0.51)), p.y.mul(0.86).sub(p.x.mul(0.51))).toVar(), bend = noise(vec3(wind.mul(0.55), 3.1), 2).toVar();
    const field = noise(vec3(wind.mul(vec2(0.3, 0.5)), 7.7), 3), thread = noise(vec3(wind.x.mul(0.62).add(bend.mul(0.5)), wind.y.mul(2.6).add(bend.mul(0.55)), 1.3), 5, 0.66);
    const high = smoothstep(0.02, 0.95, field.mul(1.15).add(thread.mul(0.62)).add(0.02)).mul(smoothstep(0.03, 0.2, h)).mul(0.62);
    // Low: flat banks that thin out upwards; seen from the side, so they are laid out by height and not by distance.
    const round = normalize(n.xz).toVar(), lump = noise(vec3(round.mul(3.1), h.mul(17)), 4, 0.58).add(noise(vec3(round.mul(1.25), h.mul(5).add(9)), 2).mul(0.9));
    const low = smoothstep(0.1, 0.5, lump.add(0.13).sub(h.sub(0.085).abs().mul(3.6))).mul(smoothstep(0.004, 0.035, h)).mul(0.85);
    return vec2(high, low);
  });
  // First how thick they are everywhere, and then the light, which needs that at three places. Outside the disc there is nothing to work out.
  const deep = new RenderTarget(SIZE, SIZE, { format: RGFormat, type: HalfFloatType, depthBuffer: false, generateMipmaps: false }); deep.texture.minFilter = deep.texture.magFilter = LinearFilter;
  const disc = () => { const q = uv().sub(0.5).mul(2 / RIM).toVar(), r = q.dot(q).toVar(); return { r, n: vec3(q.x.mul(2), float(1).sub(r), q.y.mul(2)).div(r.add(1)).toVar() as unknown as Vec3 }; };
  const pass = (to: RenderTarget, node: Node) => { const m = new NodeMaterial(); m.blending = NoBlending; m.depthTest = m.depthWrite = false; m.fragmentNode = node; quad.material = m; renderer.setRenderTarget(to); quad.render(renderer); m.dispose(); };
  const before = renderer.getRenderTarget(), quad = new QuadMesh(new NodeMaterial());
  pass(deep, Fn(() => { const { r, n } = disc(), all = vec2(0, 0).toVar(); If(r.lessThan(1.02), () => { all.assign(thick(n)); }); return vec4(all, 0, 1); })());
  const read = (n: Node<'vec3'>) => texture(deep.texture, n.xz.div(max(n.y, 0).add(1)).mul(0.5 * RIM).add(0.5) as Vec2).level(float(0));
  pass(target, Fn(() => {
    const { n } = disc(), here = texture(deep.texture, uv()).level(float(0)).toVar(), ahead = read(normalize(n.add(toSun.sub(n).mul(0.045)) as Vec3) as Vec3), up = read(normalize(n.add(vec3(0, 0.022, 0))) as Vec3);
    // A cloud is bright where less of it lies towards the sun and above.
    const lit = float(0.6).add(here.x.sub(ahead.x).mul(1.6)).add(here.y.sub(ahead.y).mul(0.5)).add(here.y.sub(up.y).mul(1.1)).sub(here.y.mul(0.24)).clamp(0, 1);
    return vec4(here.x.oneMinus().mul(here.y.oneMinus()).oneMinus(), lit, 0, 1);
  })());
  renderer.setRenderTarget(before); deep.dispose();
  made = { renderer, sun: from, map: target.texture }; return target.texture;
}

/** The sky with its clouds and the sun, on a dome around the camera. `lights`: as the light on everything else, and not as part of the picture. The other games have their own sun. */
export function skyMaterial(renderer: WebGPURenderer, lights = false, sun: Vector3 = SUN): { material: NodeMaterial; time: { value: number } } {
  const time = uniform(0), material = new NodeMaterial(), map = clouds(renderer, sun);
  material.name = 'sky'; material.side = BackSide; material.depthWrite = false; material.fog = false; material.lights = false;
  material.fragmentNode = Fn(() => {
    const n = normalize(positionLocal.toVarying()).toVar(), h = max(n.y, 0).toVar(), ahead = n.dot(vec3(sun.x, sun.y, sun.z)).toVar(), s = max(ahead, 0).toVar();
    // Pale over the horizon, deep blue overhead, and paler again around the sun.
    const c = mix(horizon(ahead as Float), vec3(0.17, 0.335, 0.56), smoothstep(-0.02, 0.3, h)).toVar();
    c.assign(mix(c, vec3(0.05, 0.135, 0.31), smoothstep(0.18, 0.95, h)));
    c.addAssign(vec3(0.95, 0.72, 0.48).mul(pow(s, 9).mul(0.2)));
    // The clouds turn very slowly as a whole.
    const a = time.mul(0.0007), q = n.xz.div(h.add(1)).mul(0.5 * RIM).toVar(), cloud = texture(map, vec2(q.x.mul(a.cos()).sub(q.y.mul(a.sin())), q.x.mul(a.sin()).add(q.y.mul(a.cos()))).add(0.5) as Vec2).level(float(0)).toVar();
    const white = mix(vec3(0.25, 0.32, 0.43), vec3(1.06, 0.94, 0.82), cloud.y).mul(pow(s, 6).mul(0.7).add(1));
    c.assign(mix(c, white, cloud.x.mul(smoothstep(0, 0.02, n.y))));
    // Light from below comes back from snow and dark water; the sun itself is a lamp of its own, not a part of this light.
    if (lights) return vec4(mix(c, vec3(0.42, 0.44, 0.48), smoothstep(0, 0.12, n.y.negate())), 1);
    // The glare falls off evenly from the small disc, so the disc has no edge that shows. A thick cloud takes the worst of it away.
    const away = ahead.oneMinus().mul(2), glare = float(0.0052).div(away.add(0.00035)).mul(exp(away.mul(-9)));
    c.addAssign(vec3(1, 0.86, 0.68).mul(glare).mul(cloud.x.mul(0.45).oneMinus()));
    return vec4(shownOf(c as Vec3), 1);
  })();
  return { material, time };
}
