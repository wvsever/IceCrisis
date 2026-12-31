import type { Texture } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  cameraPosition, cameraViewMatrix, exp, float, Fn, If, length, Loop, materialColor, max, min, mix, modelWorldMatrix, normalViewGeometry, positionGeometry, positionWorld,
  pow, property, select, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { falls, MOST, swell } from './swell.ts';
import { STEEPEST, waveTexture } from './water-waves.ts';

type Vec2 = Node<'vec2'>;

/** A map of how far the ice is, for the water: 0 at the ice, 1 at `far` metres or more. Red counts all ice, green only the banks. */
export interface Shore { map: Texture; /** Corner and size of the map in the world. */ x: number; z: number; w: number; h: number; far: number }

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

/** Open water: wind waves that mirror the sky over a dark, cold body. Near ice it is clear and turquoise, with froth that laps at the edge and thin new ice. */
export function waterMaterial(noise: Texture, shore: Shore): { material: MeshStandardNodeMaterial; time: { value: number } } {
  const m = new MeshStandardNodeMaterial({ color: 0x0a2a31, roughness: 0.15, metalness: 0 }), time = uniform(0), picture = waves ??= waveTexture();
  /** Metres to all ice (x) and to the banks (y). Read first, chosen afterwards: WGSL forbids most reads inside a branch. The map has one level only, and a vertex shader must name it. */
  const distances = (p: Vec2) => {
    const at = p.sub(vec2(shore.x, shore.z)).div(vec2(shore.w, shore.h)).toVar(), read = texture(shore.map, at).level(float(0)).xy.mul(shore.far);
    return select(at.x.greaterThan(0).and(at.y.greaterThan(0)).and(at.x.lessThan(1)).and(at.y.lessThan(1)), read, vec2(shore.far));
  };
  const froth = (p: Vec2) => float(texture(picture, p).b);
  // The colour is worked out first and leaves these for the roughness and the normal.
  const foam = property('float', 'waterFoam'), wave = property('vec3', 'waterWave'), tilt = property('vec2', 'waterTilt'), surfaceRough = property('float', 'waterSurfaceRough');

  // The water lies flat in the model, so its height is z there.
  m.positionNode = Fn(() => {
    const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz.toVar();
    return positionGeometry.add(vec3(0, 0, swell(vec2(p.x, p.y), float(distances(p).y)).x));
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
    // Falling ice: green light through the crests, white tops, and churned water where it went in.
    wave.assign(swell(vec2(p.x, p.y), float(away.y))); c.assign(mix(c, vec3(0.035, 0.24, 0.28), wave.x.mul(0.55).clamp(0, 0.7)));
    foam.assign(max(foam, covered(smoothstep(0.4, 1.7, wave.x).mul(0.8)).mul(smoothstep(0.35, 0.8, wave.x))));
    Loop(MOST, ({ i }) => {
      const f = falls.element(i);
      If(f.z.greaterThan(0), () => {
        const d = length(p.sub(f.xy)).div(exp(f.z.mul(-0.9)).oneMinus().mul(7).add(3)).toVar();
        foam.assign(max(foam, covered(d.mul(-0.55).add(1.15).sub(f.z.mul(0.1)).clamp(0, 1)).mul(smoothstep(0.75, 1.15, d).oneMinus()).mul(smoothstep(4.5, 7.5, f.z).oneMinus())));
      });
    });
    // The light of the sun and the picture of the sky spread as wide as the waves that are too small to see.
    surfaceRough.assign(pow(lost.add(m.roughness ** 4).add(grease.mul(0.012)), 0.25));
    return vec4(mix(c, vec3(0.74, 0.81, 0.85), foam), 1);
  })();

  m.roughnessNode = mix(surfaceRough, 0.9, foam);

  m.normalNode = Fn(() => {
    // Tilts the normal in view space against a slope given in the world.
    const n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(tilt.x.mul(foam.mul(0.5).oneMinus()).add(wave.y), 0, tilt.y.mul(foam.mul(0.5).oneMinus()).add(wave.z), 0)).xyz.toVar();
    return n.sub(v.sub(n.mul(v.dot(n)))).normalize();
  })();
  return { material: m, time };
}
