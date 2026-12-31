import { BufferAttribute, CanvasTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Texture } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, float, length, max, modelViewMatrix, positionGeometry, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { NOW } from './light.ts';

const COUNT = 5000, KINDS = 4;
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
/** Water in the air. Each piece is a handful of drops, drawn out along the way it flies, as an eye or a camera sees it. */
export class Spray {
  readonly points: Mesh<InstancedBufferGeometry, NodeMaterial>;
  private readonly at = new Float32Array(COUNT * 3); private readonly look = new Float32Array(COUNT * 2);
  private readonly v = new Float32Array(COUNT * 3); private readonly life = new Float32Array(COUNT * 2);
  private readonly floor = new Float32Array(COUNT);
  private next = 0;
  /** Height of the water, where drops come from and where they end. */
  level: (x: number, z: number) => number = () => 0;
  constructor() {
    const g = new InstancedBufferGeometry(), m = new NodeMaterial(); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = COUNT;
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    for (const [name, data, size] of [['at', this.at, 3], ['look', this.look, 2], ['fly', this.v, 3]] as const) g.setAttribute(name, new InstancedBufferAttribute(data, size).setUsage(DynamicDrawUsage));
    g.setAttribute('kind', new InstancedBufferAttribute(Float32Array.from({ length: COUNT }, (_, n) => (n * 7) % KINDS), 1));
    const look = attribute<'vec2'>('look', 'vec2'), view = modelViewMatrix.mul(vec4(attribute<'vec3'>('at', 'vec3'), 1)).toVar(), away = view.z.negate();
    const flight = cameraViewMatrix.mul(vec4(attribute<'vec3'>('fly', 'vec3'), 0)).xy.toVar(), speed = length(flight).toVar(), way = flight.add(vec2(0, 0.001)).div(max(speed, 0.001)).toVar();
    // What flies in a fiftieth of a second becomes one stroke.
    const wide = look.x.mul(2.1), long = wide.mul(1.1).add(speed.mul(0.02)), corner = way.mul(positionGeometry.y.mul(long)).add(vec2(way.y, way.x.negate()).mul(positionGeometry.x.mul(wide)));
    m.transparent = true; m.depthWrite = false; m.fog = false; m.vertexNode = cameraProjectionMatrix.mul(vec4(view.xy.add(corner), view.zw));
    const spot = varying(vec2(attribute<'float'>('kind', 'float').add(positionGeometry.x).add(0.5).div(KINDS), positionGeometry.y.add(0.5))), alpha = texture(splashes(), spot).a.mul(varying(look.y.mul(smoothstep(1, 4, away))));
    m.maskNode = alpha.greaterThan(0.004); m.colorNode = vec4(vec3(0.86, 0.91, 0.94).mul(NOW.air), alpha.mul(float(1)));
    this.points = new Mesh(g, m); this.points.frustumCulled = false; this.points.renderOrder = 3;
  }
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
      this.look[n * 2]! += 0.35 * dt; this.look[n * 2 + 1] = 0.85 * Math.min(1, (left / this.life[n * 2 + 1]!) * 1.6);
    }
    for (const name of ['at', 'look', 'fly']) this.points.geometry.attributes[name]!.needsUpdate = true;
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
