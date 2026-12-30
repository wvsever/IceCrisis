import type { Texture } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  cameraViewMatrix, exp, float, Fn, If, length, Loop, materialColor, max, mix, modelWorldMatrix, normalViewGeometry, positionGeometry, positionView, positionWorld,
  pow, property, select, sin, smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { slopeOf } from './noise.ts';
import { falls, MOST, swell } from './swell.ts';

type Vec2 = Node<'vec2'>;

/** A map of how far the ice is, for the water: 0 at the ice, 1 at `far` metres or more. Red counts all ice, green only the banks. */
export interface Shore { map: Texture; /** Corner and size of the map in the world. */ x: number; z: number; w: number; h: number; far: number }

/** Open water that ripples and mirrors the sky. Near ice it is clear and turquoise, with foam that laps at the edge. */
export function waterMaterial(noise: Texture, shore: Shore): { material: MeshStandardNodeMaterial; time: { value: number } } {
  const m = new MeshStandardNodeMaterial({ color: 0x0d3f56, roughness: 0.12, metalness: 0 }), time = uniform(0), slopes = slopeOf(noise);
  /** Metres to all ice (x) and to the banks (y). Read first, chosen afterwards: WGSL forbids most reads inside a branch. The map has one level only, and a vertex shader must name it. */
  const distances = (p: Vec2) => {
    const at = p.sub(vec2(shore.x, shore.z)).div(vec2(shore.w, shore.h)).toVar(), read = texture(shore.map, at).level(float(0)).xy.mul(shore.far);
    return select(at.x.greaterThan(0).and(at.y.greaterThan(0)).and(at.x.lessThan(1)).and(at.y.lessThan(1)), read, vec2(shore.far));
  };
  const cloud = (p: Vec2) => texture(noise, p).r, lean = (p: Vec2) => texture(slopes, p).rg.mul(2).sub(1.004);
  /** Drifting places in the noise, shared by the colour and the ripples. */
  const wide = (p: Vec2) => p.mul(0.021).add(time.mul(vec2(0.006, 0.004))), near = (p: Vec2) => p.mul(0.067).sub(time.mul(vec2(0.011, 0.015)));
  // The colour is worked out first and leaves these for the roughness and the normal.
  const foam = property('float', 'waterFoam'), wave = property('vec3', 'waterWave');

  // The water lies flat in the model, so its height is z there.
  m.positionNode = Fn(() => {
    const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz.toVar();
    return positionGeometry.add(vec3(0, 0, swell(vec2(p.x, p.y), float(distances(p).y)).x));
  })();

  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(), a = cloud(wide(p)).toVar(), b = cloud(near(p)).toVar(), fine = cloud(p.mul(0.31).add(time.mul(vec2(0.012, -0.009)))).toVar();
    const away = distances(p).toVar(), ice = away.x, lap = sin(time.mul(1.1).add(a.mul(14))).mul(0.35).add(0.75).toVar();
    const c = materialColor.rgb.mul(a.mul(0.6).add(b.mul(0.4)).add(0.6)).toVar();
    c.assign(mix(c, vec3(0.07, 0.36, 0.43).mul(b.mul(0.5).add(0.75)), pow(smoothstep(0, shore.far, ice).oneMinus(), 1.6).mul(0.85)));
    foam.assign(smoothstep(0.34, 0.62, fine.add(ice.div(lap).oneMinus().mul(0.42))).mul(smoothstep(lap.mul(0.7), lap.mul(1.7), ice).oneMinus()));
    foam.assign(max(foam, smoothstep(0.6, 0.72, fine).mul(smoothstep(0.52, 0.66, a)).mul(0.3).mul(smoothstep(1, shore.far, ice).oneMinus())));
    // Falling ice: green light through the crests, white tops, and churned water where it went in.
    wave.assign(swell(vec2(p.x, p.y), float(away.y))); c.assign(mix(c, vec3(0.06, 0.34, 0.4), wave.x.mul(0.55).clamp(0, 0.7)));
    foam.assign(max(foam, smoothstep(0.25, 0.6, fine.add(smoothstep(0.35, 1.5, wave.x).sub(0.75).mul(0.4))).mul(smoothstep(0.35, 1.1, wave.x))));
    Loop(MOST, ({ i }) => {
      const f = falls.element(i);
      If(f.z.greaterThan(0), () => {
        const d = length(p.sub(f.xy)).div(exp(f.z.mul(-0.9)).oneMinus().mul(7).add(3)).toVar();
        foam.assign(max(foam, smoothstep(0.22, 0.6, fine.add(d.oneMinus().mul(0.55)).sub(f.z.mul(0.055))).mul(smoothstep(0.8, 1.15, d).oneMinus()).mul(smoothstep(4.5, 7.5, f.z).oneMinus())));
      });
    });
    return vec4(mix(c, vec3(0.86, 0.93, 0.96), foam.mul(0.85)), 1);
  })();

  m.roughnessNode = mix(float(0.12), 0.9, foam);

  m.normalNode = Fn(() => {
    const p = positionWorld.xz, g = lean(wide(p)).mul(0.2).add(lean(near(p)).mul(0.26)).add(lean(p.mul(0.23).add(time.mul(vec2(-0.03, 0.02)))).mul(0.2)).div(length(positionView).mul(0.012).add(1)).toVar();
    // Tilts the normal in view space against a slope given in the world.
    const n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(g.x.add(wave.y), 0, g.y.add(wave.z), 0)).xyz.toVar();
    return n.sub(v.sub(n.mul(v.dot(n)))).normalize();
  })();
  return { material: m, time };
}
