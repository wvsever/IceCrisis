/** Ice, snow and rock: coloured, roughened and tilted from the position in the world. */
import { Color, DoubleSide, type Texture } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  abs, attribute, cameraViewMatrix, dot, exp, float, length, materialReference, max, mix, normalize, normalView, normalWorldGeometry, positionLocal, positionView, positionViewDirection, positionWorld, referenceAttribute, sin, smoothstep, texture, varying, vec3, vec4,
} from 'three/tsl';
import { slopeOf } from './noise.ts';
import { swell } from './swell.ts';

type Vec3 = Node<'vec3'>;
export interface Look {
  snow?: number; deep?: number; light?: number; glow?: number;
  /** Least roughness where there is no snow. */
  rough?: number;
  /** Below 1 for things far away and large. */
  scale?: number;
  /** Loose ice that the waves lift: only for an InstancedMesh. */
  floats?: boolean;
  /** Ground without snow where the attribute `bare` is above zero. */
  bare?: boolean;
  /** Distinct surface character for rock and glacial ice; other ice keeps its existing look. */
  geology?: 'rock' | 'glacier';
}

/** A number or colour of the material that is being drawn, from `userData.ice`. It is not part of the program. */
const own = <T extends 'float' | 'color'>(name: string, type: T) => materialReference(`userData.ice.${name}`, type) as unknown as Node<T extends 'color' ? 'vec3' : 'float'>;

/** Ice on the waves. The three.js instancing has already put `positionLocal` in the mesh, so the lift goes along the upright of the instance. Shadows use it too. */
const lifted = (() => {
  const matrix = referenceAttribute('instanceMatrix', 'mat4') as unknown as Node<'mat4'>;
  const upright = matrix.mul(vec4(0, 1, 0, 0)).xyz, origin = matrix.mul(vec4(0, 0, 0, 1)).xyz;
  const height = swell as unknown as (p: Node<'vec2'>, room: Node<'float'>) => Vec3;
  // An instance without size is hidden; it has to stay a single point.
  return positionLocal.add(upright.div(max(length(upright), 1e-6)).mul(height(origin.xz, float(1.2)).x));
})();

/** The nodes of one kind of ice. All materials of that kind use the same ones, and so the same programs. */
function surface(noise: Texture, { floats, bare, geology }: Look) {
  const uSnow = own('snow', 'float'), uGlow = own('glow', 'float'), uRough = own('rough', 'float'), uScale = own('scale', 'float'), uDeep = own('deep', 'color'), uLight = own('light', 'color');
  const slopes = slopeOf(noise), world = positionWorld;
  // The normal of the shape itself, also seen from behind: snow lies on what points up.
  const wn = normalize(normalWorldGeometry).toVar(), w2 = wn.mul(wn), w4 = w2.mul(w2).toVar(), w = w4.div(w4.x.add(w4.y).add(w4.z)).toVar();
  const tri = (p: Vec3) => texture(noise, p.zy).mul(w.x).add(texture(noise, p.xz).mul(w.y)).add(texture(noise, p.xy).mul(w.z)).toVar();
  const lean = (p: Node<'vec2'>) => texture(slopes, p).rg.mul(2).sub(1.004);
  const slope = (p: Vec3) => {
    const a = lean(p.zy), b = lean(p.xz), c = lean(p.xy);
    return vec3(0, a.y, a.x).mul(w.x).add(vec3(b.x, 0, b.y).mul(w.y)).add(vec3(c.x, c.y, 0).mul(w.z));
  };

  const big = tri(world.mul(vec3(0.045, 0.07, 0.045)).mul(uScale)), mid = tri(world.mul(0.13).mul(uScale));
  let tone: Vec3, cover: Node<'float'>, snow: Vec3 = mix(vec3(0.56, 0.68, 0.8), vec3(0.8, 0.85, 0.9), mid.r.add(0.2));
  if (geology === 'glacier') {
    // Stretched vertical ice grain, darker narrow crevasses, and pale compressed layers.
    const flow = tri(world.mul(vec3(0.19, 0.025, 0.19)).mul(uScale)), layers = tri(world.mul(vec3(0.018, 0.22, 0.018)).mul(uScale));
    const veins = smoothstep(0.55, 0.82, flow.g).mul(mid.r.mul(0.75).add(0.25)), bands = smoothstep(0.37, 0.7, layers.r.add(big.r.sub(0.5).mul(0.22)));
    tone = mix(uDeep, uLight, flow.r.mul(0.43).add(0.28).add(bands.mul(0.27)).clamp(0, 1)).mul(veins.mul(0.32).oneMinus());
    tone = mix(tone, uLight.mul(1.06), layers.g.mul(0.15));
    cover = uSnow.mul(smoothstep(0.48, 0.83, wn.y.add(mid.r.sub(0.5).mul(0.35))));
  } else if (geology === 'rock') {
    // Low-chroma weathered rock with horizontal mineral bands and snow on actual ledges.
    const beds = tri(world.mul(vec3(0.055, 0.22, 0.055)).mul(uScale)), mineral = smoothstep(0.25, 0.8, big.r.mul(0.65).add(beds.r.mul(0.35)));
    tone = mix(uDeep, uLight, mineral).mul(mid.r.mul(0.24).add(0.88)).mul(smoothstep(0.65, 0.95, beds.g).mul(0.18).oneMinus());
    cover = uSnow.mul(smoothstep(0.48, 0.78, wn.y.add(mid.r.sub(0.5).mul(0.3))));
  } else {
    const strata = sin(world.y.mul(2.6).mul(uScale).add(big.r.mul(16)).add(mid.r.mul(3))).mul(0.5).add(0.5);
    tone = mix(uDeep, uLight, smoothstep(0.28, 0.78, big.r.mul(0.68).add(mid.r.mul(0.2)).add(strata.mul(0.14))));
    tone = mix(tone, uLight.mul(1.15), max(big.g.mul(0.7), mid.g.mul(0.22)).mul(0.6));
    cover = uSnow.mul(smoothstep(0.42, 0.78, wn.y.add(mid.r.sub(0.5).mul(0.7))));
  }
  if (bare) {
    // Gravel with ochre and rust-red plants, and snow left in the hollows.
    const open = smoothstep(0, 0.16, varying(attribute<'float'>('bare', 'float')).sub(0.24).sub(mid.r.mul(0.6)).sub(big.r.mul(0.35))).toVar(), grit = texture(noise, world.xz.mul(0.6)).toVar();
    const plants = mix(vec3(0.3, 0.17, 0.045), vec3(0.24, 0.075, 0.035), smoothstep(0.4, 0.65, big.g.add(grit.g.sub(0.5).mul(0.4)))).mul(grit.r.mul(0.9).add(0.5));
    const earth = mix(mix(vec3(0.075, 0.07, 0.066), vec3(0.2, 0.185, 0.17), grit.r), plants, smoothstep(0.45, 0.62, mid.g.mul(0.5).add(big.r.mul(0.6))).mul(smoothstep(0.5, 1.1, world.y))).toVar();
    snow = mix(snow, earth, open); tone = mix(tone, earth, open); cover = max(cover, open);
  }
  const iceTone = tone.toVar(), iceSnow = cover.toVar();

  // Tilted in view space against a slope given in the world.
  const relief = slope(world.mul(0.13).mul(uScale)).mul(mix(geology === 'glacier' ? 0.48 : geology === 'rock' ? 0.72 : 1, 0.6, iceSnow)).add(slope(world.mul(0.71).mul(uScale)).mul(mix(0.42, 0.34, iceSnow)));
  const v = cameraViewMatrix.mul(vec4(relief.mul(exp(length(positionView).mul(-0.016).mul(uScale).mul(uScale))), 0)).xyz.toVar(), n = normalView;
  // Here `normalView` is the plain normal; in the glow below it is the tilted one.
  const rim = abs(dot(normalView, positionViewDirection)).oneMinus();
  return {
    colorNode: mix(iceTone, snow, iceSnow),
    roughnessNode: mix(uRough.add(mid.r.mul(0.4)), 0.92, iceSnow),
    normalNode: normalize(n.sub(v.sub(n.mul(dot(v, n))))),
    emissiveNode: iceTone.mul(uGlow).mul(iceSnow.oneMinus()).mul(rim.mul(rim).add(0.6)),
    positionNode: floats ? lifted : null,
  };
}

const kinds = new WeakMap<Texture, Map<string, ReturnType<typeof surface>>>();

/** Ice where it is steep, snow where it is flat, from the position in the world; needs no texture coordinates. */
export function iceMaterial(noise: Texture, look: Look = {}): MeshStandardNodeMaterial {
  let all = kinds.get(noise); if (!all) kinds.set(noise, all = new Map());
  const kind = `${look.floats ?? false} ${look.bare ?? false} ${look.geology ?? 'ice'}`;
  let nodes = all.get(kind); if (!nodes) all.set(kind, nodes = surface(noise, look));
  const m = new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0 });
  m.shadowSide = DoubleSide;
  m.userData.ice = { snow: look.snow ?? 1, glow: look.glow ?? 0.05, rough: look.rough ?? 0.24, scale: look.scale ?? 1, deep: new Color(look.deep ?? 0x1c5f86), light: new Color(look.light ?? 0xa9d8e6) };
  return Object.assign(m, nodes);
}
