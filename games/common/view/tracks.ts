import { BufferAttribute, CustomBlending, DataTexture, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, SrcAlphaFactor, Vector3, ZeroFactor, type Object3D } from 'three';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, Fn, length, max, mix, positionGeometry, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { NOISE } from '../../ice-race/src/view/noise.ts';
import { centre, depth, floeOf, TOP, type Field, type Floe } from '../sim/floes.ts';
import type { Walker } from '../sim/walker.ts';
import { groundAt } from '../../../arctic-engine/creatures/ground.ts';
import type { BearView } from './bear.ts';
import { weather } from './coat.ts';
import { SWIMMERS, swimming } from './water.ts';
import type { IceView } from './ice.ts';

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
function decalMaterial(sun: Vector3): MeshBasicNodeMaterial {
  // Mixed in with the solid things: after the ice and before the bears.
  const m = new MeshBasicNodeMaterial({ depthWrite: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }), place = attribute('place', 'vec4') as unknown as V4, look = attribute('look', 'vec4') as unknown as V4, edge = attribute('edge', 'vec4') as unknown as V4, paw = pawTexture(), dull = uniform(0).onRenderUpdate(() => weather.storm) as unknown as F;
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

const PUFFS = 72;
/** Breath in cold air. Each puff is written once, when it leaves the nose, and is moved on the graphics card. */
function breathMaterial(clock: F): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide }), from = attribute('place', 'vec4') as unknown as V4, way = attribute('look', 'vec4') as unknown as V4, age = clock.sub(from.w).toVar();
  const part = varying(age.div(1.7)), gone = age.mul(1.6).negate().exp().oneMinus().div(1.6), size = way.w.mul(age.mul(0.55).add(0.16).sub(age.mul(age).mul(0.1)));
  m.vertexNode = Fn(() => { const v = cameraViewMatrix.mul(vec4(from.xyz.add(way.xyz.mul(gone)).add(vec3(age.mul(0.2), age.mul(0.13), age.mul(0.08))), 1)).toVar(); v.xy.addAssign(positionGeometry.xz.mul(size)); return cameraProjectionMatrix.mul(v); })();
  const p = varying(positionGeometry.xz) as unknown as V2, seed = varying(from.w.mul(7.3).fract());
  m.colorNode = Fn(() => { const cloud = texture(NOISE, p.mul(0.16).add(vec2(seed, part.mul(0.12)))).r; return vec4(vec3(0.8, 0.84, 0.88), smoothstep(1, 0, length(p)).mul(smoothstep(0.25, 0.75, cloud)).mul(smoothstep(0, 0.08, part)).mul(smoothstep(1, 0.2, part)).mul(0.32)); })();
  return m;
}

interface Print { floe: number; x: number; y: number; z: number; yaw: number; wide: number; long: number; born: number; deep: number; nx: number; nz: number; d: number }
interface Follower { paws: { bone: Object3D; rest: number; down: boolean; front: boolean }[]; ribs: Object3D; jaw: Object3D; breath: number; puffs: number; tired: number; height: number }
/** Closer than this it is seen whether a paw stands on the snow or in it. */
const CLOSE = 12;
const NEAR = 48, LAST = 75, MOST = 900, SHADES = 60, at = new Vector3();
/**
 * What bears do to the snow and the air around them: footprints that stay with their ice, shade under the paws and the body,
 * and breath. It also finds out how high the drawn snow lies, so nobody hovers over it. For the eye only.
 */
export class Tracks {
  readonly root = new Group(); private readonly prints: Print[] = []; private readonly followers = new WeakMap<BearView, Follower>(); private readonly marks: Decals; private readonly breath: Decals; private readonly clock = uniform(0);
  private readonly shades: number[][] = []; private eye = new Vector3(); private puff = 0; private now = 0;
  private readonly contact: boolean;
  /** `contact`: whether a last pass darkens what lies close together. */
  constructor(sun: Vector3, contact = false) {
    this.contact = contact;
    this.marks = new Decals(MOST + SHADES, decalMaterial(sun)); this.breath = new Decals(PUFFS, breathMaterial(this.clock as unknown as F)); this.breath.place.fill(-99); this.breath.mesh.renderOrder = 2.5; this.root.add(this.marks.mesh, this.breath.mesh);
  }
  /** How far the drawn snow lies above the height of the rules, which is flat. */
  private rise(ice: IceView, x: number, z: number): number | null {
    const y = groundAt(ice.root, x, z); return y !== null && Math.abs(y - TOP) < 0.25 ? y - TOP : null;
  }
  private know(v: BearView): Follower {
    let f = this.followers.get(v); if (f) return f; const bone = (n: string) => v.root.getObjectByName(n)!, paws = ['fingersL', 'fingersR', 'toesL', 'toesR'].map((n, k) => ({ bone: bone(n), rest: 0, down: true, front: k < 2 }));
    v.root.updateMatrixWorld(true); const base = v.root.matrixWorld.elements[13]!; for (const p of paws) p.rest = p.bone.getWorldPosition(at).y - base;
    f = { paws, ribs: bone('belly'), jaw: bone('jaw'), breath: Math.abs(base * 7.7 + v.root.position.x) % 3, puffs: 0, tired: 0, height: 0 }; this.followers.set(v, f); return f;
  }
  /** Call for every bear that is shown, after its `update`. */
  /** Swimmers since the last picture, for their waves in the water. */ private swims = 0;
  follow(v: BearView, w: Walker, size: number, ice: IceView, field: Field, tick: number, seconds: number) {
    const f = this.know(v), { position: p } = v.root, floe = w.on ? floeOf(field, w.on) : null, speed = Math.hypot(w.vx, w.vz), far = Math.hypot(p.x - this.eye.x, p.z - this.eye.z); v.higher = null; if (far > NEAR) return;
    if ((w.mode === 'swim' || w.mode === 'out') && this.swims < SWIMMERS.length) SWIMMERS[this.swims++]!.set(p.x, p.z, v.root.rotation.y, 0.3 + Math.min(0.7, speed / 2.7) * 0.7);
    const stands = w.mode === 'ground' && floe; f.height = stands ? this.rise(ice, p.x, p.z) ?? f.height : 0; v.ground = MathUtils.damp(v.ground, f.height, 12, seconds); if (stands && far < CLOSE) v.higher = (x, z) => (this.rise(ice, x, z) ?? v.ground) - v.ground;
    if (floe && (stands || w.mode === 'air' || w.mode === 'climb')) this.touch(v, f, w, size, ice, field, floe, tick);
    else if (w.mode === 'air') { const under = this.rise(ice, p.x, p.z); if (under !== null) this.shade(p.x, TOP + under + 0.02, p.z, v.root.rotation.y, 0.5 * size, 0.75 * size, 0.3 * clamp(1.2 - (p.y - TOP) / 1.4, 0.2, 1), 0, 1, 9); for (const paw of f.paws) paw.down = false; }
    // Breath: slow at rest, fast after a run.
    f.tired = clamp(f.tired + seconds * (speed > 3 ? 0.12 : -0.06), 0, 1); f.breath += seconds / MathUtils.lerp(3.4, 1.5, f.tired);
    if (f.breath > 1) { f.breath -= Math.floor(f.breath); f.puffs = 5; }
    if (f.puffs > 0 && f.breath > (5 - f.puffs) * 0.055) {
      f.puffs--; f.jaw.getWorldPosition(at); const yaw = v.root.rotation.y, a = this.puff++ % PUFFS, x = Math.sin(yaw), z = Math.cos(yaw), s = size / 1.6;
      this.breath.place.set([at.x + x * 0.27 * s, at.y - 0.02 * s, at.z + z * 0.27 * s, this.now], a * 4); this.breath.look.set([x * 0.75 + w.vx * 0.55, -0.1, z * 0.75 + w.vz * 0.55, 0.75 * s], a * 4);
    }
  }
  private touch(v: BearView, f: Follower, w: Walker, size: number, ice: IceView, field: Field, floe: Floe, tick: number) {
    const c = centre(field, floe, tick), base = v.root.position.y, yaw = v.root.rotation.y, near = (x: number, z: number) => depth(floe, x - c.x, z - c.z);
    // The last pass darkens what lies close under something by itself. Its reach ends at the edge of the screen and with the smallest gaps, so some of this stays.
    const own = this.contact ? 0.1 : 1; v.root.updateMatrixWorld(true);
    if (w.mode === 'ground') { f.ribs.getWorldPosition(at); const e = near(at.x, at.z); this.shade(at.x, base + 0.02, at.z, yaw, 0.3 * size, 0.55 * size, 0.72 * own, e.nx, e.nz, e.d); }
    for (const paw of f.paws) {
      paw.bone.getWorldPosition(at); const up = (at.y - base - paw.rest - v.mover.raised(paw.bone)) / size, x = at.x + Math.sin(yaw) * 0.02 * size, z = at.z + Math.cos(yaw) * 0.02 * size, e = near(x, z); if (e.d < 0.02) continue;
      if (up < 0.13) this.shade(x, base + 0.02, z, yaw, 0.14 * size, 0.16 * size, 0.9 * own * (1 - up / 0.13) ** 2, e.nx, e.nz, e.d);
      if (up > 0.045) paw.down = false;
      else if (!paw.down && up < 0.02 && w.mode === 'ground') {
        paw.down = true; if (e.d < 0.1) continue; const k = floe.scale, y = (this.rise(ice, x, z) ?? v.ground) + TOP;
        this.prints.push({ floe: floe.id, x: (x - c.x) / k, y, z: (z - c.z) / k, yaw: yaw + (Math.sin(this.prints.length * 12.9 + x) * 0.1), wide: (paw.front ? 0.105 : 0.098) * size, long: (paw.front ? 0.112 : 0.128) * size, born: this.now, deep: 0.9 + 0.1 * Math.sin(x * 9), nx: e.nx, nz: e.nz, d: e.d / k }); if (this.prints.length > MOST) this.prints.shift();
      }
    }
  }
  private shade(x: number, y: number, z: number, yaw: number, wide: number, long: number, strength: number, nx: number, nz: number, d: number) { if (this.shades.length < SHADES) this.shades.push([x, y, z, yaw, wide, long, strength, 1, nx, nz, d, 0]); }
  /** Call once for each picture, after the ice and all bears. */
  update(field: Field, ice: IceView, tick: number, now: number, eye: Vector3) {
    swimming.value = this.swims; for (let k = this.swims; k < SWIMMERS.length; k++) SWIMMERS[k]!.w = 0; this.swims = 0;
    this.now = now; this.clock.value = now; this.eye.copy(eye); const { place, look, edge } = this.marks, last = LAST * (1 - 0.65 * weather.storm); let n = 0;
    const floes = new Map(field.floes.map((f) => [f.id, { f, c: centre(field, f, tick), lift: ice.bob(field, f, tick, now) - (f.crack ? Math.max(0.12, Math.min(1, (tick - f.crack) / (f.due - f.crack))) * 0.07 : 0) }]));
    const kept = this.prints.filter((p) => floes.has(p.floe) && now - p.born < last && now >= p.born); if (kept.length < this.prints.length) this.prints.splice(0, Infinity, ...kept);
    for (const p of this.prints) {
      const { f, c, lift } = floes.get(p.floe)!, x = c.x + p.x * f.scale, z = c.z + p.z * f.scale; if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > NEAR * NEAR) continue;
      // Wind fills them in slowly.
      const age = now - p.born; place.set([x, p.y + lift + 0.012, z, p.yaw], n * 4); look.set([p.wide * 1.1, p.long * 1.1, p.deep * clamp(age * 8, 0, 1) * (1 - (age / last) ** 2), 0], n * 4); edge.set([p.nx, p.nz, p.d * f.scale, 0], n * 4); n++;
    }
    for (const s of this.shades) { place.set(s.slice(0, 4), n * 4); look.set(s.slice(4, 8), n * 4); edge.set(s.slice(8), n * 4); n++; }
    this.shades.length = 0; this.marks.sent(n); this.breath.sent(PUFFS);
  }
  /** Another match has other ice. */
  clear() { this.prints.length = 0; this.shades.length = 0; this.breath.place.fill(-99); }
  dispose() { this.marks.dispose(); this.breath.dispose(); this.root.removeFromParent(); }
}
