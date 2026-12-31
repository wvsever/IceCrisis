import { Color, DoubleSide } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, floor, fract, max, min, mix, positionGeometry,
  select, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { markShare, skyShade, underSky, type LightProfile } from '../light';
import { coverStrength, groundLight } from '../picture-mix';
import type { ComputeBursts } from './burst-compute';
import { BURST, PULL, SNOW_TINT } from './burst-kinds';
import { cloudTexture } from './cloud-texture';
import { mixedCoverNode, type FoamSurfaceNode } from './foam-node';
import type { EffectUniforms } from './materials';
import { WIND_ALONG, WIND_CROSS } from './snowfall-wind';

type Float = Node<'float'>;
/** Seconds that a camera would keep its shutter open: how far a drop is drawn out. */
const SHUTTER = 0.013;

/** Everything that `ComputeBursts` throws into the air, in one draw call: water, snow, their shadows, rings on the water and breath. One texture read per pixel. */
export function burstNodeMaterial(uniforms: EffectUniforms, surfaceHeight: FoamSurfaceNode, light: LightProfile, bursts: ComputeBursts) {
  const time = uniform(uniforms.uTime.value), origin = uniform(uniforms.uWaterOrigin.value), pixels = uniform(uniforms.uPixels.value);
  const clouds = cloudTexture();
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false, alphaTest: 0.002 });
  const { from, go, look, more } = bursts, { sun } = light;

  const elapsed = time.sub(from.w), age = elapsed.clamp(0, max(go.w, 0)), u = age.div(max(go.w, 0.0001)).clamp(0, 1);
  const alive = step(0, elapsed).mul(float(1).sub(step(go.w, elapsed))).mul(step(0.0001, go.w));
  const kind = floor(look.z), own = fract(look.z), is = (k: number) => step(k - 0.5, kind).mul(float(1).sub(step(k + 0.5, kind)));
  const drop = is(BURST.drop), chunk = is(BURST.chunk), grain = is(BURST.grain), sheet = is(BURST.sheet), breath = is(BURST.breath), mist = is(BURST.mist), shade = is(BURST.shade);
  const powder = is(BURST.powder), puffs = powder.add(mist).add(breath), water = drop.add(sheet).add(mist);

  // The way through the air: a launch speed that drag turns into the wind and a steady sinking.
  const flight = min(age, select(more.w.greaterThan(0), more.w, float(100))), k = max(more.y, 0.0001);
  const pull = mix(mix(mix(float(PULL.heavy), float(PULL.powder), powder.add(shade)), float(PULL.mist), mist), float(PULL.breath), breath);
  const a = WIND_ALONG, c = WIND_CROSS;
  const wind = vec3(0.45, 0, 0.18)
    .add(vec3(a.x, 0, a.z).mul(from.w.mul(a.frequency).add(a.phase).cos().mul(a.frequency)))
    .add(vec3(c.x, 0, c.z).mul(from.w.mul(c.frequency).add(c.phase).cos().mul(c.frequency)));
  // Heavy drops and lumps hardly feel the wind.
  const steady = wind.mul(mix(float(0.15), float(1), puffs.add(shade))).sub(vec3(0, pull.div(k), 0)), first = go.xyz.sub(steady), decay = exp(k.mul(flight).negate());
  const flown = from.xyz.add(first.mul(float(1).sub(decay).div(k))).add(steady.mul(flight));
  const speed3 = first.mul(decay).add(steady);
  // Lumps bounce once on the ice and lie still.
  const down = max(age.sub(flight), 0).mul(step(0.0001, more.w)), landed = step(0.0001, down);
  const onWater = float(1).sub(step(0.0001, more.x)), leap = speed3.y.negate().mul(own.mul(0.22).add(0.16)).mul(float(1).sub(onWater)), hop = min(down, max(leap, 0).mul(2 / 9.81));
  const bounced = vec3(speed3.x.mul(hop).mul(0.5), leap.mul(hop).sub(hop.mul(hop).mul(9.81 / 2)), speed3.z.mul(hop).mul(0.5)).mul(landed);
  const loose = flown.add(bounced);
  // Powder rolls: it circles a little while it is slowed down.
  const roll = own.mul(20).add(age.mul(3.4));
  const at0 = loose.add(vec3(roll.sin(), roll.cos().mul(0.6), roll.mul(0.8).cos()).mul(0.05).mul(puffs).mul(smoothstep(0, 0.5, u)));
  const sea = surfaceHeight(at0.xz, time.add(0), origin.add(vec2(0))), ground = mix(more.x, sea, onWater);
  // A shadow lies on the snow, away from the sun, as far as its powder is high.
  const tilt = vec2(sun.direction.x, sun.direction.z).mul(-1 / Math.max(0.25, sun.direction.y));
  const high = max(at0.y.sub(ground), 0);
  const ring = drop.mul(landed), flat = max(shade, ring);
  const at = mix(at0, vec3(at0.x.add(tilt.x.mul(high).mul(shade)), ground.add(mix(float(0.012), float(0.02), shade)), at0.z.add(tilt.y.mul(high).mul(shade))), flat);

  const view = cameraViewMatrix.mul(vec4(at, 1)), distance = view.z.negate();
  const grown = float(1).sub(float(1).sub(u).pow(2.4)), after = down.div(max(go.w.sub(more.w), 0.0001)).clamp(0, 1);
  const size0 = mix(look.x, look.y, grown).mul(mix(float(1), float(1).sub(after.mul(after)), chunk));
  const size = mix(size0, look.x.mul(4).add(0.03).mul(after.sqrt().mul(1.8).add(0.3)), ring);
  // Never thinner than about a pixel: fainter instead.
  const least = max(distance, 0).mul(2.6).div(max(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(pixels), 0.0001));
  const wide = max(max(size, least), 0.00001);
  const path = cameraViewMatrix.mul(vec4(speed3, 0)).xy, speed = path.length();
  const thrown = drop.add(grain).add(sheet).mul(step(0.05, speed));
  const spin = own.mul(6.28).add(age.mul(own.sub(0.5)).mul(mix(float(1.6), float(14), chunk)).mul(float(1).sub(landed.mul(chunk))));
  const along = mix(vec2(spin.cos(), spin.sin()), path.div(max(speed, 0.05)), thrown);
  const drawn = speed.mul(drop.add(grain.mul(0.55)).mul(SHUTTER).add(sheet.mul(0.07))).mul(thrown);
  const corner = vec2(positionGeometry.x.mul(wide.add(drawn)), positionGeometry.y.mul(wide));
  const off = along.mul(corner.x).add(vec2(along.y.negate(), along.x).mul(corner.y));
  const lying = cameraViewMatrix.mul(vec4(at.x.add(positionGeometry.x.mul(wide)), at.y, at.z.add(positionGeometry.y.mul(wide)), 1));
  // Lies on snow that is not flat: drawn as if a little closer to the eye.
  const lay = lying.xyz.mul(float(1).sub(float(0.05).div(max(distance, 0.5))));
  material.vertexNode = cameraProjectionMatrix.mul(vec4(mix(vec3(view.x.add(off.x), view.y.add(off.y), view.z), lay, flat), 1));

  // Fades. Drops do not fade in the air; they end where they come down.
  const soft = float(1).sub(u.mul(u)).mul(smoothstep(0, mix(float(0.05), float(0.16), breath), u));
  const fade = mix(mix(float(1), soft, puffs.add(shade)), float(1).sub(u.mul(u)), sheet);
  const above = mix(float(1), smoothstep(-0.04, 0.0, at0.y.sub(ground)), drop.add(sheet).mul(float(1).sub(landed)));
  // The shadow is weakest under a weak sun, and gets softer with the height.
  const beam = Math.min(1, light.night ? 0.5 : sun.intensity * (sun.color.r + sun.color.g + sun.color.b) / 3 / 3);
  const cast = mix(float(1), float(0.42 * beam).mul(float(1).sub(smoothstep(0.1, 0.8, high))), shade);
  const strength = alive.mul(look.w).mul(fade).mul(above).mul(cast).mul(size.div(wide).min(1).pow(0.8)).mul(mix(float(1), wide.mul(5).div(wide.mul(5).add(drawn)).pow(0.5), drop)).mul(smoothstep(0.35, 1.1, distance));

  // Light: from the front it is white, from behind it shines through, and single drops flash.
  const toEye = cameraPosition.sub(at).normalize(), toSun = vec3(sun.direction.x, sun.direction.y, sun.direction.z);
  const against = toEye.dot(toSun).negate().clamp(0, 1), through = against.pow(5);
  const flash = smoothstep(0.72, 1, own.mul(90).add(age.mul(own.mul(24).add(10))).sin());
  const sunView = cameraViewMatrix.mul(vec4(toSun, 0));
  const vSun = varying(vec3(along.dot(sunView.xy), vec2(along.y.negate(), along.x).dot(sunView.xy), sunView.z));
  const outward = go.xz.div(max(go.xz.length(), 0.05)), bank = varying(outward.dot(vec2(sun.direction.x, sun.direction.z)).mul(0.5).add(0.5));
  const vKind = varying(kind), vU = varying(u), vAfter = varying(after), vFlat = varying(ring), vThrough = varying(through), vFlash = varying(flash);
  const vStrength = varying(strength), vLow = varying(at0.y.add(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xy.dot(off)).sub(ground));
  const vShift = varying(fract(own.mul(17)).sub(0.5).mul(0.3));
  // No two drops are equally bright.
  const uneven = fract(own.mul(31.7)), vGlow = varying(uneven.mul(uneven));
  const vCell = varying(vec2(floor(own.mul(2)), floor(fract(own.mul(2)).mul(2))));

  const p = varying(positionGeometry.xy.mul(2)), r2 = p.dot(p), sheeted = step(BURST.sheet - 0.5, vKind).mul(float(1).sub(step(BURST.sheet + 0.5, vKind)));
  // A sheet reads its threads drawn out along its way.
  const puff = texture(clouds, p.mul(mix(vec2(0.244), vec2(0.13, 0.24), sheeted)).add(vec2(vShift.mul(sheeted), 0)).add(0.25).add(vCell.mul(0.5)));
  const kinds = (n: number): Float => step(n - 0.5, vKind).mul(float(1).sub(step(n + 0.5, vKind)));
  const isDrop = kinds(BURST.drop), isChunk = kinds(BURST.chunk), isGrain = kinds(BURST.grain), isSheet = kinds(BURST.sheet), isPowder = kinds(BURST.powder);
  const isShade = kinds(BURST.shade), isMist = kinds(BURST.mist), isBreath = kinds(BURST.breath), isPuff = isPowder.add(isMist).add(isBreath);

  const sunLight = vec3(sun.color.r, sun.color.g, sun.color.b), skyLight = vec3(...skyShade(light));
  // Water takes the red out of the blue light of a clear sky. In grey light spray is as grey as foam.
  const tint = (r: number, g: number, b: number) => light.greyAir ? vec3(0.88, 1, 1.03) : vec3(r, g, b);
  // A lump is round; what is only a few pixels large would lose the slopes of the texture.
  const slope = puff.rg.mul(2).sub(1).mul(float(1).sub(isChunk.mul(0.1))).add(p.mul(isChunk).mul(0.5)), normal = vec3(slope, max(float(1).sub(slope.dot(slope)), 0).sqrt());
  const lit = normal.dot(vSun).mul(mix(float(0.7), float(0.45), isPuff)).add(mix(float(0.45), float(0.28), isChunk)).clamp(0, 1);
  // Snow: the side towards the sun is warm and bright, the other one takes its blue from the sky; thin edges let the light through.
  const deep = mix(float(1), bank.mul(0.55).add(0.45), isPowder);
  const snow = sunLight.mul(vec3(...SNOW_TINT)).mul(lit.mul(deep).mul(0.85).add(mix(float(0.36), float(0.18), isChunk)).add(vThrough.mul(float(1).sub(puff.b.mul(0.7))).mul(1.4))).add(skyLight.mul(lit.mul(0.45).add(0.85)));
  const crystal = sunLight.mul(vec3(...SNOW_TINT)).mul(vFlash.mul(vThrough.mul(5).add(1.3)).add(0.75)).add(skyLight);
  // Water: clear in its middle, bright at its edge, and white where it is torn.
  const bead = float(1).sub(r2).clamp(0, 1);
  // A drop is a lens: mostly the water and the sky behind it, and now and then the sun in its middle.
  const share = markShare(light), behind = groundLight('water', share), seen = vec3(behind.steep.r, behind.steep.g, behind.steep.b).mul(share);
  const core = vFlash.mul(smoothstep(0.45, 0.95, bead));
  const wet = seen.mul(0.8).add(sunLight.mul(vec3(...SNOW_TINT)).mul(core.mul(vThrough.mul(9).add(1.7)).add(vThrough.mul(1.6)).add(vGlow.mul(0.95)).add(0.2))).add(skyLight.mul(tint(0.85, 1.1, 1.15)));
  const web = smoothstep(vU.mul(0.42).add(0.26), vU.mul(0.42).add(0.56), puff.a);
  const veil = seen.add(sunLight.mul(vec3(...SNOW_TINT)).mul(web.mul(0.6).add(0.1).add(vThrough.mul(1.7)))).add(skyLight.mul(tint(0.6, 1.2, 1.25)));
  const vapour = sunLight.mul(vec3(0.72, 0.95, 1.12)).mul(lit.mul(0.35).add(0.35).add(vThrough.mul(1.5))).add(skyLight.mul(tint(1, 1.1, 1.15)));
  const color = snow.mul(isChunk.add(isPowder)).add(crystal.mul(isGrain)).add(wet.mul(isDrop)).add(veil.mul(isSheet))
    .add(vapour.mul(isMist.add(isBreath))).add((light.greyAir ? skyLight.mul(0.6) : vec3(...underSky(light, 0.10, 0.19, 0.38))).mul(isShade));
  material.colorNode = mix(color, vec3(light.haze.r, light.haze.g, light.haze.b), smoothstep(40, 420, varying(distance)));

  const streak = smoothstep(0, 0.75, bead);
  const r = r2.sqrt(), circle = smoothstep(0.16, 0.03, r.sub(0.8).abs()).mul(float(1).sub(vAfter)).mul(0.3).add(smoothstep(0.55, 0.1, r).mul(float(1).sub(vAfter.mul(2.2)).clamp(0, 1)));
  const lump = smoothstep(0.30, 0.46, puff.b.mul(1.1).add(puff.a.mul(0.25)).add(bead.mul(0.12)));
  // Powder is eaten away from its thin places instead of going grey as a whole.
  const gone = vU.mul(vU).mul(0.6), cloud = smoothstep(gone, gone.add(0.95), puff.b).mul(bead.sqrt());
  const over = smoothstep(0, 0.12, vLow);
  const drip = float(1).sub(p.y.mul(p.y)).clamp(0, 1).mul(float(1).sub(p.x.mul(p.x)).clamp(0, 1).pow(1.5)).mul(core.mul(0.5).add(vThrough.mul(0.25)).add(vGlow.mul(0.95)).add(0.2));
  const cover = mix(drip, circle, vFlat).mul(isDrop).add(streak.mul(isGrain)).add(lump.mul(isChunk)).add(web.mul(bead.sqrt()).mul(isSheet))
    .add(cloud.mul(isPuff).mul(over)).add(bead.mul(bead).mul(isShade)).mul(vStrength).clamp(0, 1);
  // Water in the air is seen against water, and breath against what lies further away. Mixed as light they would be much too dense.
  const speck = new Color(sun.color.r * 0.7, sun.color.g * 0.7, sun.color.b * 0.7).add(new Color(...skyShade(light)));
  const weight = varying(mix(mix(float(1), float(coverStrength(speck, behind.steep, share)), water.mul(onWater)), float(coverStrength(speck, behind.flat, share)), breath));
  material.opacityNode = mixedCoverNode(cover, weight);

  return {
    material, workload: bursts,
    sync() {
      time.value = uniforms.uTime.value;
      pixels.value = Math.max(1, uniforms.uPixels.value);
    },
    dispose() { clouds.dispose(); },
  };
}
