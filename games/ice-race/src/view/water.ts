import type { Texture } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, exp, float, Fn, If, length, Loop, materialColor, max, min, mix, modelWorldMatrix, normalViewGeometry, positionGeometry, positionWorld,
  pow, property, select, sin, smoothstep, specularColor, specularColorBlended, specularF90, sqrt, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { NOW } from './light.ts';
import type { Live } from './live.ts';
import { mirrored } from './mirror.ts';
import { SQUARES, tilePlace } from './sea-tiles.ts';
import type { Sea } from '../sim/sea.ts';
import type { FoamField } from './foam-field.ts';
import { cellAt, crests, oceanOf } from './ocean.ts';
import { falls, MOST, swell } from './swell.ts';
import { STEEPEST, waveTexture } from './water-waves.ts';

type Vec2 = Node<'vec2'>;

/** A map of how far things are, for the water: 0 at the thing, 1 at `far` metres or more. Red counts all ice, green only the banks. Blue: piles, hulls and walls where they meet the water, 1 at `line` metres. */
export interface Shore { map: Texture; line: number; /** Corner and size of the map in the world. */ x: number; z: number; w: number; h: number; far: number }

/** Where the wind blows to, in the plane of the water, in radians. */
const WIND = 0.62;
/**
 * The same picture of waves at four sizes. `size`: metres that it covers, with waves of a third down to a seventieth of it. `turn`: away
 * from the wind. `speed`: metres per second; long waves run faster than short ones. `steep`: how much the water slopes in them.
 */
const LAYERS = [
  { size: 31, turn: 0.2, speed: 2.5, steep: 0.05 },
  { size: 14.3, turn: -0.52, speed: 1.7, steep: 0.065 },
  { size: 5.7, turn: 0.71, speed: 1.05, steep: 0.075 },
  { size: 2.3, turn: -0.17, speed: 0.62, steep: 0.085 },
];
let waves: Texture | undefined;
/** The picture of waves and froth. */
export const wavesOnce = () => waves ??= waveTexture();

/** Open water: wind waves that mirror the sky over a dark, cold body. Near ice it is clear and turquoise, with froth that laps at the edge and thin new ice. */
export function waterMaterial(noise: Texture, shore: Shore, sea?: Sea, openSea = false, field?: FoamField | null, live?: Live | null): { material: MeshStandardNodeMaterial; time: { value: number }; waves(p: Vec2): Node<'vec3'> } {
  const m = new MeshStandardNodeMaterial({ color: 0x0a2a31, roughness: 0.15, metalness: 0 }), time = uniform(0), picture = wavesOnce();
  // Water mirrors half as much as three.js takes for granted when you look straight down on it.
  Object.assign(m, { setupSpecular() { specularColor.assign(vec3(0.02)); specularColorBlended.assign(vec3(0.02)); specularF90.assign(1); } });
  /** Metres to all ice (x), to the banks (y) and to what stands in the water (z), and how open the water is (w). Read first, chosen afterwards: WGSL forbids most reads inside a branch. The map has one level only, and a vertex shader must name it. */
  const distances = (p: Vec2) => {
    const at = p.sub(vec2(shore.x, shore.z)).div(vec2(shore.w, shore.h)).toVar(), read = texture(shore.map, at).level(float(0)).mul(vec4(shore.far, shore.far, shore.line, 1));
    return select(at.x.greaterThan(0).and(at.y.greaterThan(0)).and(at.x.lessThan(1)).and(at.y.lessThan(1)), read, vec4(shore.far, shore.far, shore.line, 0));
  };
  /** Height and slope of all waves. An open sea has only its own; between banks those are lower where the water is less open, and falling ice adds more. */
  const ocean = sea && oceanOf(sea), waves_ = (p: Vec2, away: Node<'vec4'>, cell?: Node<'float'>) => (!ocean ? swell(p, away.y) : openSea ? ocean(p, cell) : (swell(p, away.y) as unknown as Node<'vec3'>).add(ocean(p).mul(away.w))) as Node<'vec3'>;
  const froth = (p: Vec2) => float(texture(picture, p).b);
  // The colour is worked out first and leaves these for the roughness and the normal.
  const foam = property('float', 'waterFoam'), wave = property('vec3', 'waterWave'), tilt = property('vec2', 'waterTilt'), mirror = property('vec4', 'waterMirror'), body = property('vec3', 'waterBody'), surfaceRough = property('float', 'waterSurfaceRough'), swing = property('vec2', 'waterSwing');

  m.positionNode = Fn(() => {
    // The sheet of an open sea lies flat in its model, so its height is z there; the tiles of a channel stand in the world as they are.
    const p = (openSea ? modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz : tilePlace()).toVar(), base = waves_(vec2(p.x, p.y), distances(p).toVar(), openSea ? cellAt(length(positionGeometry.xy)) : undefined).x, high = live ? base.add(live.height(p)) : base;
    return openSea ? positionGeometry.add(vec3(0, 0, high)) : vec3(p.x, high, p.y);
  })();

  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(), away = distances(p).toVar(), ice = away.x;
    // Gusts: wide, slow patches where the wind ruffles the water, and calmer water in between.
    const along = vec2(p.x.mul(Math.cos(WIND)).add(p.y.mul(Math.sin(WIND))), p.y.mul(Math.cos(WIND)).sub(p.x.mul(Math.sin(WIND))));
    const gust = float(texture(noise, along.mul(vec2(0.0075, 0.0125)).sub(time.mul(vec2(0.008, 0)))).r).toVar(), wind = smoothstep(0.34, 0.62, gust).toVar();
    const old = froth(p.mul(0.171).add(time.mul(vec2(0.011, 0.007)))).toVar(), young = froth(vec2(p.y.mul(0.41), p.x.mul(-0.41)).add(time.mul(vec2(-0.016, 0.013)))).toVar();
    const lace = old.mul(0.55).add(young.mul(0.45)).toVar();
    /** Froth that covers about this share of the water. */
    const covered = (share: Node<'float'>) => smoothstep(share.mul(0.82).add(0.09).oneMinus(), share.mul(0.82).oneMinus().add(0.24), lace);

    // Thin new ice, like grease, in torn patches along the banks: it calms the ripples and dulls the mirror.
    const bank = smoothstep(0.2, 4, away.y).oneMinus().toVar(), grease = smoothstep(0.6, 0.8, bank.mul(0.32).add(gust.mul(0.55)).add(lace.mul(0.28))).mul(smoothstep(0, 0.25, bank)).toVar();

    const g = vec2(0).toVar(), lost = float(0).toVar();
    LAYERS.forEach(({ size, turn, speed, steep }, n) => {
      const c = Math.cos(WIND + turn), s = Math.sin(WIND + turn), at = vec2(p.x.mul(c).add(p.y.mul(s)), p.y.mul(c).sub(p.x.mul(s))).div(size).sub(vec2(time.mul(speed / size), n * 0.37));
      const read = texture(picture, at).toVar(), lean = read.rg.mul(2).sub(256 / 255).mul(STEEPEST).toVar();
      // Gusts and thin ice change the short waves most.
      const much = mix(1, wind.mul(0.75).add(0.6), (n + 1) / 4).mul(grease.mul(0.2 + n * 0.22).oneMinus()).mul(steep).toVar();
      g.addAssign(vec2(lean.x.mul(c).sub(lean.y.mul(s)), lean.x.mul(s).add(lean.y.mul(c))).mul(much));
      // What the picture averaged away within this pixel makes the water rougher.
      lost.addAssign(max(float(read.a).mul(STEEPEST * STEEPEST).sub(lean.dot(lean)).sub(0.04), 0).mul(much).mul(much));
      if (n === 1) swing.assign(g);
    });
    // Seen from low, a wave shows the side that is turned to you and hides the other one. So no slope falls away more steeply than you look down on it, and waves too small to see lean towards you.
    const eye = cameraPosition.sub(positionWorld).toVar(), flat = max(length(eye.xz), 0.01).toVar();
    const facing = eye.xz.div(flat).toVar();
    g.subAssign(facing.mul(max(g.dot(facing).sub(eye.y.div(flat).mul(0.7)), 0).mul(0.96)));
    g.subAssign(facing.mul(min(lost.mul(flat).div(max(eye.y, 0.3)), sqrt(lost).mul(0.9))));
    tilt.assign(g);

    const c = materialColor.rgb.mul(gust.mul(0.5).add(0.75)).toVar();
    // Distinguish the broad bank shallows from the tighter halo around isolated ice.
    const shallows = pow(smoothstep(0, shore.far, away.y).oneMinus(), 1.7).toVar(), iceHalo = smoothstep(0, 3.2, ice).oneMinus().toVar();
    c.assign(mix(c, vec3(0.02, 0.15, 0.17), shallows.mul(0.85)));
    c.assign(mix(c, vec3(0.045, 0.27, 0.3), iceHalo.mul(iceHalo).mul(0.75)));
    c.assign(mix(c, vec3(0.17, 0.235, 0.255).mul(old.mul(0.35).add(0.8)), grease.mul(0.45)));
    // Torn froth that laps at the edge, and loose rests of it farther out.
    const lap = sin(time.mul(0.87).add(gust.mul(40)).add(p.x.add(p.y).mul(0.21))).mul(0.22).add(0.8).toVar();
    foam.assign(covered(smoothstep(0, lap.mul(1.5), ice).oneMinus().mul(0.75)).mul(smoothstep(lap.mul(0.9), lap.mul(1.7), ice).oneMinus()).mul(0.85));
    foam.assign(max(foam, covered(smoothstep(0.5, 4.5, ice).oneMinus().mul(wind.mul(0.14).add(0.2))).mul(smoothstep(2.5, 4.5, ice).oneMinus()).mul(0.6)));
    // A thin, torn ring where piles and hulls stand in the water.
    const ring = away.z.sub(lace.mul(0.3)).toVar(); foam.assign(max(foam, smoothstep(0.02, 0.24, ring).oneMinus().mul(smoothstep(0.25, 0.6, young)).mul(0.7)));
    // Falling ice: green light through the crests, white tops, and churned water where it went in.
    wave.assign(waves_(vec2(p.x, p.y), away));
    if (sea && openSea) crests(sea, { p, c, foam, wave, lost, eye, gust, old, young, covered, froth }, field);
    else {
    c.assign(mix(c, vec3(0.035, 0.24, 0.28), wave.x.mul(0.55).clamp(0, 0.7)));
    foam.assign(max(foam, covered(smoothstep(0.4, 1.7, wave.x).mul(0.8)).mul(smoothstep(0.35, 0.8, wave.x))));
    // The gusts choose which of the low waves of a channel carry a little white on top.
    if (sea) foam.assign(max(foam, covered(smoothstep(0.24, 0.5, wave.x).mul(0.55)).mul(smoothstep(0.2, 0.42, wave.x)).mul(smoothstep(0.42, 0.6, gust)).mul(away.w).mul(0.8)));
    Loop(MOST, ({ i }) => {
      const f = falls.element(i);
      If(f.z.greaterThan(0), () => {
        const d = length(p.sub(f.xy)).div(exp(f.z.mul(-0.9)).oneMinus().mul(7).add(3)).toVar();
        foam.assign(max(foam, covered(d.mul(-0.55).add(1.15).sub(f.z.mul(0.1)).clamp(0, 1)).mul(smoothstep(0.75, 1.15, d).oneMinus()).mul(smoothstep(4.5, 7.5, f.z).oneMinus())));
      });
    });
    }
    if (live) {
      // What boats have done: their waves, white foam that tears into lace as it gets old, and air under it that makes the water milky and green.
      const done = live.seen(p).toVar(), white = done.z.toVar(); wave.yz.addAssign(done.xy);
      c.assign(mix(c, vec3(0.075, 0.25, 0.275), clamp(done.w.mul(0.6).add(white.mul(0.2)), 0, 0.7)));
      foam.assign(max(foam, covered(min(white.mul(0.8), 0.9)).mul(smoothstep(0.03, 0.3, white)).mul(white.mul(0.3).add(0.6)).min(0.92)));
    }
    // The light of the sun and the picture of the sky spread as wide as the waves that are too small to see.
    surfaceRough.assign(pow(lost.add(m.roughness ** 4).add(grease.mul(0.012)), 0.25));

    // What stands around, seen in the water. The look goes on from here along the mirrored ray, for about as far as the next thing is, and there into the picture.
    const slope = tilt.add(wave.yz).toVar(), up = vec3(slope.x.negate(), 1, slope.y.negate()).normalize().toVar(), look = eye.normalize().toVar(), cosine = max(up.dot(look), 0.02).toVar();
    const ray = up.mul(cosine.mul(2)).sub(look).toVar(), room = min(ice, away.z.add(1.5)), reach = room.mul(room).mul(0.45).add(1.2).toVar();
    ray.y.assign(max(ray.y, 0.02));
    const there = positionWorld.add(ray.mul(reach)), seen = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(there.x, there.y.negate(), there.z, 1))).toVar(), spot = seen.xy.div(max(seen.w, 0.1)).mul(vec2(0.5, -0.5)).add(0.5);
    // Waves too small to see smear it, much more upwards than sideways.
    const spread = sqrt(lost.mul(0.5).add(0.0004)).toVar(), smear = spread.mul(reach).mul(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y).div(max(seen.w, 1)).mul(1.6).clamp(0.009, 0.16).toVar();
    const image = (texture(mirrored, spot).grad(vec2(smear.mul(0.32), 0), vec2(0, smear)) as unknown as Node<'vec4'>).toVar();
    // A rough sea mirrors less at a low angle than a smooth one.
    const share = float(0.02).add(pow(cosine.oneMinus(), exp(spread.mul(-2.69)).mul(5)).mul(0.98).div(pow(spread, 1.5).mul(22.7).add(1)));
    mirror.assign(vec4(image.rgb.mul(share), image.a).mul(foam.oneMinus()));
    c.assign(mix(c, vec3(0.74, 0.81, 0.85).mul(lace.mul(0.3).add(0.76)), foam)); body.assign(c.mul(vec3(0.3, 0.35, 0.42)).mul(image.a));
    return vec4(c, 1);
  })();

  m.roughnessNode = mix(surfaceRough, 0.9, foam);

  // Where something stands in the way, the water does not mirror the sky. That also takes the light of the sky from the water itself, which stays, so it is given back.
  // On an open sea that is the daylight that came in around a deck and shines out of the water below it.
  m.emissiveNode = mirror.rgb.add(openSea ? vec3(0.006, 0.03, 0.036).add(foam.mul(0.2)).mul(mirror.a) : body);
  m.aoNode = mirror.a.oneMinus();
  // Waves bend the edges of shadows. The step towards the sun changes no shadow, but tells `still.ts` to make the edges soft, so they do not cut the path of the sun.
  m.receivedShadowPositionNode = positionWorld.add(vec3(swing.x, 0, swing.y).mul(6)).add(NOW.sun.mul(1.5));

  m.normalNode = Fn(() => {
    // Tilts the normal in view space against a slope given in the world.
    const n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(tilt.x.mul(foam.mul(0.5).oneMinus()).add(wave.y), 0, tilt.y.mul(foam.mul(0.5).oneMinus()).add(wave.z), 0)).xyz.toVar();
    return n.sub(v.sub(n.mul(v.dot(n)))).normalize();
  })();
  return { material: m, time, waves: (p) => Fn(() => {
    // Something thin that floats would go under where the squares of the water cut off a crest or fill a trough, so the height is that of their triangles.
    const corner0 = vec2(SQUARES.x, SQUARES.z), cell = float(SQUARES.step), at = p.sub(corner0).div(cell).toVar(), low = at.floor().toVar(), f = at.fract().toVar(), far = f.x.add(f.y).greaterThan(1).toVar(), corner = low.add(select(far, vec2(1), vec2(0))).toVar();
    const high = (q: Node) => { const w = corner0.add((q as Vec2).mul(cell)).toVar(); return waves_(w, distances(w).toVar()).x; }, along = high(vec2(select(far, low.x, low.x.add(1)), corner.y)), across = high(vec2(corner.x, select(far, low.y, low.y.add(1)))), h = high(corner).toVar(), much = mix(f, f.oneMinus(), float(far as unknown as Node<'float'>));
    // The squares near the camera are so fine that the wave itself is right there, with what the live water adds.
    const exact = waves_(p, distances(p).toVar()).toVar(), flat = h.add(along.sub(h).mul(much.x)).add(across.sub(h).mul(much.y));
    return vec3(live ? select(SQUARES.fine(p), exact.x.add(live.height(p)), flat) : flat, exact.yz);
  })() as unknown as Node<'vec3'> };
}
