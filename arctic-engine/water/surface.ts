/**
 * What the surface of open water does to light: wind waves of several sizes, seen from low down, over a mirror that gets rough where the waves are too small to see.
 * A material of a game puts these together with its own colours, foam and things that stand in the water. Lengths are metres, slopes metres up for each metre.
 */
import type { Texture } from 'three';
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { cameraViewMatrix, exp, float, length, max, min, normalViewGeometry, pow, smoothstep, specularColor, specularColorBlended, specularF90, sqrt, texture, vec2, vec3, vec4 } from 'three/tsl';
import { readWhere } from '../tsl/read-where.ts';
import { STEEPEST } from './water-waves.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;

/** Share of the light that still water mirrors when you look straight down on it. */
export const STRAIGHT = 0.02;
/** Water mirrors half as much as three.js takes for granted when you look straight down on it. */
export function mirrorsLikeWater(m: MeshStandardNodeMaterial) {
  Object.assign(m, { setupSpecular() { specularColor.assign(vec3(STRAIGHT)); specularColorBlended.assign(vec3(STRAIGHT)); specularF90.assign(1); } });
}

/**
 * The picture of waves at one size. `size`: metres that it covers, with waves of a third down to a seventieth of it. `turn`: away from the wind, in radians.
 * `speed`: metres per second; long waves run faster than short ones. `steep`: how much the water slopes in them.
 */
export interface Layer { size: number; turn: number; speed: number; steep: number }
export interface Wind {
  /** From `waveTexture`. */ picture: Texture;
  /** Where the wind blows to, in the plane of the water, in radians from x to z. */ way: number;
  time: Float; layers: readonly Layer[];
  /** How high the waves of a layer are here, as a share of what they are by themselves. */ much(n: number): Float;
  /** Hears of the slope of this layer and all before it. */ after?(n: number, slope: Vec2): void;
}
/** Wind waves at a place: how the water slopes along x and z, and the mean square of the slopes that are too small for this pixel. Both can be changed further. */
export function windWaves(p: Vec2, { picture, way, time, layers, much, after }: Wind) {
  const slope = vec2(0).toVar(), lost = float(0).toVar();
  layers.forEach(({ size, turn, speed, steep }, n) => {
    const c = Math.cos(way + turn), s = Math.sin(way + turn), at = vec2(p.x.mul(c).add(p.y.mul(s)), p.y.mul(c).sub(p.x.mul(s))).div(size).sub(vec2(time.mul(speed / size), n * 0.37));
    const read = texture(picture, at).toVar(), lean = read.rg.mul(2).sub(256 / 255).mul(STEEPEST).toVar(), high = much(n).mul(steep).toVar();
    slope.addAssign(vec2(lean.x.mul(c).sub(lean.y.mul(s)), lean.x.mul(s).add(lean.y.mul(c))).mul(high));
    // What the picture averaged away within this pixel makes the water rougher.
    lost.addAssign(max(float(read.a).mul(STEEPEST * STEEPEST).sub(lean.dot(lean)).sub(0.04), 0).mul(high).mul(high));
    after?.(n, slope);
  });
  return { slope, lost };
}

/**
 * Seen from low, a wave shows the side that is turned to you and hides the other one. So no slope falls away more steeply than you look down on it, and waves too small to see lean towards you.
 * `eye`: from the water to the camera.
 */
export function seenSlope(slope: Vec2, lost: Float, eye: Vec3): Vec2 {
  const flat = max(length(eye.xz), 0.01).toVar(), facing = eye.xz.div(flat).toVar(), s = slope.toVar();
  s.subAssign(facing.mul(max(s.dot(facing).sub(eye.y.div(flat).mul(0.7)), 0).mul(0.96)));
  s.subAssign(facing.mul(min(lost.mul(flat).div(max(eye.y, 0.3)), sqrt(lost).mul(0.9))));
  return s;
}

/** The roughness of a material whose own is `still`, with waves that are too small to see: the light of the sun and the picture of the sky spread as wide as these. */
export const roughWater = (lost: Float, still: number, more: Float): Float => pow(lost.add(still ** 4).add(more), 0.25);

/** Share of what stands around that the water mirrors. A rough sea mirrors less at a low angle than a smooth one. `cosine`: between the water and the look; `spread`: how far the slopes that are too small to see lie apart. */
export const mirrorShare = (cosine: Float, spread: Float): Float => float(STRAIGHT).add(pow(cosine.oneMinus(), exp(spread.mul(-2.69)).mul(5)).mul(1 - STRAIGHT).div(pow(spread, 1.5).mul(22.7).add(1)));

/** The normal of the surface in view space, tilted against a slope that is given in the world. */
export function tilted(slope: Vec2): Vec3 {
  const n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(slope.x, 0, slope.y, 0)).xyz.toVar();
  return n.sub(v.sub(n.mul(v.dot(n)))).normalize();
}

/**
 * Two nets of bubbles that drift through each other. `covered` gives the froth that lies over about this share of the water, 0 to 1.
 * `turned`: how often the second net lies in a metre; it is a quarter turned, so that the two never show the same pattern.
 * `shows`: where there can be froth at all; elsewhere the nets are not read, and are empty.
 */
export function lace(picture: Texture, p: Vec2, time: Float, turned: number, shows?: Node<'bool'>) {
  const froth = (at: Vec2): Float => float((shows ? readWhere(shows, picture, at) : texture(picture, at)).b);
  const old = froth(p.mul(0.171).add(time.mul(vec2(0.011, 0.007)))).toVar(), young = froth(vec2(p.y.mul(turned), p.x.mul(-turned)).add(time.mul(vec2(-0.016, 0.013)))).toVar(), both = old.mul(0.55).add(young.mul(0.45)).toVar();
  const covered = (share: Float): Float => smoothstep(share.mul(0.82).add(0.09).oneMinus(), share.mul(0.82).oneMinus().add(0.24), both);
  return { froth, old, young, both, covered };
}
