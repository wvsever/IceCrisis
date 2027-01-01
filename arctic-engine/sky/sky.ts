import { BackSide, HalfFloatType, LinearFilter, NoBlending, RenderTarget, RGFormat, type Texture, type Vector3 } from 'three';
import { cameraPosition, cameraProjectionMatrix, exp, float, Fn, fwidth, hash, If, length, max, mix, modelViewMatrix, mx_fractal_noise_float, normalize, positionLocal, pow, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { horizonLight, skyScatter } from '../tsl/haze.ts';
import { aurora, type Aurora, type Veil } from './aurora.ts';
import { NOW } from './light.ts';
import { observedBackend } from '../gpu/capabilities.ts';
import { cloudWind, marchCloud } from './volume-cloud.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
/** The map of the clouds is a disc with the horizon as its rim, a little inside the edge, so it has no seam. */
const RIM = 0.97, SIZE = 3072;

let made: { renderer: WebGPURenderer; map: Texture } | null = null;
/**
 * How thick the clouds are, drawn once: red thin high ice cloud, combed out by the wind, green long low banks over the far ice.
 * The sky works out their light from it, so the sun may move. As it is read and not made anew, the clouds can be as fine as they need to be.
 */
function clouds(renderer: WebGPURenderer): Texture {
  if (made?.renderer === renderer) return made.map;
  const deep = new RenderTarget(SIZE, SIZE, { format: RGFormat, type: HalfFloatType, depthBuffer: false, generateMipmaps: false }), noise = (p: Node, octaves: number, shrink = 0.52) => mx_fractal_noise_float(p as Vec3, octaves, 2.07, shrink) as unknown as Float;
  deep.texture.name = 'Clouds'; deep.texture.minFilter = deep.texture.magFilter = LinearFilter;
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
  const m = new NodeMaterial(); m.name = 'clouds'; m.blending = NoBlending; m.depthTest = m.depthWrite = false;
  m.fragmentNode = Fn(() => {
    // Outside the disc there is nothing to work out.
    const q = uv().sub(0.5).mul(2 / RIM).toVar(), r = q.dot(q).toVar(), all = vec2(0, 0).toVar(); If(r.lessThan(1.02), () => { all.assign(thick(vec3(q.x.mul(2), float(1).sub(r), q.y.mul(2)).div(r.add(1)) as unknown as Vec3)); }); return vec4(all, 0, 1);
  })();
  const before = renderer.getRenderTarget(); renderer.setRenderTarget(deep); new QuadMesh(m).render(renderer); renderer.setRenderTarget(before); m.dispose();
  made = { renderer, map: deep.texture }; return deep.texture;
}

/** Stars, at places of the disc on which the sky lies. `point`: the angle of a pixel. A star never gets smaller than that, only fainter. */
const stars = (at: Vec2, point: Float, time: Node) => {
  const light = vec3(0).toVar(), wide = max(point, 0.0008).toVar(), flat = float(2).div(at.dot(at).add(1)).toVar();
  for (const [cells, many, much] of [[46, 0.5, 1], [95, 0.42, 0.3]] as const) {
    const p = at.mul(cells).toVar(), cell = p.floor().toVar(), any = hash(cell.x.add(cell.y.mul(311)).add(cells * 1000 + 40000)).toVar(), more = (n: number) => hash(cell.x.mul(3).add(cell.y.mul(947)).add(n * 7919 + 40000));
    const off = length(p.sub(cell).sub(vec2(more(1), more(2)).mul(0.7).add(0.15))).div(cells).mul(flat).div(wide).toVar();
    // Few are bright. They glitter, the more the lower they stand.
    const size = pow(more(3), 7).mul(1.6).add(0.1), shimmer = sin((time as Float).mul(more(4).mul(5).add(4)).add(any.mul(90))).mul(0.22).add(0.85);
    light.addAssign(mix(vec3(1, 0.8, 0.62), vec3(0.72, 0.85, 1), more(5)).mul(any.lessThan(many).select(size, 0)).mul(exp(off.mul(off).mul(-1.4))).mul(shimmer).mul(much));
  }
  return light.mul(float(0.0008).div(wide)) as unknown as Vec3;
};

export interface SkyOptions {
  /** Opt-in DEV volume on actual WebGPU; the projected sky remains the compatibility path. */ volumetricClouds?: boolean;
  /** What the picture of this game makes of light, such as `shownOf`. Without it the sky gives its light as it is, for use as the light on everything else. */ shown?(light: Vec3): Vec3;
  /** Whether it can get dark: stars and the colours of dusk. Without it none of that is in the program, and `night` of the light does nothing. */ night?: boolean;
  /** Northern lights, on the side away from the sun of dusk, `from`. Needs `night`. */ aurora?: Veil & { from: Vector3 };
}
/** The sky with its clouds and the sun, on a dome around the camera. It takes everything from the light that is on, so that may change at any time. */
export function skyMaterial(renderer: WebGPURenderer, { shown, night = false, aurora: lines, volumetricClouds = false }: SkyOptions = {}): { material: NodeMaterial; time: { value: number }; /** 0 to 1: clouds low over the horizon fade into the air, as far land there does. Without it land that has gone into the haze stands out against the clear clouds behind it. */ faint: { value: number }; veil: Aurora | null } {
  const volume = volumetricClouds && observedBackend(renderer.backend) === 'webgpu';
  const lights = !shown, time = uniform(0), faint = uniform(0), material = new NodeMaterial(), map = volume ? null : clouds(renderer), veil = night && lines ? aurora(renderer, lines.from, lines) : null, dark = NOW.night;
  material.name = 'sky'; material.side = BackSide; material.depthWrite = false; material.fog = false; material.lights = false;
  // As far away as can be. The picture draws it after all that is solid, and so nothing of it is worked out where something stands in front.
  if (!lights) material.vertexNode = Fn(() => { const p = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1)).toVar(); return vec4(p.xy, p.w, p.w); })();
  material.fragmentNode = Fn(() => {
    const n = normalize(positionLocal.toVarying()).toVar(), h = max(n.y, 0).toVar(), ahead = n.dot(NOW.sun).toVar(), s = max(ahead, 0).toVar();
    // Pale over the horizon, deep blue overhead, and paler again around the sun.
    const c = mix(horizonLight(ahead as Float, NOW.horizon, NOW.glow), NOW.high, smoothstep(-0.02, 0.3, h)).toVar();
    c.assign(mix(c, NOW.top, smoothstep(0.18, 0.95, h)));
    c.addAssign(NOW.shine.mul(skyScatter(ahead as Float, h as Float)));
    const back = night ? smoothstep(-0.35, 0.9, n.xz.div(max(length(n.xz), 0.001)).dot(NOW.sun.xz.normalize()).negate()).mul(dark.much).toVar() : float(0);
    if (night) {
      // Violet over the glow. Opposite, the shadow of the earth stands on the horizon, with the last pink light above it.
      c.addAssign(dark.rose.mul(smoothstep(-0.2, 1, ahead)).mul(smoothstep(0.02, 0.16, h)).mul(smoothstep(0.62, 0.12, h)));
      c.assign(mix(c, dark.shade, back.mul(smoothstep(0.17, 0.06, h)).mul(0.85)));
      const over = h.sub(0.255).div(0.1); c.addAssign(dark.belt.mul(back).mul(exp(over.mul(over).negate())));
    }
    // As seen by this pixel; asked for here, as nothing below may ask for it inside a branch.
    const point = night && !lights ? length(fwidth(n)).mul(0.6).toVar() : float(0);
    const q = n.xz.div(h.add(1)).mul(0.5 * RIM).toVar(), cloud = vec2(0).toVar();
    if (!volume) {
      // The clouds turn very slowly as a whole.
      const a = time.mul(0.0007).toVar(), turn = a.cos().toVar(), over = a.sin().toVar(), place = (way: Vec3) => way.xz.div(max(way.y, 0).add(1)).mul(0.5 * RIM), read = (p: Vec2) => texture(map!, vec2(p.x.mul(turn).sub(p.y.mul(over)), p.x.mul(over).add(p.y.mul(turn))).add(0.5) as Vec2).level(float(0));
      const here = read(q as Vec2).toVar(), sunward = read(place(normalize(n.add(NOW.sun.sub(n).mul(0.045))) as Vec3) as Vec2), up = read(place(normalize(n.add(vec3(0, 0.022, 0))) as Vec3) as Vec2);
      // Red how thick, green how much sun is on them. A cloud is bright where less of it lies towards the sun and above.
      cloud.assign(vec2(here.x.oneMinus().mul(here.y.oneMinus()).oneMinus(), float(0.6).add(here.x.sub(sunward.x).mul(1.6)).add(here.y.sub(sunward.y).mul(0.5)).add(here.y.sub(up.y).mul(1.1)).sub(here.y.mul(0.24)).clamp(0, 1)));
    }
    if (night && !lights) {
      c.addAssign(stars(q.div(0.5 * RIM) as Vec2, point as Float, time).mul(dark.stars).mul(smoothstep(0.1, 0.45, h)).mul(smoothstep(0.75, 0, ahead)));
      if (veil) c.addAssign(veil.of(n as Vec3).mul(dark.aurora));
    }
    if (volume) {
      // The visible dome uses the camera's world position; environment capture uses its own origin.
      const slab = marchCloud(cameraPosition as Vec3, n as Vec3, NOW.sun, cloudWind(time as Float), NOW.closed, NOW.dim, NOW.lit).toVar();
      c.assign(c.mul(slab.a.oneMinus()).add(slab.rgb));
      cloud.x.assign(slab.a);
    } else {
      // At dusk only the clouds near the sun still burn.
      const white = night ? mix(NOW.dim, NOW.lit, cloud.y.mul(mix(1, smoothstep(-0.9, 0.75, ahead).mul(0.88).add(0.12), dark.much))).mul(pow(s, 6).mul(mix(0.7, 1.6, dark.much)).add(1)) : mix(NOW.dim, NOW.lit, cloud.y).mul(pow(s, 6).mul(0.7).add(1));
      cloud.x.mulAssign(mix(smoothstep(0, 0.02, n.y), smoothstep(0.045, 0.19, n.y), faint)); c.assign(mix(c, white, cloud.x));
    }
    // Light from below comes back from snow and dark water; the sun itself is a lamp of its own, not a part of this light.
    if (!shown) return vec4(mix(c, NOW.below, smoothstep(0, 0.12, n.y.negate())), 1);
    // The glare falls off evenly from the small disc, so the disc has no edge that shows. A thick cloud takes the worst of it away.
    const away = ahead.oneMinus().mul(2), glare = float(0.0052).div(away.add(0.00035)).mul(exp(away.mul(-9)));
    c.addAssign(NOW.glare.mul(glare).mul(cloud.x.mul(0.45).oneMinus()));
    return vec4(shown(c as Vec3), 1);
  })();
  return { material, time, faint, veil };
}
