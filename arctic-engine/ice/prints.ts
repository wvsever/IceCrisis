/** What paws leave on ice: prints that stay with their floe and fill in slowly, and the shade under a paw or a body. For the eye only. */
import { BufferAttribute, CustomBlending, DataTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, SrcAlphaFactor, Vector3, ZeroFactor } from 'three';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, Fn, length, max, mix, positionGeometry, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V4 = Node<'vec4'>;
const { clamp } = MathUtils;
/** A paw pressed into snow, seen from above, toes up. R: how deep. G and B: its slopes across and along. */
function pawTexture(size = 128): DataTexture {
  const pads: readonly (readonly [number, number, number, number, number])[] = [[0, -0.14, 0.66, 0.5, 0.9], [-0.52, 0.24, 0.22, 0.27, 0.6], [-0.27, 0.42, 0.21, 0.31, 0.72], [0, 0.48, 0.2, 0.32, 0.76], [0.27, 0.42, 0.21, 0.31, 0.72], [0.52, 0.24, 0.22, 0.27, 0.6]];
  const height = (u: number, v: number) => {
    // The snow gives way softly and unevenly around the paw, and further under its pads.
    const a = Math.atan2(v, u), r = Math.hypot(u / 0.86, (v - 0.04) / 0.94) * (1 + 0.05 * Math.sin(a * 3 + 1) + 0.035 * Math.sin(a * 7)), sunk = clamp(1.05 - r, 0, 1); let d = 0.42 * sunk ** 0.8 * clamp((1.05 - r) / 0.3, 0, 1);
    for (const [x, y, a, b, deep] of pads) { const k = clamp(1.25 - Math.hypot((u - x) / a, (v - y) / b), 0, 1); d = Math.max(d, d * 0.5 + 0.8 * deep * Math.min(1, k * k * (3 - 2 * k) * 1.25)); }
    return -d;
  };
  const data = new Uint8Array(size * size * 4), byte = (v: number) => Math.round(clamp(v * 0.5 + 0.5, 0, 1) * 255), e = 1 / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const u = ((i + 0.5) / size) * 2.2 - 1.1, v = ((j + 0.5) / size) * 2.2 - 1.1; data.set([byte(-height(u, v)), byte((height(u + e, v) - height(u - e, v)) / e / 14), byte((height(u, v + e) - height(u, v - e)) / e / 14), 255], (j * size + i) * 4); }
  const t = new DataTexture(data, size, size, RGBAFormat); t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/** Flat quads that lie on the ice and never beyond its edge. */
class Decals {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>; readonly place: Float32Array; readonly look: Float32Array; readonly edge: Float32Array; private readonly all: InstancedBufferAttribute[];
  constructor(count: number, material: MeshBasicNodeMaterial) {
    const g = new InstancedBufferGeometry(), list = [4, 4, 4].map(() => new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage)) as InstancedBufferAttribute[]; this.all = list; [this.place, this.look, this.edge] = list.map((a) => a.array) as [Float32Array, Float32Array, Float32Array];
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]); ['place', 'look', 'edge'].forEach((n, k) => g.setAttribute(n, list[k]!)); g.instanceCount = 0;
    this.mesh = new Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 0.5;
  }
  sent(count: number) { this.mesh.geometry.instanceCount = count; this.mesh.visible = count > 0; for (const a of this.all) { a.clearUpdateRanges(); a.addUpdateRange(0, count * 4); a.needsUpdate = true; } }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
/** Place: x, y, z and turn. Look: half width, half length, strength, kind. Edge: way out over the nearest edge of the ice, and how far it is. */
function decalMaterial(sun: Vector3, dull: F): MeshBasicNodeMaterial {
  // Mixed in with the solid things: after the ice and before the bears.
  const m = new MeshBasicNodeMaterial({ name: 'footprints', depthWrite: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }), place = attribute('place', 'vec4') as unknown as V4, look = attribute('look', 'vec4') as unknown as V4, edge = attribute('edge', 'vec4') as unknown as V4, paw = pawTexture();
  const s = place.w.sin(), c = place.w.cos(), q = positionGeometry.xz.mul(look.xy), off = vec2(q.x.mul(c).add(q.y.mul(s)), q.y.mul(c).sub(q.x.mul(s)));
  // Pulled a little towards the eye in depth only, as the drifts of the snow are not flat.
  m.vertexNode = Fn(() => {
    const view = cameraViewMatrix.mul(vec4(place.x.add(off.x), place.y, place.z.add(off.y), 1)).toVar(), at = cameraProjectionMatrix.mul(view).toVar(), near = cameraProjectionMatrix.mul(vec4(view.xyz.mul(max(length(view.xyz), 0.3).reciprocal().mul(mix(0.1, 0.28, look.w)).oneMinus()), 1));
    return vec4(at.xy, near.z.div(near.w).mul(at.w), at.w);
  })();
  const p = varying(positionGeometry.xz) as unknown as V2, kind = varying(look.w), strength = varying(look.z), inside = varying(edge.z.sub(off.dot(edge.xy))), flat = new Vector3(sun.x, 0, sun.z).normalize(), side = varying(vec2(c.mul(flat.x).sub(s.mul(flat.z)), s.mul(flat.x).add(c.mul(flat.z)))) as unknown as V2;
  m.colorNode = Fn(() => {
    const t = texture(paw, p.mul(0.5).add(0.5)).mul(2).sub(1).toVar(), hole = t.x.max(0), slope = t.yz.dot(side).mul(dull.mul(0.75).oneMinus());
    // The wall towards the sun lies in shade, the one across from it is lit. Hollows get blue light from the sky.
    const lit = slope.max(0).mul(0.55), shade = hole.mul(0.66).add(slope.negate().max(0).mul(0.8)), all = lit.add(shade);
    const r = length(p), cloud = smoothstep(1, 0, r).pow(1.1);
    const dark = mix(vec3(0.17, 0.27, 0.41), vec3(0.1, 0.165, 0.27), kind), color = mix(mix(dark, vec3(1.05, 0.98, 0.9), lit.div(all.max(0.01))), dark, kind);
    return vec4(color, mix(all.clamp(0, 0.85), cloud, kind).mul(strength).mul(smoothstep(0, 0.12, inside)));
  })();
  return m;
}

/** A print, in the directions of its floe and from its middle. `d` metres to the nearest edge of the ice, which lies towards (nx, nz). `y` is the height of the snow there. */
export interface Print { floe: number; x: number; y: number; z: number; yaw: number; /** Half its width and half its length. */ wide: number; long: number; /** Seconds. */ born: number; /** 0 to 1. */ deep: number; nx: number; nz: number; d: number }
/** Where a floe is drawn now. */
export interface Spot { x: number; z: number; scale: number; lift: number }
/** Metres from the eye within which prints are drawn; seconds that one lasts on a calm day; how many there can be, and shades beside them. */
export const PRINTS_NEAR = 48; const LAST = 75, MOST = 900, SHADES = 60;
export class Prints {
  private readonly prints: Print[] = []; private readonly shades: number[][] = []; private readonly dull = uniform(0); private readonly marks: Decals;
  /** `sun`: towards the sun. */
  constructor(sun: Vector3) { this.marks = new Decals(MOST + SHADES, decalMaterial(sun, this.dull as unknown as F)); }
  get mesh() { return this.marks.mesh; }
  /** How many there are. */
  get count() { return this.prints.length; }
  add(print: Print) { this.prints.push(print); if (this.prints.length > MOST) this.prints.shift(); }
  /** Shade under something, for the next picture alone. The last three: way to the nearest edge of the ice, and how far that is. */
  shade(x: number, y: number, z: number, yaw: number, wide: number, long: number, strength: number, nx: number, nz: number, d: number) { if (this.shades.length < SHADES) this.shades.push([x, y, z, yaw, wide, long, strength, 1, nx, nz, d, 0]); }
  /** Call once for each picture. `spots` are the floes by number: prints on ice that has gone go too. `storm`, 0 to 1, fills them in sooner and takes the sun away. */
  update(spots: ReadonlyMap<number, Spot>, now: number, eye: Vector3, storm: number) {
    this.dull.value = storm; const { place, look, edge } = this.marks, last = LAST * (1 - 0.65 * storm); let n = 0;
    const kept = this.prints.filter((p) => spots.has(p.floe) && now - p.born < last && now >= p.born); if (kept.length < this.prints.length) this.prints.splice(0, Infinity, ...kept);
    for (const p of this.prints) {
      const f = spots.get(p.floe)!, x = f.x + p.x * f.scale, z = f.z + p.z * f.scale; if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > PRINTS_NEAR * PRINTS_NEAR) continue;
      // Wind fills them in slowly.
      const age = now - p.born; place.set([x, p.y + f.lift + 0.012, z, p.yaw], n * 4); look.set([p.wide * 1.1, p.long * 1.1, p.deep * clamp(age * 8, 0, 1) * (1 - (age / last) ** 2), 0], n * 4); edge.set([p.nx, p.nz, p.d * f.scale, 0], n * 4); n++;
    }
    for (const s of this.shades) { place.set(s.slice(0, 4), n * 4); look.set(s.slice(4, 8), n * 4); edge.set(s.slice(8), n * 4); n++; }
    this.shades.length = 0; this.marks.sent(n);
  }
  /** Another match has other ice. */
  clear() { this.prints.length = 0; this.shades.length = 0; }
  dispose() { this.marks.dispose(); }
}
