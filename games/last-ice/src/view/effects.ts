import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, NormalBlending, Points, Quaternion, RingGeometry, ShaderMaterial, Vector3, type Material } from 'three';
import type { V3 } from '../sim/solid';
import { chunk } from './terrain';

export function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** A soft clump with a ragged edge, for driven snow, spray and steam. */
function clumpTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!; let s = 7; const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 44; n++) {
    const a = random() * 6.3, r = random() ** 0.6 * 15, w = 8 + random() * 8, px = 32 + Math.cos(a) * r, py = 32 + Math.sin(a) * r, g = x.createRadialGradient(px, py, 0, px, py, w);
    g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}

/** Soft round particles with their own size, colour and life. */
class Pool {
  readonly points: Points;
  private readonly at: Float32Array; private readonly look: Float32Array; private readonly tint: Float32Array;
  private readonly v: Float32Array; private readonly life: Float32Array;
  private next = 0;
  constructor(private readonly count: number, map: CanvasTexture, additive: boolean) {
    const g = new BufferGeometry();
    this.at = new Float32Array(count * 3); this.look = new Float32Array(count * 2); this.tint = new Float32Array(count * 3);
    this.v = new Float32Array(count * 5); this.life = new Float32Array(count * 2);
    g.setAttribute('position', new BufferAttribute(this.at, 3)); g.setAttribute('look', new BufferAttribute(this.look, 2)); g.setAttribute('tint', new BufferAttribute(this.tint, 3));
    this.points = new Points(g, new ShaderMaterial({
      uniforms: { map: { value: map }, height: { value: 800 }, dim: { value: 1 } }, transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending,
      vertexShader: 'attribute vec2 look; attribute vec3 tint; varying vec4 c; uniform float height; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); c = vec4(tint, look.y * smoothstep(.2, 1.8, -p.z)); gl_Position = projectionMatrix * p; gl_PointSize = min(260., look.x * height / max(.1,-p.z)); }',
      fragmentShader: 'uniform sampler2D map; uniform float dim; varying vec4 c; void main(){ float a = texture2D(map, gl_PointCoord).a * c.a; if (a < .004) discard; gl_FragColor = vec4(c.rgb * dim, a); }',
    }));
    this.points.frustumCulled = false;
  }
  set height(v: number) { (this.points.material as ShaderMaterial).uniforms.height!.value = v; }
  set dim(v: number) { (this.points.material as ShaderMaterial).uniforms.dim!.value = v; }
  emit(at: V3, v: V3, size: number, seconds: number, color: Color, weight = 0, grow = 0) {
    const n = this.next; this.next = (n + 1) % this.count;
    this.at.set(at, n * 3); this.v.set([...v, weight, grow], n * 5); this.life[n * 2] = this.life[n * 2 + 1] = seconds; this.look[n * 2] = size; this.tint.set([color.r, color.g, color.b], n * 3);
  }
  update(dt: number, alpha: number) {
    for (let n = 0; n < this.count; n++) {
      const left = this.life[n * 2]!;
      if (left <= 0) { this.look[n * 2 + 1] = 0; continue; }
      this.life[n * 2] = left - dt;
      this.v[n * 5 + 1]! -= this.v[n * 5 + 3]! * dt;
      for (let a = 0; a < 3; a++) this.at[n * 3 + a]! += this.v[n * 5 + a]! * dt;
      this.look[n * 2]! += this.v[n * 5 + 4]! * dt;
      const t = left / this.life[n * 2 + 1]!;
      this.look[n * 2 + 1] = alpha * Math.min(1, t * 2, (1 - t) * 8 + 0.1);
    }
    for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
  }
}

const some = (r: number) => (Math.random() - 0.5) * 2 * r;
const SNOW = new Color(0.86, 0.93, 1), STEAM = new Color(0.8, 0.86, 0.9);

/** Everything short-lived: snow, steam, splashes, shards and the ring of a roar. */
export class Effects {
  readonly group = new Group();
  private readonly soft: Pool; private readonly bright: Pool; private readonly vapour: Pool;
  private readonly ring: Mesh; private ringTime = 9;
  private readonly shards: InstancedMesh; private readonly pieces: { p: Vector3; v: Vector3; q: Quaternion; w: Vector3; s: number; left: number }[] = [];
  private nextShard = 0;
  private flakes = 0;
  constructor(ice: Material) {
    const map = glowTexture();
    this.soft = new Pool(2200, clumpTexture(), false); this.bright = new Pool(500, map, true); this.vapour = new Pool(1100, clumpTexture(), false);
    this.ring = new Mesh(new RingGeometry(0.93, 1, 96), new MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }));
    this.ring.rotation.x = -Math.PI / 2;
    this.shards = new InstancedMesh(chunk(5, 0), ice, 90);
    this.shards.frustumCulled = false; this.shards.castShadow = true;
    for (let n = 0; n < 90; n++) { this.pieces.push({ p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), s: 0, left: 0 }); this.shards.setMatrixAt(n, new Matrix4().makeScale(0, 0, 0)); }
    this.group.add(this.vapour.points, this.soft.points, this.bright.points, this.ring, this.shards);
  }
  /** How light it is around her, for snow and steam. */
  set light(v: number) { this.soft.dim = this.vapour.dim = v; }
  resize(height: number) { this.soft.height = this.bright.height = this.vapour.height = height; }
  puff(at: V3, count: number, power = 1) { for (let n = 0; n < count; n++) this.soft.emit([at[0] + some(0.3), at[1] + 0.06, at[2] + some(0.3)], [some(1.1) * power, Math.random() * 1.1 * power, some(1.1) * power], 0.12 + Math.random() * 0.16, 0.5 + Math.random() * 0.4, SNOW, 2.5, 0.35); }
  splash(at: V3) { for (let n = 0; n < 14; n++) this.soft.emit([at[0] + some(0.9), at[1] - 0.1, at[2] + some(0.9)], [some(1.2), 0.4 + Math.random(), some(1.2)], 0.4 + Math.random() * 0.3, 0.7, SNOW, 2, 0.9); for (let n = 0; n < 70; n++) this.soft.emit([at[0] + some(0.7), at[1], at[2] + some(0.7)], [some(2.2), 1.5 + Math.random() * 4, some(2.2)], 0.04 + Math.random() ** 2 * 0.14, 0.9, SNOW, 9, 0.05); }
  bubbles(at: V3) { if (Math.random() < 0.3) this.soft.emit([at[0] + some(0.2), at[1], at[2] + some(0.2)], [some(0.15), 1.2, some(0.15)], 0.05 + Math.random() * 0.06, 1.4, SNOW); }
  steam(at: V3, width: number) { for (let n = 0; n < Math.max(4, width * 0.7); n++) this.vapour.emit([at[0] + some(width / 2), at[1] - 0.1, at[2] + some(0.35)], [some(0.4), 4 + Math.random() * 2.5, some(0.4)], 0.55 + Math.random() * 0.5, 0.65 + Math.random() * 0.3, STEAM, -1, 2.4); }
  mist(at: V3) { this.vapour.emit(at, [some(0.2), 0.7, some(0.2)], 1.4, 3.4, STEAM, 0, 1.1); }
  sparkle(at: V3, color: Color, count: number, power = 1) { for (let n = 0; n < count; n++) this.bright.emit([at[0] + some(0.3), at[1] + some(0.3), at[2] + some(0.3)], [some(1.6) * power, (Math.random() - 0.1) * 2.2 * power, some(1.6) * power], 0.1 + Math.random() * 0.1, 0.8 + Math.random() * 0.8, color, 0.6); }
  shatter(min: V3, max: V3, count: number) {
    for (let n = 0; n < count; n++) {
      const s = this.pieces[this.nextShard]!; this.nextShard = (this.nextShard + 1) % this.pieces.length;
      s.p.set(...([0, 1, 2].map((a) => min[a]! + Math.random() * (max[a]! - min[a]!)) as V3)); s.v.set(some(3), 1 + Math.random() * 3, some(3)); s.w.set(some(6), some(6), some(6)); s.s = 0.3 + Math.random() * 0.75; s.left = 2.2;
    }
    for (let n = 0; n < count * 2; n++) this.puff([min[0] + Math.random() * (max[0] - min[0]), min[1] + Math.random() * (max[1] - min[1]), min[2] + Math.random() * (max[2] - min[2])], 1, 2);
  }
  roar(at: V3) { this.ringTime = 0; this.ring.position.set(at[0], at[1] + 0.7, at[2]); this.puff(at, 24, 2.6); }
  /** Falling snow around the camera, where there is sky. */
  snowfall(at: Vector3, sky: number, dt: number) {
    this.flakes += dt * 130 * Math.max(0, sky - 0.4);
    for (; this.flakes > 1; this.flakes--) this.soft.emit([at.x + some(17), at.y + 4 + Math.random() * 7, at.z + some(17)], [0.7 + some(0.5), -1.6 - Math.random(), 0.5 + some(0.5)], 0.045 + Math.random() * 0.05, 5, SNOW);
  }
  /** Snow driven flat over the deck. */
  gale(at: Vector3, push: V3, power: number) { for (let n = 0; n < 9 * power; n++) this.soft.emit([at.x + some(12) - push[0] * 1.5, at.y - 2.5 + Math.random() * 6, at.z + some(12) - push[2] * 1.5], [push[0] * 6 + some(3), some(0.8), push[2] * 6 + some(1)], 0.06 + Math.random() * 0.12, 0.8, SNOW); }
  update(dt: number) {
    this.soft.update(dt, 0.62); this.bright.update(dt, 0.9); this.vapour.update(dt, 0.34);
    this.ringTime += dt;
    const r = this.ringTime / 0.8;
    this.ring.visible = r < 1; this.ring.scale.setScalar(1 + r * 12); (this.ring.material as MeshBasicMaterial).opacity = 0.22 * (1 - r) ** 2;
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
