import { AdditiveBlending, Box3, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, Quaternion, RingGeometry, Sphere, Vector3, type Material } from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import type { V3 } from '../sim/solid';
import { Bursts } from '../../../../arctic-engine/effects/bursts.ts';
import { airAt, Pool, smokeAtlas, type Puff } from './light-smoke';
import { float, uniform, varying, vec2 } from './tsl';
import { chunk } from './terrain';

export function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

const some = (r: number) => (Math.random() - 0.5) * 2 * r;
/** How much of the light each gives back; the light itself comes from the scene. */
const SNOW = new Color(0.86, 0.9, 0.95), STEAM = new Color(0.92, 0.94, 0.96), SMOKE = new Color(0.5, 0.52, 0.55), WATER = new Color(0.5, 0.62, 0.68);

/** Everything short-lived: snow, steam, splashes, shards and the ring of a roar. */
export class Effects {
  readonly group = new Group();
  /** Grains, flakes and drops; sparks; clouds of snow; vapour. */
  private readonly soft: Pool; private readonly bright: Pool; private readonly powder: Pool; private readonly vapour: Pool;
  private readonly ring: Mesh; private ringTime = 9;
  private readonly shards: InstancedMesh; private readonly pieces: { p: Vector3; v: Vector3; q: Quaternion; w: Vector3; s: number; left: number }[] = [];
  /** The splashes of the engine, in the light of the place where the last one was. */ private readonly splashAt = uniform(new Vector3()); private readonly water: Bursts;
  private nextShard = 0;
  private flakes = 0; private dt = 1 / 60; private clock = 0;
  constructor(ice: Material, renderer: WebGPURenderer) {
    const smoke = smokeAtlas(renderer);
    this.soft = new Pool(3600, null, false, 0.05); this.bright = new Pool(600, null, true, 0.1); this.powder = new Pool(2000, smoke, false, 0.3); this.vapour = new Pool(3600, smoke, false, 0.7);
    this.ring = new Mesh(new RingGeometry(0.93, 1, 96), new MeshBasicNodeMaterial({ name: 'ring of a roar', color: 0xcdeeff, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }));
    this.ring.rotation.x = -Math.PI / 2;
    this.shards = new InstancedMesh(chunk(5, 0), ice, 90);
    this.shards.frustumCulled = false; this.shards.castShadow = true;
    const box = new Box3(), ball = new Sphere(); this.shards.userData.whereabouts = () => { box.makeEmpty(); for (const p of this.pieces) if (p.s > 0) box.expandByPoint(p.p); if (box.isEmpty()) return null; box.getBoundingSphere(ball).radius += 1; return ball; };
    for (let n = 0; n < 90; n++) { this.pieces.push({ p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), s: 0, left: 0 }); this.shards.setMatrixAt(n, new Matrix4().makeScale(0, 0, 0)); }
    // A first one deep down, where nobody sees it: so its program is made together with all others, before the level is shown.
    this.water = new Bursts({ white: varying(airAt(this.splashAt).mul(0.8)), wind: { way: vec2(1, 0), speed: float(0.4) } } as unknown as ConstructorParameters<typeof Bursts>[0]); this.water.add(0, -90, 0, 1);
    this.soft.mesh.material.name = 'grains'; this.bright.mesh.material.name = 'sparks'; this.powder.mesh.material.name = 'powder'; this.vapour.mesh.material.name = 'vapour'; this.water.soft.material.name = 'splash';
    this.group.add(this.water.soft, this.vapour.mesh, this.powder.mesh, this.soft.mesh, this.bright.mesh, this.ring, this.shards);
  }
  /** A number of things that comes to `rate` each second, whatever the speed of the pictures. */
  private times(rate: number) { const n = rate * this.dt; return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); }
  /** Snow thrown up: a little cloud of powder and some heavier grains. */
  puff(at: V3, count: number, power = 1) {
    for (let n = 0; n < count * 0.45; n++) this.powder.emit({ at: [at[0] + some(0.25), at[1] + 0.05, at[2] + some(0.25)], v: [some(1.2) * power, (0.2 + Math.random() * 0.7) * power, some(1.2) * power], size: 0.22 + Math.random() * 0.25, seconds: 0.7 + Math.random() * 0.8, color: SNOW, weight: 0.5, grow: 0.65, drag: 2.6, dense: 0.42 });
    for (let n = 0; n < count * 1.6; n++) this.grain([at[0] + some(0.25), at[1] + 0.05, at[2] + some(0.25)], [some(1.5) * power, (0.6 + Math.random() * 1.7) * power, some(1.5) * power]);
  }
  private grain(at: V3, v: V3, color = SNOW, size = 0.014 + Math.random() ** 3 * 0.05) { this.soft.emit({ at, v, size, seconds: 0.45 + Math.random() * 0.45, color, weight: 8.5, drag: 0.7, long: 0.012, dense: 0.95 }); }
  /** What a paw throws behind it when she runs through snow. */
  kick(at: V3, turn: number, speed: number) {
    const x = -Math.sin(turn), z = -Math.cos(turn), p = Math.min(1.6, speed * 0.22);
    for (let n = 0; n < 3; n++) this.powder.emit({ at: [at[0] + some(0.1), at[1] + 0.06, at[2] + some(0.1)], v: [x * p * 1.3 + some(0.35), 0.5 * p + Math.random() * 0.5, z * p * 1.3 + some(0.35)], size: 0.22 + Math.random() * 0.2, seconds: 0.7 + Math.random() * 0.7, color: SNOW, weight: 0.6, grow: 0.8, drag: 2, dense: 0.62 });
    for (let n = 0; n < 22 * p; n++) this.grain([at[0] + some(0.09), at[1] + 0.03, at[2] + some(0.09)], [x * p * (0.6 + Math.random() * 2.2) + some(0.6), 0.5 + Math.random() * 1.9 * p, z * p * (0.6 + Math.random() * 2.2) + some(0.6)]);
  }
  /** `at` lies on the water. `size` is about that of what falls in, in metres. */
  splash(at: V3, size: number) { this.splashAt.value.set(at[0], at[1] + 0.5, at[2]); this.water.add(...at, size); }
  bubbles(at: V3) { if (Math.random() < 0.3) this.soft.emit({ at: [at[0] + some(0.2), at[1], at[2] + some(0.2)], v: [some(0.15), 1.2, some(0.15)], size: 0.04 + Math.random() * 0.05, seconds: 1.4, color: SNOW, dense: 0.5 }); }
  /** One picture's worth of steam that shoots out along a grate `width` metres long. Deadly, so it is dense and white where it burns. */
  steam(at: V3, width: number) {
    // It comes up in plumes that wander along the grate. What rises together keeps together: speed, sway and thickness follow the place, not the single puff.
    const w = Math.max(width, 0.5), t = this.clock, base = at[0] + at[2] * 7.3, hill = (u: number) => 0.5 + 0.3 * Math.sin(u * 2.1 + Math.sin(t * 0.9 + u * 0.7) * 1.1) + 0.2 * Math.sin(u * 4.7 - t * 1.7 + 2);
    const puff = (pool: Pool, share: number, p: (much: number) => Omit<Puff, 'at' | 'color'>) => { for (let n = this.times(share * w); n > 0; n--) {
      const x = some(width / 2), u = x + base, much = hill(u); if (Math.random() > 0.72 + much * 0.4) continue;
      const q = p(much); q.v[0] += (hill(u + 0.2) - hill(u - 0.2)) * 1.1 + Math.sin(u * 0.8 + t * 1.6) * 0.35; const since = Math.random() * this.dt; // Some of it came out earlier in this picture; without that slow pictures show it in rows.
      pool.emit({ at: [at[0] + x + q.v[0] * since, at[1] + 0.02 + q.v[1] * since, at[2] + some(0.35)], color: STEAM, ...q });
    } };
    // The body: wide, thin veils, many behind each other. They lose density as they swell.
    puff(this.vapour, 15, (m) => ({ v: [some(0.3), 5.6 + m * 3.4 + Math.random(), some(0.5)], size: 0.6 + Math.random() * 0.4, seconds: 0.7 + m * 0.25 + Math.random() * 0.25, grow: 1.5, drag: 2.5, dense: 0.5 + m * 0.2, long: 0.12 }));
    // The jets at the slats: narrow and white, gone before one can make out their shape.
    puff(this.powder, 22, (m) => ({ v: [some(0.25), 6 + m * 5 + Math.random(), some(0.2)], size: 0.45 + Math.random() * 0.25, seconds: 0.18 + m * 0.08 + Math.random() * 0.08, grow: 1.8, drag: 1.5, dense: 0.34 + m * 0.18, long: 0.16 }));
    // A soft bank over the whole grate, so that no gap looks safe.
    puff(this.powder, 13, () => ({ v: [some(0.4), 2 + Math.random() * 1.6, some(0.4)], size: 0.85 + Math.random() * 0.45, seconds: 0.4 + Math.random() * 0.2, grow: 1, dense: 0.5, long: 0.12 }));
    for (let n = this.times(10 * w); n > 0; n--) this.soft.emit({ at: [at[0] + some(width / 2), at[1] + 0.02, at[2] + some(0.3)], v: [some(1.6), 5 + Math.random() * 4, some(1.6)], size: 0.014 + Math.random() * 0.014, seconds: 0.5 + Math.random() * 0.4, color: STEAM, weight: 7, long: 0.02, dense: 0.8 });
  }
  /** Thin breath over a grate that is shut. */
  wisp(at: V3, width: number, much = 1) { for (let n = this.times(1.6 * width * much); n > 0; n--) this.vapour.emit({ at: [at[0] + some(width / 2), at[1] + 0.05, at[2] + some(0.35)], v: [some(0.15), 0.35 + Math.random() * 0.4 * much ** 0.6, some(0.15)], size: 0.45 + Math.random() * 0.4, seconds: 1.1 + Math.random() * 0.9, color: STEAM, grow: 0.8, dense: 0.1 + Math.min(0.2, much * 0.04) }); }
  /** One big, slow puff from a chimney or a hot place. */
  mist(at: V3) { this.vapour.emit({ at, v: [0.25 + some(0.25), 0.9 + Math.random() * 0.4, some(0.25)], size: 1 + Math.random() * 0.6, seconds: 4 + Math.random() * 1.5, color: STEAM, grow: 0.8, drag: 0.15, dense: 0.5 }); }
  /** Dark smoke, for fires and engines. `size` in metres. */
  smoke(at: V3, size = 0.5, v: V3 = [0.2, 1, 0]) { this.vapour.emit({ at, v: [v[0] + some(0.15), v[1] * (0.8 + Math.random() * 0.4), v[2] + some(0.15)], size, seconds: 2.5 + Math.random() * 1.5, color: SMOKE, grow: size * 0.9, drag: 0.3, dense: 0.55 }); }
  /** Warm breath in the cold. */
  breath(at: V3, turn: number, power = 1) { const x = Math.sin(turn), z = Math.cos(turn); for (let n = 0; n < 5; n++) this.powder.emit({ at: [at[0] + x * n * 0.03, at[1], at[2] + z * n * 0.03], v: [x * (0.5 + n * 0.16) * power + some(0.1), 0.1 + some(0.08), z * (0.5 + n * 0.16) * power + some(0.1)], size: 0.12 + n * 0.025, seconds: 1.2 + Math.random() * 0.8, color: STEAM, weight: -0.12, grow: 0.42 * power, drag: 1.6, dense: 0.42 }); }
  /** Water that runs out of her fur. */
  drip(at: V3, wide = 0.15) { this.soft.emit({ at, v: [some(wide), wide > 1 ? Math.random() * 2 : -0.2, some(wide)], size: 0.011 + Math.random() * 0.012, seconds: 0.42, color: WATER, weight: 9.5, long: 0.03, dense: 0.95 }); }
  sparkle(at: V3, color: Color, count: number, power = 1) { for (let n = 0; n < count; n++) this.bright.emit({ at: [at[0] + some(0.3), at[1] + some(0.3), at[2] + some(0.3)], v: [some(1.6) * power, (Math.random() - 0.1) * 2.2 * power, some(1.6) * power], size: 0.05 + Math.random() * 0.07, seconds: 0.8 + Math.random() * 0.8, color, weight: 0.6 }); }
  shatter(min: V3, max: V3, count: number) {
    for (let n = 0; n < count; n++) {
      const s = this.pieces[this.nextShard]!; this.nextShard = (this.nextShard + 1) % this.pieces.length;
      s.p.set(...([0, 1, 2].map((a) => min[a]! + Math.random() * (max[a]! - min[a]!)) as V3)); s.v.set(some(3), 1 + Math.random() * 3, some(3)); s.w.set(some(6), some(6), some(6)); s.s = 0.14 + Math.random() * 0.36; s.left = 2.2;
    }
    for (let n = 0; n < count * 2; n++) this.puff([min[0] + Math.random() * (max[0] - min[0]), min[1] + Math.random() * (max[1] - min[1]), min[2] + Math.random() * (max[2] - min[2])], 1, 2);
  }
  roar(at: V3) { this.ringTime = 0; this.ring.position.set(at[0], at[1] + 0.7, at[2]); this.puff(at, 24, 2.6); }
  /** Falling snow around the camera, where there is sky. */
  snowfall(at: Vector3, sky: number, dt: number) {
    this.flakes += dt * 130 * Math.max(0, sky - 0.4);
    for (; this.flakes > 1; this.flakes--) this.soft.emit({ at: [at.x + some(17), at.y + 4 + Math.random() * 7, at.z + some(17)], v: [0.7 + some(0.5), -1.3 - Math.random() * 0.8, 0.5 + some(0.5)], size: 0.018 + Math.random() ** 2 * 0.03, seconds: 6, color: SNOW, long: 0.008 });
  }
  /** Snow driven flat over the deck. */
  gale(at: Vector3, push: V3, power: number) {
    for (let n = 0; n < 14 * power; n++) this.soft.emit({ at: [at.x + some(12) - push[0] * 1.5, at.y - 2.5 + Math.random() * 6, at.z + some(12) - push[2] * 1.5], v: [push[0] * 6 + some(3), some(0.8), push[2] * 6 + some(1)], size: 0.016 + Math.random() * 0.024, seconds: 0.9, color: SNOW, long: 0.02 });
    if (Math.random() < 0.7 * power) this.powder.emit({ at: [at.x + some(9) - push[0], at.y - 2.6 + Math.random() * 1.6, at.z + some(9) - push[2]], v: [push[0] * 5, some(0.3), push[2] * 5], size: 0.9 + Math.random(), seconds: 1.1, color: SNOW, grow: 1.4, dense: 0.13, long: 0.12 });
  }
  update(dt: number) {
    this.dt = dt; this.clock += dt; this.water.update(dt); this.soft.update(dt, 0.9); this.bright.update(dt, 0.9); this.powder.update(dt, 1); this.vapour.update(dt, 1);
    this.ringTime += dt;
    const r = this.ringTime / 0.8;
    this.ring.visible = r < 1; this.ring.scale.setScalar(1 + r * 12); (this.ring.material as MeshBasicNodeMaterial).opacity = 0.22 * (1 - r) ** 2;
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3();
    this.pieces.forEach((p, n) => {
      if (p.left <= 0 && p.s === 0) return;
      p.left -= dt; p.v.y -= 14 * dt; p.p.addScaledVector(p.v, dt);
      p.q.multiply(q.set(p.w.x * dt * 0.5, p.w.y * dt * 0.5, p.w.z * dt * 0.5, 1).normalize());
      if (p.left <= 0) p.s = 0;
      this.shards.setMatrixAt(n, m.compose(p.p, p.q, s.set(0.8, 1.5, 0.35).multiplyScalar(p.s * Math.min(1, p.left * 2))));
    });
    this.shards.instanceMatrix.needsUpdate = true;
  }
}
