import { Vector4, type Texture } from 'three';
import {
  Break, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, length, Loop, max, min, mix, modelWorldMatrix, normalViewGeometry, normalize, positionGeometry, positionWorld, pow, property, sin, smoothstep, specularColor, specularColorBlended, specularF90, sqrt,
  texture, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { STEEPEST, waveTexture } from '../../../arctic-engine/water/water-waves.ts';
import { mirrored } from './reflection.ts';
import { FAR, shoreAt } from './shore.ts';
import { seaTime as time, swell } from './swell.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
/** The wind on the water, from 0 to 1. */
export const wind = uniform(0.1);
/** Where the wind blows to, in the plane of the water, in radians. */
const WIND = 0.38;
/** The picture of waves of Ice Race at four sizes: metres that it covers, away from the wind, metres per second, and how much the water slopes. */
const LAYERS = [{ size: 34, turn: 0.2, speed: 2.6, steep: 0.05 }, { size: 14.3, turn: -0.52, speed: 1.7, steep: 0.062 }, { size: 5.3, turn: 0.71, speed: 1.05, steep: 0.07 }, { size: 2.1, turn: -0.17, speed: 0.6, steep: 0.075 }] as const;
/** Bears in the water: place (x and z), the way they face, and how strongly they stir it; 0 is nobody. */
export const SWIMMERS = Array.from({ length: 8 }, () => new Vector4(0, 0, 0, 0));
const swimmers = uniformArray<'vec4'>(SWIMMERS, 'vec4');
/** Whether anyone swims. */ export const swimming = uniform(0);
/** What swimmers do to the water at a place: its slopes in x and y, the share of froth in z. */
const wakes = Fn(([p]: [Vec2]) => {
  const sum = vec3(0).toVar();
  If(swimming.greaterThan(0), () => { Loop(SWIMMERS.length, ({ i }) => {
    const s = swimmers.element(i), d = p.sub(s.xy).toVar();
    If(s.w.greaterThan(0).and(d.dot(d).lessThan(190)), () => {
      const ahead = vec2(s.z.sin(), s.z.cos()).toVar(), side = vec2(ahead.y, ahead.x.negate()).toVar(), along = d.dot(ahead).toVar(), across = d.dot(side).toVar(), behind = along.negate().add(0.7).toVar();
      // Two arms that open behind the bear, short waves in them, and rings where it treads the water.
      const arm = across.abs().sub(behind.max(0).mul(0.34)).sub(0.32).toVar(), much = smoothstep(-0.2, 0.7, behind).mul(exp(behind.max(0).mul(-0.24))).mul(exp(arm.mul(arm).mul(-2.6))).mul(s.w).toVar();
      sum.xy.addAssign(side.mul(across.sign()).sub(ahead.mul(0.4)).mul(sin(arm.mul(6.5).add(0.6)).mul(much).mul(0.34)));
      const body = length(vec2(across.div(0.62), along.div(1.35))).toVar(), ring = exp(body.sub(1).mul(-1.3)).mul(smoothstep(0.7, 1.1, body)).mul(s.w.mul(0.6).add(0.4)).toVar();
      sum.xy.addAssign(d.div(length(d).max(0.2)).mul(sin(body.mul(7).sub(time.mul(5.5))).mul(ring).mul(0.2)));
      const churned = smoothstep(1.55, 1, body).mul(0.62).max(smoothstep(0.55, 0.1, across.abs().sub(behind.max(0).mul(0.07))).mul(smoothstep(0, 0.6, behind)).mul(exp(behind.max(0).mul(-0.55))).mul(0.6)).max(much.mul(smoothstep(0.35, 0, arm.abs())).mul(0.42));
      sum.z.assign(max(sum.z, churned.mul(s.w)));
    });
  }); });
  return sum;
});
let waves: Texture | undefined;

/**
 * Open water between ice: wind waves that mirror what stands around, over a dark and cold body. Along the floes the ice goes on below the surface,
 * with froth that laps at its edge. The plane it is for lies flat, so its height is z.
 */
export function waterMaterial(noise: Texture): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: 0x0a2a31, roughness: 0.13, metalness: 0 }), picture = waves ??= waveTexture(), froth = (p: Vec2) => float(texture(picture, p).b); m.name = 'sea';
  // Water mirrors half as much as three.js takes for granted when you look straight down on it.
  Object.assign(m, { setupSpecular() { specularColor.assign(vec3(0.02)); specularColorBlended.assign(vec3(0.02)); specularF90.assign(1); } });
  // The colour is worked out first and leaves these for the rest.
  const foam = property('float', 'seaFoam'), tilt = property('vec2', 'seaTilt'), rough = property('float', 'seaRough'), glow = property('vec3', 'seaGlow');
  const veiled = property('float', 'seaVeiled');
  m.positionNode = Fn(() => { const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz.toVar(); return positionGeometry.add(vec3(0, 0, swell(p.x, p.y).x)); })();

  /** Ice below the water, where a look into it with this direction meets it: its light, and how much of it there is. The foot of a floe slopes out from its edge. */
  const below = Fn(([p, down, far]: [Vec2, Vec3, Float]) => {
    const step = down.xz.div(down.y.negate()).toVar(), depth = float(3).toVar();
    // Reads inside a branch have to name their level: about one point of the picture for each point of the screen.
    const level = max(far.mul(0.11).log2(), 0).toVar();
    // How far inside the ice the look is at each step, below 0 while it is still in the water. The place where it went in lies between two steps:
    // taking the step itself would draw a terrace for each of them along the floe.
    const before = vec2(0, -1).toVar(), nearest = float(-9).toVar();
    Loop({ start: 0, end: 9, type: 'int', condition: '<' }, ({ i }: { i: Node<'int'> }) => {
      const k = float(i), z = k.mul(k.mul(0.012).add(0.24)).add(0.12).toVar(), q = p.add(step.mul(z)).toVar(), s = shoreAt(q as Vec2).toVar(), rag = float(texture(noise, q.mul(0.13)).level(level).r).sub(0.5).toVar();
      // Worn and uneven, and only a little wider under some floes: halfway between two of them that difference shows as a line.
      const reach = s.y.mul(0.16).add(0.72).add(rag.mul(1.5)), top = max(s.x.add(rag.mul(0.2)), 0).mul(2.1).add(rag.mul(0.6)).add(0.1), inside = min(z.sub(top), reach.sub(s.x).mul(0.8)).toVar();
      If(inside.greaterThan(0), () => { depth.assign(mix(before.x, z, before.y.div(before.y.sub(inside)))); nearest.assign(0); Break(); });
      If(inside.greaterThan(nearest), () => { nearest.assign(inside); depth.assign(z); }); before.assign(vec2(z, inside));
    });
    const hit = smoothstep(-0.4, 0, nearest);
    // Water takes away red first, on the way down as well as on the way back to the eye.
    const way = depth.mul(length(vec3(step.x, 1, step.y)).mul(0.8).add(1)), ice = vec3(0.5, 0.68, 0.74).mul(exp(way.mul(vec3(-1.5, -0.5, -0.43))));
    
    // The water in front of deep ice glows like any other water, or the foot of a floe would end in a dark line.
    veiled.assign(exp(way.mul(-0.43)).oneMinus()); return vec4(ice.mul(0.42), hit);
  });

  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar() as unknown as Vec2, shore = shoreAt(p).toVar(), ice = shore.x.toVar() as unknown as Float, open = smoothstep(0.3, FAR * 0.95, ice).toVar();
    const along = vec2(p.x.mul(Math.cos(WIND)).add(p.y.mul(Math.sin(WIND))), p.y.mul(Math.cos(WIND)).sub(p.x.mul(Math.sin(WIND))));
    // Gusts: wide, slow patches where the wind ruffles the water, and calmer water in between. Ice shelters the water beside it.
    const gust = float(texture(noise, along.mul(vec2(0.0075, 0.0125)).sub(time.mul(vec2(0.008, 0)))).r).toVar(), blow = smoothstep(0.34, 0.62, gust).mul(wind.mul(0.8).add(0.5)).toVar();
    const old = froth(p.mul(0.171).add(time.mul(vec2(0.011, 0.007))) as Vec2).toVar(), young = froth(vec2(p.y.mul(0.43), p.x.mul(-0.43)).add(time.mul(vec2(-0.016, 0.013))) as Vec2).toVar(), lace = old.mul(0.55).add(young.mul(0.45)).toVar();
    /** Froth that covers about this share of the water. */
    const covered = (share: Float) => smoothstep(share.mul(0.82).add(0.09).oneMinus(), share.mul(0.82).oneMinus().add(0.24), lace);
    // New ice, like grease, in torn patches between the floes: it calms the ripples and dulls the mirror.
    const near = smoothstep(0.4, 5, ice).oneMinus().toVar(), grease = smoothstep(0.62, 0.84, near.mul(0.3).add(gust.mul(0.6)).add(lace.mul(0.24))).mul(near).mul(wind.mul(0.5).oneMinus()).toVar();

    const wake = wakes(p).toVar(), g = vec2(0).toVar(), lost = float(0).toVar(), shelter = mix(0.5, 1, open).toVar();
    LAYERS.forEach(({ size, turn, speed, steep }, n) => {
      const c = Math.cos(WIND + turn), s = Math.sin(WIND + turn), at = vec2(p.x.mul(c).add(p.y.mul(s)), p.y.mul(c).sub(p.x.mul(s))).div(size).sub(vec2(time.mul(speed / size), n * 0.37));
      const read = texture(picture, at).toVar(), lean = read.rg.mul(2).sub(256 / 255).mul(STEEPEST).toVar();
      const much = mix(1, blow.mul(0.95).add(0.42), (n + 1) / 4).mul(wind.mul(0.75).add(0.75)).mul(shelter).mul(grease.mul(0.2 + n * 0.22).oneMinus()).mul(steep).toVar();
      g.addAssign(vec2(lean.x.mul(c).sub(lean.y.mul(s)), lean.x.mul(s).add(lean.y.mul(c))).mul(much));
      // What the picture averaged away within this pixel makes the water rougher.
      lost.addAssign(max(float(read.a).mul(STEEPEST * STEEPEST).sub(lean.dot(lean)).sub(0.04), 0).mul(much).mul(much));
    });
    const eye = cameraPosition.sub(positionWorld).toVar(), flat = max(length(eye.xz), 0.01).toVar(), facing = eye.xz.div(flat).toVar(), long = swell(p.x, p.y).toVar();
    // Seen from low, a wave shows the side that is turned to you and hides the other one.
    g.subAssign(facing.mul(max(g.dot(facing).sub(eye.y.div(flat).mul(0.7)), 0).mul(0.96))); g.subAssign(facing.mul(min(lost.mul(flat).div(max(eye.y, 0.3)), sqrt(lost).mul(0.9)))); tilt.assign(g.add(long.yz).add(wake.xy));

    // Froth that laps at the edge, loose rests of it farther out, and white tops where the wind is strong and the water open.
    const lap = sin(time.mul(0.87).add(gust.mul(40)).add(p.x.add(p.y).mul(0.21))).mul(0.2).add(0.5).toVar();
    const bubbles = smoothstep(0.25, 0.85, froth(p.mul(1.35).add(time.mul(0.012)) as Vec2)).mul(0.75).add(0.25).toVar();
    foam.assign(covered(smoothstep(0, lap.mul(1.3), ice).oneMinus().mul(0.42) as Float).mul(smoothstep(lap.mul(0.5), lap.mul(1.3), ice).oneMinus()).mul(0.9));
    foam.assign(max(foam, covered(smoothstep(0.5, 3.6, ice).oneMinus().mul(blow.mul(0.12).add(0.05)) as Float).mul(smoothstep(2, 3.6, ice).oneMinus()).mul(0.5)));
    const crest = float(texture(noise, along.mul(vec2(0.052, 0.021)).sub(time.mul(vec2(0.05, 0)))).r); foam.assign(max(foam, covered(smoothstep(0.52, 0.72, crest).mul(smoothstep(0.3, 0.9, wind)).mul(0.55) as Float).mul(open).mul(0.75)).max(covered(wake.z as unknown as Float).mul(smoothstep(0, 0.12, wake.z)).mul(0.95)).mul(bubbles));
    rough.assign(pow(lost.add(m.roughness ** 4).add(grease.mul(0.012)), 0.25));

    // Mirror: the look goes on along the mirrored ray, for about as far as the next thing is, and there into the picture.
    const up = normalize(vec3(tilt.x.negate(), 1, tilt.y.negate())).toVar(), look = normalize(eye).toVar(), cosine = max(up.dot(look), 0.02).toVar(), ray = up.mul(cosine.mul(2)).sub(look).toVar(); ray.y.assign(max(ray.y, 0.02));
    const reach = ice.max(0).mul(1.6).add(1).mul(mix(1, 6, smoothstep(FAR * 0.7, FAR, ice))).toVar(), there = positionWorld.add(ray.mul(reach)) as unknown as Vec3;
    const spread = sqrt(lost.mul(0.5).add(0.0003)).toVar(), smear = spread.mul(reach).mul(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y).div(max(length(eye).add(reach), 1)).mul(1.4).clamp(0.003, 0.14).toVar();
    // A rough sea mirrors less at a low angle than a smooth one.
    const share = float(0.02).add(pow(cosine.oneMinus(), exp(spread.mul(-2.69)).mul(5)).mul(0.98).div(pow(spread, 1.5).mul(22.7).add(1))).mul(grease.mul(0.45).oneMinus()).mul(foam.oneMinus()).toVar();
    const image = mirrored(there, vec2(smear.mul(0.22), smear) as unknown as Vec2);

    // Into the water: the look bends down.
    const calm = normalize(mix(vec3(0, 1, 0), up, 0.3)).toVar(), bent = normalize(look.negate().div(1.333).add(calm.mul(float(cosine).div(1.333).sub(sqrt(float(1).sub(float(1).sub(cosine.mul(cosine)).div(1.777))))))).toVar(), under = vec4(0).toVar();
    // There is ice below the water beside a floe only.
    veiled.assign(0);
    If(ice.lessThan(FAR * 0.99), () => { under.assign(below(p, vec3(bent.x, min(bent.y, -0.2), bent.z) as unknown as Vec3, length(eye) as unknown as Float)); });
    const deep = vec3(0.0075, 0.036, 0.05).mul(gust.mul(0.5).add(0.75)).add(vec3(0.004, 0.05, 0.055).mul(pow(near, 2).mul(0.4))).add(vec3(0.004, 0.03, 0.032).mul(long.x.mul(3).clamp(0, 1))).toVar(), day = wind.mul(-0.25).add(1);
    const body = mix(mix(deep, deep.mul(veiled.mul(0.9)).add(under.rgb.mul(0.85)), under.a), vec3(0.13, 0.21, 0.245), grease.mul(0.32)).mul(day);
    glow.assign(image.mul(share).add(body.mul(share.oneMinus()).mul(foam.oneMinus())).add(vec3(0.3, 0.39, 0.46).mul(foam)));
    // Only froth and slush have a surface of their own for the lamp to shine on.
    return vec4(mix(vec3(0.004, 0.014, 0.018).add(grease.mul(0.06)), vec3(0.62, 0.7, 0.76), foam), 1);
  })();
  m.roughnessNode = mix(rough, 0.9, foam); m.emissiveNode = glow;
  // The light of the sky is in the mirror and in the colour of the water already.
  m.aoNode = float(0);
  m.normalNode = Fn(() => { const n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(tilt.x.mul(foam.mul(0.5).oneMinus()), 0, tilt.y.mul(foam.mul(0.5).oneMinus()), 0)).xyz.toVar(); return n.sub(v.sub(n.mul(v.dot(n)))).normalize(); })();
  return m;
}
/** The sea draws its edge itself now, from the map of the shore. */
export function rimMaterial(_noise: Texture): MeshBasicNodeMaterial { const m = new MeshBasicNodeMaterial(); m.visible = false; return m; }
