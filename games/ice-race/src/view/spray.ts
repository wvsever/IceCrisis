import { CanvasTexture, DynamicDrawUsage, InstancedBufferAttribute, type Texture } from 'three';
import { attribute, float, max, min, modelViewMatrix, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import { cloud, inPoint, solid, whole, type Cloud } from './particles.ts';

const COUNT = 5000;
/** Drops of water, as soft points. */
export class Spray {
  readonly points: Cloud;
  private readonly at = new Float32Array(COUNT * 3); private readonly look = new Float32Array(COUNT * 2);
  private readonly v = new Float32Array(COUNT * 3); private readonly life = new Float32Array(COUNT * 2);
  private readonly tall = uniform(800);
  private readonly floor = new Float32Array(COUNT);
  private next = 0;
  /** Height of the water, where drops come from and where they end. */
  level: (x: number, z: number) => number = () => 0;
  constructor() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d')!, r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.4, 'rgba(255,255,255,.4)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64);
    const at = attribute<'vec3'>('at', 'vec3'), look = attribute<'vec2'>('look', 'vec2'), view = modelViewMatrix.mul(vec4(at, 1)), away = view.z.negate();
    const alpha = solid(new CanvasTexture(c), inPoint).mul(whole(look.y.mul(smoothstep(1, 3, away))));
    this.points = cloud({ at: new InstancedBufferAttribute(this.at, 3).setUsage(DynamicDrawUsage), look: new InstancedBufferAttribute(this.look, 2).setUsage(DynamicDrawUsage) }, 3, {
      view, size: min(240, look.x.mul(this.tall).div(max(float(0.1), away))), colour: vec3(0.95, 0.98, 1), alpha, least: 0.004,
    });
  }
  set height(v: number) { this.tall.value = v; }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, seconds: number) {
    const n = this.next; this.next = (n + 1) % COUNT;
    const level = this.floor[n] = this.level(x, z); y += level;
    this.at.set([x, y, z], n * 3); this.v.set([vx, vy, vz], n * 3); this.life[n * 2] = this.life[n * 2 + 1] = seconds; this.look[n * 2] = size;
  }
  burst(x: number, z: number, power: number) { for (let n = 0; n < 12 + power * 3; n++) { const a = Math.random() * 6.3, r = Math.random() * (1 + power * 0.25); this.emit(x + Math.cos(a) * 0.8, 0.3, z + Math.sin(a) * 0.8, Math.cos(a) * r, 1.5 + Math.random() * (1 + power * 0.25), Math.sin(a) * r, 0.12 + Math.random() * 0.2, 0.5 + Math.random() * 0.5); } }
  /** A column of water with mist around it, where something heavy fell in. */
  plume(x: number, z: number, power: number) {
    for (let n = 0; n < power * 300; n++) { const a = Math.random() * 6.3, near = Math.random() ** 1.5, out = 0.8 + near * power * 2.1, up = (1 - near * 0.7) * power * (2.6 + Math.random() * 2.6); this.emit(x + Math.cos(a) * 2.2 * Math.random(), 0.3 + Math.random() * 1.6, z + Math.sin(a) * 2.2 * Math.random(), Math.cos(a) * out, up, Math.sin(a) * out, 0.3 + Math.random() * 1.1, 1.6 + Math.random() * 1.9); }
  }
  update(dt: number) {
    for (let n = 0; n < COUNT; n++) {
      const left = this.life[n * 2]!;
      if (left <= 0) { this.look[n * 2 + 1] = 0; continue; }
      this.life[n * 2] = left - dt; this.v[n * 3 + 1]! -= 9 * dt;
      for (let a = 0; a < 3; a++) this.at[n * 3 + a]! += this.v[n * 3 + a]! * dt;
      if (this.at[n * 3 + 1]! < this.floor[n]!) this.life[n * 2] = 0;
      this.look[n * 2]! += 0.35 * dt; this.look[n * 2 + 1] = 0.7 * Math.min(1, (left / this.life[n * 2 + 1]!) * 1.6);
    }
    for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
  }
}
/** Streaky white water, fading out to both sides. */
export function foamTexture(noise: Texture) {
  const { data, width: size } = noise.image as { data: Uint8Array; width: number }, c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const x = c.getContext('2d')!, picture = x.createImageData(128, 256);
  for (let v = 0; v < 256; v++) for (let u = 0; u < 128; u++) {
    const across = Math.abs(u / 127 - 0.5) * 2, at = (a: number, b: number, k: number) => data[((b % size) * size + (a % size)) * 4 + k]! / 255;
    const cloud = at(u * 3, v, 0) * 0.55 + at(u * 5 + 90, v * 4, 0) * 0.45, edge = Math.max(0, 1 - Math.abs(across - 0.8) * 5), middle = Math.max(0, 1 - across * 1.5);
    const a = Math.min(1, Math.max(0, (cloud - 0.42) * 4)) * Math.min(1, middle * 1.2 + edge + 0.2) * Math.min(1, (1 - across) * 6);
    picture.data.set([240, 250, 255, a * 255], (v * 128 + u) * 4);
  }
  x.putImageData(picture, 0, 0);
  const t = new CanvasTexture(c); t.wrapT = noise.wrapT; return t;
}
