/** The surface of ice and snow: compressed glacier ice, clear old ice, white ice full of air, and snow shaped by the wind. */
import type { Texture, Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import {
  abs, attribute, Fn, If, cameraViewMatrix, dFdx, dFdy, dot, exp, float, length, max, min, mix, normalize, normalView, normalWorldGeometry, positionView, positionViewDirection, positionWorld, select, smoothstep, texture, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { NOW } from '../tsl/light-now.ts';
import { clouds } from '../tsl/clouds.ts';
import { gravel } from '../tsl/gravel.ts';
import { iceScattering } from './ice-scattering.ts';
import { readWhere } from '../tsl/read-where.ts';
import { snowFacets, snowResponse } from '../tsl/snow.ts';

export { clouds };

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;

/** Where the sun stands. The other games set it for theirs. */
export const SUNWARD = NOW.sun as unknown as Node<'vec3'> & { value: Vector3 };

/** A side of the surface with a smaller share than this is not looked up, but taken as plain. */
const LITTLE = 0.005, PLAIN = [0.5, 0.5, 0.5, 0] as const;

export interface Mine { snow: Float; glow: Float; rough: Float; scale: Float; deep: Vec3; light: Vec3 }

/**
 * The nodes of ice, or of a glacier, which needs the attribute `deep`: 1 in the heart of a crevasse, 0 on open faces, below zero where the ice is thin.
 * Samples of the picture in each pixel: 7 for ice, 9 for a glacier, 8 for ground with bare earth, and 4 more where the earth shows.
 * `world` is where the pattern lies: ice that drifts gives its own place, with the height over the sea, so the pattern goes along.
 */
export function frozen({ snow: uSnow, glow: uGlow, rough: uRough, scale: uScale, deep: uDeep, light: uLight }: Mine, glacier: boolean, bare: boolean, world: Vec3 = positionWorld) {
  const map = clouds();
  // The normal of the shape itself, also seen from behind: snow lies on what points up.
  const wn = normalize(normalWorldGeometry).toVar(), up = wn.y, n = abs(wn).toVar(), least = min(n.x, min(n.y, n.z)).toVar();
  // The two sides that the surface faces most. The third would hardly show, and at the change its share is nothing.
  const noX = n.x.lessThanEqual(least), noZ = n.z.lessThanEqual(least).and(noX.not());
  const shareA = select(noX, n.y, n.x).sub(least).add(1e-3).toVar(), shareB = select(noZ, n.y, n.z).sub(least).add(1e-3).toVar();
  const a2 = shareA.mul(shareA).mul(shareA), b2 = shareB.mul(shareB).mul(shareB), part = a2.div(a2.add(b2)).toVar();
  // Each side has its own part of the picture, the same in both samples, so nothing jumps where they change places.
  const first = (p: Vec3, a = 0) => select(noX, p.xz, p.zy.add(a)) as unknown as Vec2, second = (p: Vec3, a = 0) => select(noZ, p.xz, p.xy.add(a)) as unknown as Vec2;
  const dx = dFdx(world).toVar(), dy = dFdy(world).toVar();
  const seen = (map: Texture, by: Vec3) => {
    const p = world.mul(by).toVar(), x = dx.mul(by), y = dy.mul(by);
    // Most faces look nearly one way, and then only the picture from that side is read.
    const a = readWhere(part.greaterThan(LITTLE), map, first(p, 0.37), PLAIN, [first(x), first(y)]), b = readWhere(part.lessThan(1 - LITTLE), map, second(p, 0.71), PLAIN, [second(x), second(y)]);
    const l = a.xy.mul(2).sub(1.004), m = b.xy.mul(2).sub(1.004);
    const slope = mix(select(noZ, vec3(m.x, 0, m.y), vec3(m.x, m.y, 0)) as unknown as Vec3, select(noX, vec3(l.x, 0, l.y), vec3(0, l.y, l.x)) as unknown as Vec3, part) as unknown as Vec3;
    const both = mix(b, a, part).toVar(); return { slope, cloud: both.z as Float, crack: both.w as Float };
  };
  const look = (by: Vec3) => seen(map, by);
  const away = length(positionView).toVar();
  // Far away and large things use a small `scale`; what is near fades in with it.
  const near = exp(away.mul(-0.02).mul(uScale)).toVar();
  const big = look(vec3(0.031, glacier ? 0.043 : 0.12, 0.031).mul(uScale) as unknown as Vec3), mid = look(vec3(0.17).mul(uScale) as unknown as Vec3), fine = look(vec3(0.83).mul(uScale) as unknown as Vec3);

  // Snow: long low ridges along the wind, a little blue where they dip.
  const WX = 0.83, WZ = 0.558, along = world.x.mul(WX).add(world.z.mul(WZ)), across = world.z.mul(WX).sub(world.x.mul(WZ));
  const wind = texture(map, vec2(along.mul(0.045), across.mul(0.16).add(big.cloud.mul(0.5))).mul(uScale)).toVar(), windy = wind.xy.mul(2).sub(1.004);
  let snow: Vec3 = mix(vec3(0.66, 0.75, 0.84), vec3(0.87, 0.89, 0.905), smoothstep(0.3, 0.62, wind.z.mul(0.55).add(big.cloud.mul(0.45)))).mul(fine.cloud.sub(0.5).mul(0.16).mul(near).add(1)) as unknown as Vec3;
  const drifts = vec3(windy.x.mul(WX * 0.3).sub(windy.y.mul(WZ)), 0, windy.x.mul(WZ * 0.3).add(windy.y.mul(WX))).mul(0.5).add(fine.slope.mul(0.16).mul(near));

  let tone: Vec3, cover: Float, relief: Vec3, shine: Float, thin: Float = float(0), stones: Vec4 = vec4(0) as unknown as Vec4; let open: Float = float(0);
  if (glacier) {
    const deep = varying(attribute<'float'>('deep', 'float')).toVar(), dark = deep.max(0) as unknown as Float; thin = deep.negate().max(0) as unknown as Float;
    // Melt has drawn the ice out in upright streaks, and a few fractures run from top to bottom.
    const flow = look(vec3(0.13, 0.017, 0.13).mul(uScale) as unknown as Vec3);
    // Years of snow lie on each other in uneven, folded layers: white with air, blue without, and now and then a dusty summer.
    const level = world.y.add(big.cloud.mul(7)).add(world.x.add(world.z).mul(0.045)).add(mid.cloud.mul(0.5)), layer = texture(map, vec2(level.mul(0.031).mul(uScale), 0.31)).z.toVar();
    const air = layer.mul(0.42).add(big.cloud.mul(0.33)).add(flow.cloud.mul(0.25));
    tone = mix(uDeep, uLight, smoothstep(0.32, 0.62, air).mul(0.78).add(mid.cloud.mul(0.26))) as unknown as Vec3;
    tone = mix(tone, tone.mul(vec3(0.6, 0.58, 0.55)), smoothstep(0.43, 0.33, layer).mul(smoothstep(0.34, 0.6, mid.cloud)).mul(0.5)) as unknown as Vec3;
    tone = mix(tone, uDeep.mul(0.7), flow.crack.mul(smoothstep(0.7, 0.35, abs(up))).mul(0.42)) as unknown as Vec3;
    tone = mix(tone, uDeep.mul(vec3(0.62, 0.8, 0.92)), dark.mul(0.85)) as unknown as Vec3;
    // Less light reaches the foot, between the rubble and the overhang.
    tone = tone.mul(mix(vec3(1), vec3(0.5, 0.68, 0.78), smoothstep(4.5, 0.4, world.y.add(mid.cloud)).mul(0.6).mul(thin.oneMinus()))) as unknown as Vec3;
    // Sun and wind have turned the parts that stick out white and full of air, in patches.
    tone = mix(tone, vec3(0.7, 0.77, 0.8), smoothstep(0.1, 0.75, thin.add(mid.cloud.sub(0.5).mul(0.8))).mul(0.8)) as unknown as Vec3;
    cover = uSnow.mul(smoothstep(0.52, 0.68, up.add(mid.cloud.sub(0.5).mul(0.5)))) as unknown as Float;
    relief = mid.slope.mul(0.55).add(flow.slope.mul(vec3(0.5, 0.15, 0.5))).add(fine.slope.mul(0.2).mul(near)) as unknown as Vec3;
    shine = mid.cloud.mul(0.35).add(uRough) as unknown as Float;
    // Old glacier snow is coarser; its material response must not darken merely because the sun moves.
  } else {
    // Dense ice is blue; where air is left in it, it is milky. Light catches on the cracks inside.
    const milky = smoothstep(0.36, 0.6, big.cloud.mul(0.72).add(mid.cloud.mul(0.28))).mul(0.62).add(0.38).toVar();
    tone = mix(uDeep, uLight, milky.add(fine.cloud.sub(0.5).mul(0.3).mul(near)).clamp(0, 1)) as unknown as Vec3;
    tone = mix(tone, uLight.mul(1.1), mid.crack.mul(0.4)) as unknown as Vec3;
    // Little light gets under a block and between the blocks of a heap. What is left there is blue.
    const under = up.mul(-0.5).add(0.5); tone = tone.mul(mix(vec3(1), vec3(0.36, 0.56, 0.68), under.mul(0.55).add(bare ? 0 : smoothstep(1.9, 0.5, world.y).mul(smoothstep(0.75, 0.2, up)).mul(0.5)).min(1))) as unknown as Vec3;
    cover = uSnow.mul(smoothstep(0.42, 0.58, up.add(mid.cloud.sub(0.5).mul(0.7)))) as unknown as Float;
    relief = mid.slope.mul(0.62).add(fine.slope.mul(0.3).mul(near)) as unknown as Vec3;
    shine = milky.mul(0.3).add(uRough) as unknown as Float;
  }
  if (bare) {
    // A frozen lead is low, flat and grey: young ice with hardly any snow on it.
    const young = smoothstep(0.62, 0.36, world.y.add(wind.z.sub(0.5).mul(0.3))).toVar(); cover = cover.mul(young.mul(0.7).oneMinus()) as unknown as Float;
    // Gravel and stones in layers of clay and sand, with snow left in the hollows.
    open = smoothstep(0, 0.14, varying(attribute<'float'>('bare', 'float')).sub(0.14).sub(mid.cloud.mul(0.4)).sub(big.cloud.mul(0.55)).sub(fine.cloud.mul(0.2))).toVar() as unknown as Float; const bared = open;
    // Only looked up where it shows. All that it needs from outside has been worked out by then, as `open` uses it too.
    stones = Fn(() => {
      const all = vec4(0, 0, 0, 0.5).toVar();
      If(bared.greaterThan(0.004), () => { const small = seen(gravel(), vec3(0.4) as unknown as Vec3), large = seen(gravel(), vec3(0.165) as unknown as Vec3), on = smoothstep(0.56, 0.7, large.crack).toVar(); all.assign(vec4(mix(small.slope, large.slope.mul(0.8).add(small.slope.mul(0.15)), on), mix(small.cloud.mul(smoothstep(0.02, 0.4, small.crack)), large.cloud.mul(0.8).add(small.cloud.mul(0.2)), on))); });
      return all;
    })().toVar() as unknown as Vec4;
    const level = world.y.add(big.cloud.mul(2.4)).add(mid.cloud.mul(0.4)), layer = texture(map, vec2(level.mul(0.12), 0.31)).z.toVar(), steep = smoothstep(0.93, 0.72, up);
    const soil = mix(vec3(0.115, 0.098, 0.08), mix(vec3(0.07, 0.066, 0.064), vec3(0.185, 0.16, 0.13), smoothstep(0.36, 0.62, layer)), steep), rubble = mix(vec3(0.05, 0.05, 0.052), vec3(0.3, 0.28, 0.255), stones.w.mul(0.8).add(fine.cloud.mul(0.2)));
    const gravelly = mix(soil.mul(stones.w.add(0.35)), rubble, smoothstep(0.1, 0.3, stones.w.add(layer.sub(0.5).mul(0.5)))).mul(big.cloud.mul(0.7).add(0.65));
    // Low plants hold on only where the ground is nearly level; frost stays between the stones.
    const plants = mix(vec3(0.15, 0.115, 0.06), vec3(0.13, 0.07, 0.045), smoothstep(0.4, 0.62, big.cloud)).mul(stones.w.mul(0.8).add(0.55)), grows = smoothstep(0.49, 0.6, mid.cloud.mul(0.5).add(big.cloud.mul(0.5))).mul(smoothstep(0.9, 1.5, world.y)).mul(steep.oneMinus()).mul(0.75);
    const frost = smoothstep(0.34, 0.08, stones.w).mul(smoothstep(0.42, 0.6, mid.cloud)).mul(smoothstep(0.35, 0.9, up)).mul(smoothstep(0.7, 1.3, world.y)).mul(0.55);
    // The waves keep the foot dark.
    const foot = smoothstep(1.05, 0.55, world.y.add(mid.cloud.sub(0.5).mul(0.9))).mul(0.5).oneMinus();
    const earth = mix(mix(gravelly, plants, grows).mul(foot), vec3(0.62, 0.67, 0.72), frost).toVar();
    snow = mix(snow, earth, open) as unknown as Vec3; tone = mix(tone, earth, open) as unknown as Vec3; cover = max(cover, open) as unknown as Float;
  }
  // Where the sea washes it the ice is bare, dark and glossy; white ice full of air hardly gets darker.
  const wet = smoothstep(0.42, 0.02, world.y.add(mid.cloud.mul(0.3)).sub(0.1)).mul(smoothstep(0.95, 0.6, up)).mul(glacier ? smoothstep(0.5, 0.85, thin).mul(0.75).oneMinus() : 1).toVar();
  const iceTone = mix(tone, tone.mul(mix(vec3(0.5, 0.68, 0.74), vec3(0.5), open)), wet).toVar(), iceSnow = cover.mul(wet.mul(0.9).oneMinus()).toVar();

  // Tilted in view space against a slope given in the world.
  const v = cameraViewMatrix.mul(vec4(mix(mix(relief, drifts, iceSnow), stones.xyz.mul(1.15), open), 0)).xyz.toVar(), plain = normalView;
  // The Three.js thickness lobe supplies the light direction and irradiance.
  const rim = abs(dot(normalView, positionViewDirection)).oneMinus().toVar();
  // The deep attribute is a relative artistic mask, not a thickness measurement.
  // Estimate the path in metres from the existing geometry masks.
  const path = float(glacier ? 5 : 1.2).mul(thin.clamp(0, 1).mul(0.85).oneMinus()).mul(rim.mul(0.5).add(0.75));
  const inclusions = mid.cloud.clamp(0, 1).mul(glacier ? 0.12 : 0.35);
  // The wind pattern is a relative crust proxy, not a measured density.
  const crust = smoothstep(0.38, 0.65, wind.z) as Float;
  const crystals = snowFacets(world.xz as unknown as Vec2, away as Float);
  const snowLook = snowResponse(crust, wet as Float, crystals);
  const snowColor = snow.mul(mix(snowLook.albedoScale, float(1), open));
  const snowRoughness = mix(snowLook.roughness, float(0.9), open);
  const weight = uGlow.clamp(0, 1).mul(thin.clamp(0, 1).add(0.5)).mul(iceSnow.oneMinus()).mul(open.oneMinus());
  return {
    colorNode: mix(iceTone, snowColor, iceSnow),
    roughnessNode: mix(mix(shine, mix(0.14, 0.5, open), wet), snowRoughness, iceSnow),
    normalNode: normalize(plain.sub(v.sub(plain.mul(dot(v, plain))))),
    ...iceScattering(path, inclusions, mix(iceTone, uLight, 0.4) as Vec3, weight as Float),
  };
}
