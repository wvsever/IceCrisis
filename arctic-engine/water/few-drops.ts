/** Spray for where nothing can compute it: fewer and larger pieces, moved one by one on the processor. `drops.ts` is what WebGPU has. */
import { BufferAttribute, CanvasTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh } from 'three';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, length, max, modelViewMatrix, normalize, positionGeometry, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { NodeMaterial, type Node } from 'three/webgpu';
import type { Releasable } from '../contracts/memory.ts';
import { MIST, type DropWorld, type Jet } from './jets.ts';

/** A few handfuls of water, each torn into drops of all sizes with thin mist between them. */
function splashes() {
  const S = 256, c = document.createElement('canvas'); c.width = S * KINDS; c.height = S; const x = c.getContext('2d')!; let seed = 4711; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < KINDS; k++) {
    const X = (k + 0.5) * S;
    for (let n = 0; n < 7; n++) { const a = random() * 6.3, d = random() * S * 0.17, R = S * (0.12 + random() * 0.16), g = x.createRadialGradient(X + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 0, X + Math.cos(a) * d, S / 2 + Math.sin(a) * d, R); g.addColorStop(0, 'rgba(255,255,255,.17)'); g.addColorStop(0.5, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(k * S, 0, S, S); }
    for (let n = 0; n < 300; n++) { const a = random() * 6.3, d = (random() + random()) * S * 0.225, r = 0.6 + random() ** 6 * 4; x.fillStyle = `rgba(255,255,255,${0.45 + random() * 0.55})`; x.beginPath(); x.ellipse(X + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r * (0.7 + random() * 0.3), r, 0, 0, 6.3); x.fill(); }
  }
  const t = new CanvasTexture(c); t.anisotropy = 4; return t;
}
/** WebGL 2: so many of each kind, for one on WebGPU. They are larger, and each shows several drops. */
export const LESS = [0.24, 0.5, 0.4, 0.3], LARGER = [2.9, 0.8, 0.8, 0.8], COUNT = 5000, KINDS = 4;
/** Each piece is a handful of drops, drawn out along the way it flies, as an eye or a camera sees it. */
export class Few implements Releasable {
  readonly points: Mesh<InstancedBufferGeometry, NodeMaterial>;
  private readonly at = new Float32Array(COUNT * 3); private readonly look = new Float32Array(COUNT * 2);
  private readonly v = new Float32Array(COUNT * 3); private readonly life = new Float32Array(COUNT * 2); private readonly kind = new Uint8Array(COUNT); private readonly floor = new Float32Array(COUNT);
  private next = 0;
  private readonly wind: DropWorld['wind']; private readonly picture = splashes();
  constructor({ wind, lit, shade, shown }: DropWorld) {
    this.wind = wind;
    const g = new InstancedBufferGeometry(), m = new NodeMaterial(); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = COUNT;
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    for (const [name, data, size] of [['at', this.at, 3], ['look', this.look, 2], ['fly', this.v, 3]] as const) g.setAttribute(name, new InstancedBufferAttribute(data, size).setUsage(DynamicDrawUsage));
    g.setAttribute('kind', new InstancedBufferAttribute(Float32Array.from({ length: COUNT }, (_, n) => (n * 7) % KINDS), 1));
    const look = attribute<'vec2'>('look', 'vec2'), view = modelViewMatrix.mul(vec4(attribute<'vec3'>('at', 'vec3'), 1)).toVar(), away = view.z.negate();
    const flight = cameraViewMatrix.mul(vec4(attribute<'vec3'>('fly', 'vec3'), 0)).xy.toVar(), speed = length(flight).toVar(), way = flight.add(vec2(0, 0.001)).div(max(speed, 0.001)).toVar();
    // What flies in a fiftieth of a second becomes one stroke.
    const wide = look.x.mul(2.1), long = wide.mul(1.1).add(speed.mul(0.02)), corner = way.mul(positionGeometry.y.mul(long)).add(vec2(way.y, way.x.negate()).mul(positionGeometry.x.mul(wide)));
    m.transparent = true; m.depthWrite = false; m.fog = false; m.vertexNode = cameraProjectionMatrix.mul(vec4(view.xy.add(corner), view.zw));
    const spot = varying(vec2(attribute<'float'>('kind', 'float').add(positionGeometry.x).add(0.5).div(KINDS), positionGeometry.y.add(0.5))), alpha = texture(this.picture, spot).a.mul(varying(look.y.mul(smoothstep(1, 4, away))));
    m.maskNode = alpha.greaterThan(0.004); m.colorNode = vec4(varying(shown(vec3(...shade).add(lit(normalize(attribute<'vec3'>('at', 'vec3').sub(cameraPosition)))) as unknown as Node<'vec3'>)), alpha);
    this.points = new Mesh(g, m); this.points.frustumCulled = false; this.points.renderOrder = 3;
  }
  add(j: Jet, count: number, seconds: number, level: number) {
    const { mx = 0, mz = 0, carry = 0, ax = 0, az = 0, wide = 0, tall = 0, ox = 0, oz = 0, up = 0, ring = 0, apart = 0, loose = 0 } = j, side = Math.hypot(ox, oz) || 1, r = () => Math.random() - 0.5;
    for (let k = 0; k < count; k++) {
      const n = this.next, i = n * 3, a = Math.random() * 6.283, hard = Math.random(), other = apart && Math.random() < 0.5 ? -1 : 1, on = Math.random(), far = Math.sqrt(Math.random()) * wide; this.next = (n + 1) % COUNT;
      const vx = (ring ? Math.cos(a) * ring * hard : ox * other * (0.4 + 0.6 * hard)) + r() * loose + mx * carry, vz = (ring ? Math.sin(a) * ring * hard : oz * other * (0.4 + 0.6 * hard)) + r() * loose + mz * carry;
      const since = Math.random() * seconds; this.v[i] = vx; this.v[i + 1] = up * (ring ? (1 - hard * 0.65) * (0.45 + 0.55 * Math.random()) : 0.35 + 0.65 * Math.random()) + r() * loose; this.v[i + 2] = vz;
      this.at[i] = j.x + ax * on + (ox / side) * apart * other + (ring ? Math.cos(a) * far : r() * wide) + (vx - mx) * since; this.at[i + 1] = j.y + tall * Math.random(); this.at[i + 2] = j.z + az * on + (oz / side) * apart * other + (ring ? Math.sin(a) * far : r() * wide) + (vz - mz) * since;
      this.life[n * 2] = this.life[n * 2 + 1] = j.life * (0.6 + Math.random() * 0.4); this.look[n * 2] = j.size * LARGER[j.kind]! * (0.6 + Math.random() * 0.7); this.kind[n] = j.kind; this.floor[n] = level;
    }
  }
  update(dt: number) {
    const [wx, wz] = this.wind;
    for (let n = 0; n < COUNT; n++) {
      const left = this.life[n * 2]!;
      if (left <= 0) { this.look[n * 2 + 1] = 0; continue; }
      const mist = this.kind[n] === MIST, i = n * 3, slow = mist ? Math.exp(-1.7 * dt) : 1;
      this.life[n * 2] = left - dt; if (mist) { this.v[i] = wx + (this.v[i]! - wx) * slow; this.v[i + 1]! *= slow; this.v[i + 2] = wz + (this.v[i + 2]! - wz) * slow; } else this.v[i + 1]! -= 9.8 * dt;
      for (let a = 0; a < 3; a++) this.at[i + a]! += this.v[i + a]! * dt;
      if (this.at[i + 1]! < this.floor[n]!) this.life[n * 2] = 0;
      this.look[n * 2]! += (mist ? 0.75 : 0.3) * dt; this.look[n * 2 + 1] = (mist ? 0.16 : 0.75) * Math.min(1, (left / this.life[n * 2 + 1]!) * 1.6);
    }
    for (const name of ['at', 'look', 'fly']) this.points.geometry.attributes[name]!.needsUpdate = true;
  }
  dispose() { this.points.geometry.dispose(); this.points.material.dispose(); this.picture.dispose(); this.points.removeFromParent(); }
}
