import { BufferAttribute, Group, IcosahedronGeometry, InstancedBufferGeometry, Mesh, type Vector3 } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cos, cross, dot, exp, float, max, mix, normalGeometry, normalize, positionGeometry, pow, select, sin, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { crystals, plumes, veils } from './ground-drift.ts';
import type { Reveals } from './flecks.ts';
import { front, puffMesh, shadeMesh } from './puffs.ts';
import { depthOf, dusted, RIGHT, sunny, UP, type Float, type Snowfield, type Vec2, type Vec3, type Vec4 } from './snowfield.ts';
import { Swarm } from './swarm.ts';
import { shared } from '../tsl/uniforms.ts';

export type Kind = /** Fine snow that hangs in the air and drifts away. */ 'powder' | /** Lumps that fly in an arc and lie still. */ 'clods' | /** Sparks of ice from a ski or a stud. */ 'chips';
export interface Burst { kind: Kind; /** How many. A part of one is kept until the next time. */ count: number; x: number; y: number; z: number; /** Metres a second. */ vx: number; vy: number; vz: number; /** How far they start from this place, and how much their speeds differ. */ wide: number; wild: number; /** Width of one in metres. */ size: number; /** Seconds. */ life: number }

/** Of powder, this share are puffs, and each one brings this many single grains. */
const PUFFS = 0.36, GRAINS = 4;
/** Seconds that a clod lies on the snow before it has sunk in. */
const LIES = 5;
/** A step longer than this is cut short: after a pause nothing flies off. */
const LONGEST = 0.05;

/** All snow that flies, moved on the graphics card. Fine snow is drawn twice: as puffs, for the cloud, and as grains, which give it its sparkle. */
export class Powder {
  readonly root = new Group(); /** What is soft and thin in it. With `reveals` the game lays this over the finished scene, see `How.over`: four samples for each point make it many times as dear and no better. */ readonly air = new Group();
  private readonly time = shared(0); private readonly tall = shared(800);
  private readonly puffs: Swarm; private readonly grains: Swarm; private readonly clods: Swarm; private readonly meshes: Mesh[]; private shade!: Mesh;
  /** What each source still has to give, and where it was in which frame. */
  private readonly sources = new Map<number, { puffs: number; grains: number; clods: number; frame: number; x: number; y: number; z: number }>();
  private frame = 0; private seconds = 0; private now = 0;

  /** `reveals`: see `Picture.reveals`. Without it all is drawn in the scene. */
  constructor(renderer: WebGPURenderer, field: Snowfield, reveals: Reveals = null) {
    const whole = !(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend;
    this.puffs = new Swarm({ count: 24576, fewer: 12288, drag: [2.6, 1.9], fall: [0.5, 1.5], eddy: 0.75, ground: 'drift' }, field, whole);
    this.grains = new Swarm({ count: 131072, fewer: 49152, drag: [3.4, 1.2], fall: [1.8, 7], eddy: 0.55, ground: 'stick' }, field, whole);
    this.clods = new Swarm({ count: 8192, fewer: 4096, drag: [0.3, 0.5], fall: [11, 11], eddy: 0, ground: 'bounce' }, field, whole);
    this.meshes = [this.cloud(field, reveals), this.sparkle(field, reveals), this.lumps(field)];
    this.air.add(this.meshes[0]!, this.meshes[1]!, this.shade); if (!field.dust) this.air.add(veils(field, this.time, reveals), plumes(field, this.time, reveals));
    this.root.add(this.air, this.meshes[2]!); if (!field.dust) this.root.add(crystals(field, this.time, this.tall));
  }
  private cloud(field: Snowfield, reveals: Reveals) {
    const { a, b, c, count } = this.puffs, part = a.w.div(max(b.w, 0.01)).clamp(0, 1).toVar(), alive = b.w.greaterThan(0).and(a.w.lessThan(b.w));
    // It swells fast at first and thins out as it does.
    const swell = float(1).sub(exp(a.w.mul(-2.4))).mul(3).add(a.w.mul(0.7)).add(1.05).toVar(), fade = pow(part.oneMinus(), 1.4).mul(smoothstep(0, 0.05, a.w)).mul(0.6).div(swell.mul(0.3).add(0.6));
    const at = a.xyz as unknown as Vec3, size = c.x.mul(swell) as unknown as Float, alpha = select(alive, fade, 0) as unknown as Float;
    // One puff in six is enough for the shade. Each is as dark as two that lie on each other.
    const thin = alpha.mul(0.36), twice = thin.mul(float(2).sub(thin)); this.shade = shadeMesh(count, 2, field, { at, size: size.mul(1.3) as unknown as Float, alpha: select(c.z.lessThan(0.17), twice, 0) as unknown as Float, reveals });
    return puffMesh(count, 5, field, { at, size, alpha, turn: c.z.mul(6.283).add(c.w) as unknown as Float, kind: c.z.mul(7.3).fract() as unknown as Float, facing: c.y as unknown as Float, reveals });
  }
  /** Grains and chips: points of light, never smaller than a pixel but fainter instead. */
  private sparkle(field: Snowfield, reveals: Reveals) {
    const { land } = field, SUNWAY = vec3(field.sun.x, field.sun.y, field.sun.z), { a, b, c, count } = this.grains, at = a.xyz as unknown as Vec3, alive = b.w.greaterThan(0).and(a.w.lessThan(b.w)), chip = c.w.lessThan(0), away = max(depthOf(at), 0.05).toVar();
    const pixel = away.mul(2).div(this.tall.mul((cameraProjectionMatrix as unknown as { element(n: number): Vec4 }).element(1).y)).toVar(), own = select(chip, c.x.mul(0.5), c.z.mul(c.z).mul(0.011).add(0.005)).toVar(), size = max(own.mul(1.6), pixel.mul(1.7)).min(max(pixel.mul(9), own)).toVar();
    const part = a.w.div(max(b.w, 0.01)).clamp(0, 1), share = own.mul(1.6).div(size).clamp(0, 1), fade = smoothstep(1, 0.6, part).mul(pow(share, 0.8)).mul(smoothstep(0.7, 2.6, away)), solid = select(alive, fade, 0).toVar(), shown = select(solid.greaterThan(0.01), size, 0);
    // Flat crystals flash as they tumble; those between us and the sun do so most.
    const ahead = max(dot(normalize(at.sub(cameraPosition)), SUNWAY), 0).toVar(), here = sunny(land(at.xz as unknown as Vec2), at.y).toVar(), flash = field.dust ? float(0).toVar() : pow(sin(a.w.mul(c.z.mul(30).add(9)).add(c.z.mul(500))).mul(0.5).add(0.5), 6).mul(here).mul(select(chip, 1.6, ahead.mul(0.7).add(0.35))).toVar();
    const { bright, dark } = dusted(field, at, here), tone = mix(dark, bright, c.y.mul(0.3).add(0.75)), m = new NodeMaterial(); m.name = 'Snow grains'; m.transparent = true; m.depthWrite = false; m.fog = false;
    m.positionNode = at.add(RIGHT.mul(positionGeometry.x.mul(shown))).add(UP.mul(positionGeometry.y.mul(shown)));
    const look = varying(vec4(mix(tone, vec3(1, 0.97, 0.92), flash.min(1)), solid.mul(select(chip, 0.55, 0.62)).add(solid.mul(flash))).clamp(0, 1)) as unknown as Vec4, r = varying(vec2(positionGeometry.xy.mul(2))) as unknown as Vec2, mask = front(look.w.mul(exp(dot(r, r).mul(-2.6))) as unknown as Float, varying(away) as unknown as Float, reveals).toVar();
    m.maskNode = mask.greaterThan(0.01); m.colorNode = vec4(look.xyz, mask);
    // One triangle around the round grain: there are tens of thousands, and their corners cost more than their points.
    const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0.8, 0, -0.693, -0.4, 0, 0.693, -0.4, 0]), 3)); g.setIndex([0, 1, 2]); g.instanceCount = count; const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; return mesh;
  }
  /** Broken snow: small rough lumps with the light of the sun and the sky on them. */
  private lumps(field: Snowfield) {
    const { land, hazed, shown } = field, SUNWAY = vec3(field.sun.x, field.sun.y, field.sun.z), { a, b, c, count } = this.clods, rough = new IcosahedronGeometry(0.5, 1); rough.deleteAttribute('uv'); rough.deleteAttribute('normal');
    const shape = mergeVertices(rough), p = shape.attributes.position!; for (let n = 0; n < p.count; n++) { const x = p.getX(n), y = p.getY(n), z = p.getZ(n), k = 0.86 + 0.26 * Math.sin(x * 4.1 + y * 5.3 + 1) * Math.cos(z * 4.7 + x * 3) + 0.07 * Math.sin(n * 7.7); p.setXYZ(n, x * k * 1.25, y * k * 0.9, z * k * 1.05); }
    shape.computeVertexNormals(); const g = new InstancedBufferGeometry(); g.setAttribute('position', p); g.setAttribute('normal', shape.attributes.normal!); g.setIndex(shape.index); g.instanceCount = count;
    // Turned about an axis of its own (Rodrigues), as far as it has rolled.
    const axis = normalize(vec3(c.z.sub(0.5), c.z.mul(7).fract().sub(0.5), c.z.mul(13).fract().sub(0.45)) as unknown as Vec3).toVar(), turn = c.w.add(c.z.mul(6)), cs = cos(turn).toVar(), sn = sin(turn).toVar(), spun = (v: Vec3) => v.mul(cs).add(cross(axis, v).mul(sn)).add(axis.mul(dot(axis, v)).mul(cs.oneMinus()));
    const alive = b.w.greaterThan(0).and(a.w.lessThan(b.w)), at = a.xyz as unknown as Vec3, sinks = smoothstep(b.w, b.w.sub(1.5), a.w), size = select(alive, c.x.mul(sinks), 0).mul(smoothstep(0.5, 1.4, depthOf(at))).toVar(), m = new NodeMaterial(); m.name = 'Clods'; m.fog = false;
    m.positionNode = at.add(spun(positionGeometry as unknown as Vec3).mul(size)).sub(vec3(0, c.x.sub(size).mul(0.4), 0));
    const n = spun(normalGeometry as unknown as Vec3).toVar(), ground = land(at.xz as unknown as Vec2), sun = sunny(ground, at.y), facing = dot(n, SUNWAY), direct = max(facing, 0).mul(0.85).add(facing.mul(0.5).add(0.5).mul(0.22)).mul(sun), light = vec3(0.3, 0.4, 0.55).mul(n.y.mul(0.3).add(0.75)).add(vec3(1.3, 1.06, 0.82).mul(direct));
    m.colorNode = varying(hazed(shown((field.dust ? light.mul(vec3(...field.dust).mul(c.z.mul(0.9).add(0.35))) : light) as unknown as Vec3))) as unknown as Vec3;
    const mesh = new Mesh(g, m); mesh.frustumCulled = false; return mesh;
  }

  /** `id` tells sources apart, so parts of a count add up. */
  emit(id: number, burst: Burst) {
    let s = this.sources.get(id); if (!s) this.sources.set(id, s = { puffs: 0, grains: 0, clods: 0, frame: -9, x: 0, y: 0, z: 0 });
    // A source that also gave something in the last frame has come from there: the snow lies on that way and not in heaps.
    const { x, y, z } = burst, went = this.frame - s.frame === 1 && Math.hypot(x - s.x, y - s.y, z - s.z) < 9, came = went ? { x: x - s.x, y: y - s.y, z: z - s.z } : { x: 0, y: 0, z: 0 };
    Object.assign(s, { x, y, z, frame: this.frame });
    const give = (what: 'puffs' | 'grains' | 'clods', count: number) => { const all = s[what] + Math.max(0, count), whole = Math.floor(all); s[what] = all - whole; return whole; };
    if (burst.kind === 'powder') { this.puffs.add(give('puffs', burst.count * PUFFS), burst, came); this.grains.add(give('grains', burst.count * GRAINS), { ...burst, vy: burst.vy * 1.15, wild: burst.wild * 1.35 }, came); }
    else if (burst.kind === 'chips') this.grains.add(give('grains', burst.count), burst, came, true);
    else this.clods.add(give('clods', burst.count), { ...burst, life: burst.life + LIES }, came);
  }
  /** `seconds` of 0 is a still picture. */
  update(time: number, seconds: number, eye: Vector3, tall: number) { void eye; this.time.value = this.now = time; this.tall.value = tall; this.seconds = Math.min(seconds, LONGEST); if (seconds) this.frame++; }
  /** Before the picture: moves everything on. */
  render(renderer: WebGPURenderer) {
    [this.puffs, this.grains, this.clods].forEach((s, n) => { s.move(renderer, this.now, this.seconds); const g = this.meshes[n]!.geometry as InstancedBufferGeometry; g.instanceCount = s.shown; }); (this.shade.geometry as InstancedBufferGeometry).instanceCount = this.puffs.shown;
    this.seconds = 0;
  }
}
