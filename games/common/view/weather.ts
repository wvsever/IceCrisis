/** The weather as one thing: how far you see, how the sun and the sky shine, how closed the clouds are. All of it follows from the storm, 0 to 1. */
import { BackSide, Color, Mesh, SphereGeometry, type DirectionalLight, type HemisphereLight, type Scene, type Texture, type Vector3 } from 'three';
import { dot, float, Fn, interleavedGradientNoise, max, mix, normalize, pmremTexture, positionLocal, pow, screenCoordinate, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { NodeMaterial, type Node } from 'three/webgpu';
import { NOISE } from '../../ice-race/src/view/noise.ts';
import { closed, exposure, glow, grey, haze, hazeToward, toSun } from './finish.ts';
import { blow, windGone, windWay } from './wind.ts';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;
const c = (hex: number) => { const k = new Color(); k.r = (hex >> 16) / 255; k.g = ((hex >> 8) & 255) / 255; k.b = (hex & 255) / 255; return k; };
/** One row for each stage of a storm. In between everything moves together. `sees` is in metres; `grey` and `glow` are colours of the finished picture, `disc` how clearly the sun itself is seen through the cloud. */
const STAGES = [
  { storm: 0, sees: 1500, closed: 0, sun: 3.7, warm: c(0xffddb0), fill: 0.4, around: 1, film: 1, grey: c(0xb6c5d0), glow: c(0x3c3324), disc: 0, shade: 1 },
  { storm: 0.12, sees: 1000, closed: 0.06, sun: 3.6, warm: c(0xffddb2), fill: 0.42, around: 1, film: 1, grey: c(0xb4c4d0), glow: c(0x3c3324), disc: 0.2, shade: 1 },
  { storm: 0.25, sees: 450, closed: 0.5, sun: 2.3, warm: c(0xfbe0c0), fill: 0.5, around: 0.92, film: 0.96, grey: c(0xb4c3ce), glow: c(0x3c342a), disc: 1, shade: 0.85 },
  { storm: 0.4, sees: 200, closed: 0.86, sun: 1.05, warm: c(0xf0e2d2), fill: 0.58, around: 0.8, film: 0.9, grey: c(0xaebdc8), glow: c(0x38322a), disc: 0.8, shade: 0.62 },
  { storm: 0.7, sees: 90, closed: 1, sun: 0.35, warm: c(0xdfe2e4), fill: 0.5, around: 0.72, film: 0.84, grey: c(0xa3b3bf), glow: c(0x2a2722), disc: 0.12, shade: 0.35 },
  { storm: 1, sees: 55, closed: 1, sun: 0.16, warm: c(0xd2dce4), fill: 0.45, around: 0.68, film: 0.78, grey: c(0x8e9fad), glow: c(0x1c1b18), disc: 0, shade: 0.2 },
];
/** White things in the air: the finished colour of snow that floats in this light. */
export const airy = uniform(new Color(1, 1, 1));
const disc = uniform(0), fine = uniform(0);

/** The light around everything, from the open sky on a clear day and the same grey from all sides in a storm. */
export const around = (sky: Texture) => mix(pmremTexture(sky) as unknown as V3, vec3(0.43, 0.505, 0.58), closed.mul(0.92) as unknown as F) as unknown as Node;

/** Cloud that closes in over the sky: thin milk before the sun first, then a ceiling, at last nothing but haze. */
export function veil(): Mesh {
  const m = new NodeMaterial(); m.name = 'veil'; m.side = BackSide; m.transparent = true; m.depthWrite = false; m.fog = false;
  m.fragmentNode = Fn(() => {
    const n = normalize(positionLocal.toVarying()).toVar() as unknown as V3, h = max(n.y, 0).toVar(), s = max(dot(n, toSun as unknown as V3), 0).toVar(), air = hazeToward(n).toVar();
    // A ceiling at one height, so it is finer towards the horizon. It goes with the wind, but slowly, as it is high up.
    const p = n.xz.div(h.add(0.16)).mul(0.1).sub(vec2(windWay as unknown as V2).mul(windGone.mul(0.00035))).toVar(), read = (q: V2) => texture(NOISE, q).level(float(2)).r;
    const lump = read(p as unknown as V2).mul(0.62).add(read(p.mul(2.7).add(vec2(0.37, 0.11)) as unknown as V2).mul(0.38)).toVar(), thick = smoothstep(0.33, 0.68, lump).toVar();
    // First the thick parts close and the thin ones follow. Over the horizon the air alone is enough to hide the sky.
    const over = smoothstep(thick.oneMinus().mul(0.55), thick.oneMinus().mul(0.55).add(0.45), closed).toVar(), bank = smoothstep(0, closed.mul(0.5).add(0.03), h).oneMinus().mul(smoothstep(0, 0.35, closed));
    // Dark and light in the ceiling, less of it the more snow is in the air below.
    const up = smoothstep(0.03, 0.55, h).toVar(), shown = air.mul(mix(float(1), mix(1.05, 0.86, thick), up.mul(fine))).mul(up.mul(-0.07).add(1)).toVar();
    // The sun: a pale disc with a ring of light, that goes under as the cloud thickens.
    const through = thick.mul(-0.35).add(1), ring = smoothstep(0.99955, 0.99985, s).mul(0.8).add(pow(s, 900).mul(0.3)).add(pow(s, 90).mul(0.2)).mul(disc).mul(through);
    shown.assign(mix(shown, vec3(1, 0.975, 0.92), ring.clamp(0, 1)));
    // A little grain, or so smooth a sky shows steps.
    return vec4(shown.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(200)), max(over, bank).clamp(0, 1));
  })();
  const dome = new Mesh(new SphereGeometry(873, 48, 32), m); dome.frustumCulled = false; dome.renderOrder = -1; return dome;
}

/** Real land kilometres away needs clearer air on a calm day. */
export const sight = { land: false };
const mixed = new Color();
/** Sets everything to a storm from 0 to 1. */
export function setWeather(seconds: number, storm: number, direction: Vector3, scene: Scene, sun: DirectionalLight, fill: HemisphereLight) {
  let n = 1; while (n < STAGES.length - 1 && storm > STAGES[n]!.storm) n++;
  const a = STAGES[n - 1]!, b = STAGES[n]!, k = Math.min(1, Math.max(0, (storm - a.storm) / (b.storm - a.storm))), at = (from: number, to: number) => from + (to - from) * k;
  blow(seconds, storm); toSun.value.copy(direction); closed.value = at(a.closed, b.closed); exposure.value = at(a.film, b.film); disc.value = at(a.disc, b.disc); fine.value = 1 - Math.max(0, storm - 0.4) * 1.3;
  // At the distance that you see, a twentieth is left. Sight goes by steps of its size and not by metres, or it would close all at once.
  haze.value = 3 ** (1 / (2 + closed.value)) / Math.exp(at(Math.log(a.sees), Math.log(b.sees)) + (sight.land ? 2.8 * Math.max(0, 1 - storm / 0.4) : 0));
  grey.value.copy(a.grey).lerp(b.grey, k); glow.value.copy(a.glow).lerp(b.glow, k); airy.value.setRGB(0.99, 0.99, 0.99).lerp(mixed.setRGB(0.93, 0.96, 0.98), storm);
  sun.intensity = at(a.sun, b.sun); sun.color.copy(a.warm).lerp(b.warm, k).convertSRGBToLinear(); sun.shadow.intensity = at(a.shade, b.shade); sun.shadow.radius = 1 + (1 - sun.shadow.intensity) * 4;
  fill.intensity = at(a.fill, b.fill); scene.environmentIntensity = at(a.around, b.around);
}
