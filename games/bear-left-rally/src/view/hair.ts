/** The coat of the bear behind the wheel, for who looks through the glass from close by: a few layers over its skin, in which every hair is a dot that gets smaller to its tip. One draw, no simulation. */
import { BufferAttribute, BufferGeometry, Group, LOD, Mesh } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, clamp, fract, fwidth, mix, normalLocal, positionGeometry, sin, smoothstep, transformNormalToView, varying, vec3 } from 'three/tsl';

type Vec3 = Node<'vec3'>; type Float = Node<'float'>;
/** `HAIR` of the 3D Factory's rally_car.py: metres of hair where `_hair` is 1. */
export const LONGEST = 0.0635;
/** Layers over the skin, hairs along a metre, and the distance in metres beyond which no coat is drawn. */
const LAYERS = 8, MANY = 260, NEAR = 4.5;

/** The triangles that have hair, once for each layer. The first number of `uv` becomes the height in the coat, 0 to 1; the second still says how far a point goes with the steering wheel. */
export function layered(skin: BufferGeometry, layers = LAYERS): BufferGeometry {
  const hair = skin.getAttribute('_hair'), index = skin.index!, kept: number[] = [], long = (i: number) => Math.hypot(hair.getX(i), hair.getY(i), hair.getZ(i)) * LONGEST;
  for (let i = 0; i < index.count; i += 3) { const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]; if (Math.max(...t.map(long)) > 0.002) kept.push(...t); }
  const used = [...new Set(kept)], place = new Map(used.map((old, now) => [old, now])), out = new BufferGeometry(), many = used.length;
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 4], ['uv', 2], ['_hair', 3]] as const) {
    const from = skin.getAttribute(name), to = new Float32Array(many * layers * size); for (let l = 0; l < layers; l++) used.forEach((old, now) => { for (let k = 0; k < size; k++) to[(l * many + now) * size + k] = name === 'uv' && k === 0 ? (l + 1) / layers : from.getComponent(old, k); }); out.setAttribute(name, new BufferAttribute(to, size));
  }
  const order = new Uint32Array(kept.length * layers); for (let l = 0; l < layers; l++) kept.forEach((old, n) => { order[l * kept.length + n] = l * many + place.get(old)!; }); return out.setIndex(new BufferAttribute(order, 1));
}

export class Hair {
  private readonly shape: BufferGeometry; private readonly look = new MeshStandardNodeMaterial({ roughness: 0.92 });
  /** `bent` and `facing` turn places and directions with the steering wheel. */
  constructor(skin: BufferGeometry, bent: (p: Vec3) => Vec3, facing: (n: Vec3) => Vec3) {
    this.shape = layered(skin); const { look } = this, high = attribute('uv', 'vec2').x as unknown as Float, way = attribute('_hair', 'vec3') as unknown as Vec3, own = attribute('color', 'vec4') as unknown as Node<'vec4'>; look.name = 'Driver coat';
    // The place on the skin is the same in all layers, so the dots of one hair stand over each other.
    const root = varying(positionGeometry).mul(MANY) as unknown as Vec3, cell = root.floor().toVar(), chance = (a: number, b: number, c: number) => fract(sin(cell.dot(vec3(a, b, c))).mul(43758.5453)) as unknown as Float, off = root.sub(cell).sub(vec3(chance(12.99, 78.23, 37.72), chance(39.35, 11.14, 83.16), chance(73.16, 52.24, 9.15)).mul(0.5).add(0.25)), long = chance(26.65, 61.31, 47.93).mul(0.55).add(0.45);
    look.positionNode = bent(positionGeometry.add(way.mul(LONGEST * 0.85).mul(high)).sub(vec3(0, high.mul(high).mul(0.006), 0)) as unknown as Vec3); look.normalNode = transformNormalToView(facing(normalLocal as unknown as Vec3)).normalize();
    // How wide a point of the picture is in hairs. Where hairs are thinner than that, a point takes the share of it that they cover, so the coat ends softly.
    const point = fwidth(root).length().mul(0.6).max(1e-4).toVar(), thick = high.div(long).oneMinus().max(0).sqrt().mul(0.62).toVar(), each = clamp(thick.sub(off.length()).div(point).add(0.5), 0, 1);
    look.opacityNode = mix(each, high.mul(0.55).add(0.45).oneMinus().max(0).sqrt().mul(1.25).min(1), smoothstep(0.5, 1.4, point)); look.alphaToCoverage = true; look.alphaTest = 0.04; look.colorNode = own.xyz.mul(high.mul(0.3).add(0.84)).mul(chance(5.37, 91.7, 23.1).mul(0.12).add(0.94)); look.aoNode = own.w;
  }
  /** The coat, and nothing in its place further away. */
  near(): LOD { const o = new LOD(), m = new Mesh(this.shape, this.look); m.receiveShadow = true; o.addLevel(m, 0); o.addLevel(new Group(), NEAR); return o; }
}
