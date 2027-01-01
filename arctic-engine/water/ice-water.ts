import type { Texture } from 'three';
import {
  Break, cameraPosition, cameraProjectionMatrix, exp, float, Fn, If, length, Loop, max, min, mix, modelWorldMatrix, normalize, positionGeometry, positionWorld, pow, property, sin, smoothstep, sqrt,
  texture, vec2, vec3, vec4,
} from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { readWhere } from '../tsl/read-where.ts';
import { tornFoam, type LiveWater } from './live-water.ts';
import type { LongWaves } from './long-waves.ts';
import type { Reflections } from './reflections.ts';
import type { ShoreMap } from './shore-map.ts';
import { lace as laceOf, mirrorShare, mirrorsLikeWater, roughWater, seenSlope, tilted, windWaves, type Layer } from './surface.ts';
import type { Trails } from './trails.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
/** What the water borrows from the game. It releases none of it. */
export interface IceWater {
  /** Slow, seamless noise for gusts and worn edges. */ noise: Texture; /** What `waveTexture` made. */ picture: Texture;
  /** Where the wind blows to, in the plane of the water, in radians. */ way: number; /** The wind waves, large to small. */ layers: readonly Layer[]; /** The wind on the water, from 0 to 1. */ wind: Float;
  waves: LongWaves; shore: ShoreMap; reflections: Reflections;
  /** Water that answers to what moves in it, or null where nothing can compute it. */ live: LiveWater | null; /** What draws a trail then. */ trails?: Trails;
  /** The light on it, as a share of a clear day, for the colours that the water has of its own. */ daylight?: Vec3;
  /** Optional directional sky/probe radiance in linear light, supplied by the scene. */
  reflectionEnvironment?: (direction: Vec3) => Vec3;
}

/**
 * Open water between ice: wind waves that mirror what stands around, over a dark and cold body. Along the floes the ice goes on below the surface,
 * with froth that laps at its edge. The plane it is for lies flat, so its height is z.
 */
export function iceWater({ noise, picture, way, layers, wind, waves, shore, reflections, live, trails, daylight = vec3(1), reflectionEnvironment }: IceWater): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: 0x0a2a31, roughness: 0.13, metalness: 0 }), { time } = waves, { far: FAR } = shore; m.name = 'sea';
  mirrorsLikeWater(m);
  // The colour is worked out first and leaves these for the rest.
  const foam = property('float', 'seaFoam'), tilt = property('vec2', 'seaTilt'), rough = property('float', 'seaRough'), glow = property('vec3', 'seaGlow');
  const veiled = property('float', 'seaVeiled');
  m.positionNode = Fn(() => { const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz.toVar(); return positionGeometry.add(vec3(0, 0, waves.at(p as unknown as Vec2).x)); })();

  /** Ice below the water, where a look into it with this direction meets it: its light, and how much of it there is. The foot of a floe slopes out from its edge. */
  const below = Fn(([p, down, far]: [Vec2, Vec3, Float]) => {
    const step = down.xz.div(down.y.negate()).toVar(), depth = float(3).toVar();
    // Reads inside a branch have to name their level: about one point of the picture for each point of the screen.
    const level = max(far.mul(0.11).log2(), 0).toVar();
    // How far inside the ice the look is at each step, below 0 while it is still in the water. The place where it went in lies between two steps:
    // taking the step itself would draw a terrace for each of them along the floe.
    const before = vec2(0, -1).toVar(), nearest = float(-9).toVar();
    Loop({ start: 0, end: 9, type: 'int', condition: '<' }, ({ i }: { i: Node<'int'> }) => {
      const k = float(i), z = k.mul(k.mul(0.012).add(0.24)).add(0.12).toVar(), q = p.add(step.mul(z)).toVar(), s = shore.at(q as Vec2).toVar(), rag = float(texture(noise, q.mul(0.13)).level(level).r).sub(0.5).toVar();
      // Worn and uneven, and only a little wider under some floes: halfway between two of them that difference shows as a line.
      const reach = s.y.mul(0.16).add(0.72).add(rag.mul(1.5)), top = max(s.x.add(rag.mul(0.2)), 0).mul(2.1).add(rag.mul(0.6)).add(0.1), inside = min(z.sub(top), reach.sub(s.x).mul(0.8)).toVar();
      If(inside.greaterThan(0), () => { depth.assign(mix(before.x, z, before.y.div(before.y.sub(inside)))); nearest.assign(0); Break(); });
      If(inside.greaterThan(nearest), () => { nearest.assign(inside); depth.assign(z); }); before.assign(vec2(z, inside));
    });
    const hit = smoothstep(-0.4, 0, nearest);
    // Water takes away red first, on the way down as well as on the way back to the eye.
    const through = depth.mul(length(vec3(step.x, 1, step.y)).mul(0.8).add(1)), ice = vec3(0.5, 0.68, 0.74).mul(exp(through.mul(vec3(-1.5, -0.5, -0.43))));
    
    // The water in front of deep ice glows like any other water, or the foot of a floe would end in a dark line.
    veiled.assign(exp(through.mul(-0.43)).oneMinus()); return vec4(ice.mul(0.42), hit);
  });

  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar() as unknown as Vec2, ice = shore.at(p).x.toVar() as unknown as Float, open = smoothstep(0.3, FAR * 0.95, ice).toVar();
    const along = vec2(p.x.mul(Math.cos(way)).add(p.y.mul(Math.sin(way))), p.y.mul(Math.cos(way)).sub(p.x.mul(Math.sin(way))));
    // Gusts: wide, slow patches where the wind ruffles the water, and calmer water in between. Ice shelters the water beside it.
    const gust = float(texture(noise, along.mul(vec2(0.0075, 0.0125)).sub(time.mul(vec2(0.008, 0)))).r).toVar(), blow = smoothstep(0.34, 0.62, gust).mul(wind.mul(0.8).add(0.5)).toVar();
    const near = smoothstep(0.4, 5, ice).oneMinus().toVar(), wake = (live ? live.seen(p) : trails ? vec4(trails.seen(p), 0) : vec4(0)).toVar(), shelter = mix(0.5, 1, open).toVar();
    // White tops where the wind is strong and the water open. No picture of froth is read where nothing makes any.
    const windy = readWhere(wind.greaterThan(0.3), noise, along.mul(vec2(0.052, 0.021)).sub(time.mul(vec2(0.05, 0))) as unknown as Vec2).r, crest = smoothstep(0.52, 0.72, windy).mul(smoothstep(0.3, 0.9, wind)).mul(0.55).toVar();
    const { both: lace, covered } = laceOf(picture, p, time, 0.43, near.greaterThan(0).or(crest.greaterThan(0)).or(wake.z.greaterThan(0)));
    // New ice, like grease, in torn patches between the floes: it calms the ripples and dulls the mirror.
    const grease = smoothstep(0.62, 0.84, near.mul(0.3).add(gust.mul(0.6)).add(lace.mul(0.24))).mul(near).mul(wind.mul(0.5).oneMinus()).toVar();

    const { slope: g, lost } = windWaves(p, { picture, way, time, layers, much: (n) => mix(1, blow.mul(0.95).add(0.42), (n + 1) / 4).mul(wind.mul(0.75).add(0.75)).mul(shelter).mul(grease.mul(0.2 + n * 0.22).oneMinus()) });
    const eye = cameraPosition.sub(positionWorld).toVar(), long = waves.at(p).toVar();
    tilt.assign(seenSlope(g, lost, eye).add(long.yz).add(wake.xy));

    // Froth that laps at the edge, and loose rests of it farther out.
    const lap = sin(time.mul(0.87).add(gust.mul(40)).add(p.x.add(p.y).mul(0.21))).mul(0.2).add(0.5).toVar();
    foam.assign(covered(smoothstep(0, lap.mul(1.3), ice).oneMinus().mul(0.42) as Float).mul(smoothstep(lap.mul(0.5), lap.mul(1.3), ice).oneMinus()).mul(0.9));
    foam.assign(max(foam, covered(smoothstep(0.5, 3.6, ice).oneMinus().mul(blow.mul(0.12).add(0.05)) as Float).mul(smoothstep(2, 3.6, ice).oneMinus()).mul(0.5)));
    foam.assign(max(foam, covered(crest as unknown as Float).mul(open).mul(0.75)).max(live ? tornFoam(wake.z, covered) : covered(wake.z).mul(smoothstep(0, 0.12, wake.z)).mul(0.95)));
    // Slush that the swell has pushed against the ice: wide in some places, none in others, and it fills the small bays of the foot.
    const beside = ice.lessThan(0.75), broad = readWhere(beside, noise, p.mul(0.085) as unknown as Vec2).r.sub(0.5).mul(1.7), ragged = readWhere(beside, noise, p.mul(0.61).add(0.3) as unknown as Vec2).r.sub(0.5).mul(0.9), lumps = readWhere(beside, picture, p.mul(0.9).add(0.6) as unknown as Vec2).b.sub(0.5).mul(0.7);
    foam.assign(max(foam, smoothstep(0.04, -0.12, ice.sub(broad).sub(ragged).sub(lumps).sub(lap.mul(0.1)))));
    foam.mulAssign(smoothstep(0.25, 0.85, readWhere(foam.greaterThan(0), picture, p.mul(1.35).add(time.mul(0.012)) as unknown as Vec2).b).mul(0.75).add(0.25));
    rough.assign(roughWater(lost, m.roughness, grease.mul(0.012)));

    // Mirror: the look goes on along the mirrored ray, for about as far as the next thing is, and there into the picture.
    const up = normalize(vec3(tilt.x.negate(), 1, tilt.y.negate())).toVar(), look = normalize(eye).toVar(), cosine = max(up.dot(look), 0.02).toVar(), ray = up.mul(cosine.mul(2)).sub(look).toVar(); ray.y.assign(max(ray.y, 0.02));
    const reach = ice.max(0).mul(1.6).add(1).mul(mix(1, 6, smoothstep(FAR * 0.7, FAR, ice))).toVar(), there = positionWorld.add(ray.mul(reach)) as unknown as Vec3;
    const spread = sqrt(lost.mul(0.5).add(0.0003)).toVar(), smear = spread.mul(reach).mul(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y).div(max(length(eye).add(reach), 1)).mul(1.4).clamp(0.003, 0.14).toVar();
    const share = mirrorShare(cosine, spread).mul(grease.mul(0.45).oneMinus()).mul(foam.oneMinus()).toVar();
    const reflected = reflections.at(there, vec2(smear.mul(0.22), smear) as unknown as Vec2).toVar();
    // Recover missing radiance from the scene's environment rather than smear the mirror border.
    // The daylight tint is only an approximate sky when the scene supplies no directional source.
    const environment = reflectionEnvironment ? reflectionEnvironment(normalize(ray) as unknown as Vec3) : vec3(0.23, 0.32, 0.42).mul(daylight);
    const image = reflected.rgb.add(environment.mul(reflected.a.clamp(0, 1).oneMinus()));

    // Into the water: the look bends down.
    const calm = normalize(mix(vec3(0, 1, 0), up, 0.3)).toVar(), bent = normalize(look.negate().div(1.333).add(calm.mul(float(cosine).div(1.333).sub(sqrt(float(1).sub(float(1).sub(cosine.mul(cosine)).div(1.777))))))).toVar(), under = vec4(0).toVar();
    // There is ice below the water beside a floe only.
    veiled.assign(0);
    If(ice.lessThan(FAR * 0.99), () => { under.assign(below(p, vec3(bent.x, min(bent.y, -0.2), bent.z) as unknown as Vec3, length(eye) as unknown as Float)); });
    const deep = vec3(0.0075, 0.036, 0.05).mul(gust.mul(0.5).add(0.75)).add(vec3(0.004, 0.05, 0.055).mul(pow(near, 2).mul(0.4))).add(vec3(0.004, 0.03, 0.032).mul(long.x.mul(3).clamp(0, 1))).toVar(); deep.assign(mix(deep, vec3(0.03, 0.12, 0.135), wake.w.mul(0.6).add(wake.z.mul(0.2)).clamp(0, 0.7))); const day = wind.mul(-0.25).add(1);
    const body = mix(mix(deep, deep.mul(veiled.mul(0.9)).add(under.rgb.mul(0.85)), under.a), vec3(0.13, 0.21, 0.245), grease.mul(0.32)).mul(day).mul(daylight);
    glow.assign(image.mul(share).add(body.mul(share.oneMinus()).mul(foam.oneMinus())).add(vec3(0.3, 0.39, 0.46).mul(daylight).mul(foam)));
    // Only froth and slush have a surface of their own for the lamp to shine on.
    return vec4(mix(vec3(0.004, 0.014, 0.018).add(grease.mul(0.06)), vec3(0.62, 0.7, 0.76), foam), 1);
  })();
  m.roughnessNode = mix(rough, 0.9, foam); m.emissiveNode = glow;
  // The light of the sky is in the mirror and in the colour of the water already.
  m.aoNode = float(0);
  Object.assign(m, { setupEnvironment: () => null });
  m.normalNode = Fn(() => tilted(tilt.mul(foam.mul(0.5).oneMinus())))();
  return m;
}
