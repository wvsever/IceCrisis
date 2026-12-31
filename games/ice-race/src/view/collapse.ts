import { BufferAttribute, CanvasTexture, DynamicDrawUsage, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { attribute, clamp, cos, float, max, min, mix, modelViewMatrix, select, sin, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { COLLAPSES } from '../sim/calving.ts';
import { bank, LENGTH, pointAt } from '../sim/pack-ice.ts';
import type { Sound } from '../sound.ts';
import { chunk, value } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { cloud, inPoint, solid, whole, type Cloud } from '../../../../arctic-engine/effects/particles.ts';
import { CRUMB, DROP, MIST, SHEET } from './jets.ts';
import type { Spray } from './spray.ts';
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };

const PUFFS = 420;
/** Ice dust: large soft clouds that spread over the water, thin out and drift away. */
class Dust {
  readonly points: Cloud;
  private readonly at = new Float32Array(PUFFS * 3); private readonly look = new Float32Array(PUFFS * 3);
  private readonly v = new Float32Array(PUFFS * 3); private readonly life = new Float32Array(PUFFS * 3);
  private readonly tall = shared(800);
  private next = 0; private busy = false;
  constructor() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d')!; let seed = 5; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // A billow of many small puffs; the edge is uneven, so turned copies do not look alike.
    for (let n = 0; n < 90; n++) { const a = random() * 6.283, r = Math.sqrt(random()) * 38, s = 10 + random() * 17, px = 64 + Math.cos(a) * r, py = 64 + Math.sin(a) * r, g = x.createRadialGradient(px, py, 0, px, py, s), k = 0.1 + random() * 0.1; g.addColorStop(0, `rgba(255,255,255,${k})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
    // Clouds close to the camera fade, so nobody has to steer blind.
    const at = attribute<'vec3'>('at', 'vec3'), look = attribute<'vec3'>('look', 'vec3'), view = modelViewMatrix.mul(vec4(at, 1)), away = view.z.negate(), seen = look.y.mul(smoothstep(3, 16, away));
    const turn = whole(look.z), s = sin(turn), k = cos(turn), q = inPoint.sub(0.5), thick = solid(new CanvasTexture(c), clamp(vec2(k.mul(q.x).sub(s.mul(q.y)), s.mul(q.x).add(k.mul(q.y))).mul(1.2).add(0.5), 0, 1)).toVar();
    // Lit from above: grey below, white on top.
    const lit = whole(at.y).mul(0.055).add(0.3).sub(q.y.mul(1.1)).add(sin(turn.mul(5)).mul(0.16)).add(thick.sub(0.6).mul(0.5)).clamp(0, 1);
    this.points = cloud({ at: new InstancedBufferAttribute(this.at, 3).setUsage(DynamicDrawUsage), look: new InstancedBufferAttribute(this.look, 3).setUsage(DynamicDrawUsage) }, 4, {
      view, size: select(seen.lessThan(0.004), 0, min(this.tall.mul(0.55), look.x.mul(this.tall).div(max(float(0.1), away)))), colour: mix(vec3(0.5, 0.57, 0.64), vec3(0.93, 0.935, 0.92), lit), alpha: thick.mul(whole(seen)), least: 0.004,
    });
    this.points.visible = false;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, seconds: number, thick: number) {
    const n = this.next; this.next = (n + 1) % PUFFS; this.busy = true;
    this.at.set([x, y, z], n * 3); this.v.set([vx, vy, vz], n * 3); this.life.set([seconds, seconds, thick], n * 3); this.look.set([size, 0, Math.random() * 6.3], n * 3);
  }
  update(dt: number, height: number) {
    this.points.visible = this.busy; if (!this.busy) return;
    this.busy = false; this.tall.value = height; const drag = Math.exp(-dt * 0.75);
    for (let n = 0; n < PUFFS; n++) {
      const left = this.life[n * 3]!; if (left <= 0) { this.look[n * 3 + 1] = 0; continue; }
      this.busy = true; const all = this.life[n * 3 + 1]!, age = all - left; this.life[n * 3] = left - dt;
      for (let a = 0; a < 3; a++) { this.v[n * 3 + a]! *= drag; this.at[n * 3 + a]! += this.v[n * 3 + a]! * dt; }
      this.at[n * 3 + 1] = Math.max(this.look[n * 3]! * 0.16, this.at[n * 3 + 1]!);
      this.look[n * 3]! += (0.55 + 1.6 * Math.exp(-age)) * dt; this.look[n * 3 + 2]! += dt * 0.08 * (n % 2 ? 1 : -1);
      this.look[n * 3 + 1] = this.life[n * 3 + 2]! * Math.min(1, age * 3) * smooth(0, 1, left / all / 0.75);
    }
    for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
  }
}

/** The part of the glacier that comes down, as the glacier made it: the front, and the ice behind it. */
export interface Slab { front: BufferGeometry; scar: BufferGeometry }
interface Cell { late: number; out: number; aside: number; turn: number; x: number; y: number; z: number }
interface Chunk { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; x2: number; z2: number; late: number; size: Vector3; end: number; turn: Vector3; wet: boolean }
interface Part { front: Mesh; rest: Float32Array; cells: Cell[]; cell: Uint16Array; chunks: Chunk[]; ice: InstancedMesh; mound: InstancedMesh; last: number; s0: number; s1: number; high: number }

/**
 * The great collapse, after a film of an iceberg at Ilulissat: ice pours out of cracks for some seconds, then the whole front slumps
 * into its own dust, and leaves a fresh blue scar, a heap of rubble and a field of drifting ice.
 */
export class Collapse {
  readonly root = new Group();
  private readonly parts: Part[] = [];
  private readonly dust = new Dust();
  private readonly spray: Spray; private readonly sound: Sound;
  private readonly m = new Matrix4(); private readonly p = new Vector3(); private readonly q = new Quaternion(); private readonly e = new Euler(); private readonly k = new Vector3();

  constructor(slabs: readonly Slab[], old: Material, fresh: Material, loose: Material, ground: (x: number, z: number) => number, spray: Spray, sound: Sound) {
    this.spray = spray; this.sound = sound; this.root.add(this.dust.points);
    let seed = 71; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const block = chunk(4); block.setAttribute('deep', new BufferAttribute(new Float32Array(block.attributes.position!.count), 1));
    slabs.forEach((slab, n) => {
      const [a, b] = COLLAPSES[n]!.part, s0 = a * LENGTH, s1 = b * LENGTH, front = new Mesh(slab.front, old), scar = new Mesh(slab.scar, fresh); front.castShadow = front.receiveShadow = scar.receiveShadow = scar.castShadow = true; front.frustumCulled = false; this.root.add(front, scar);
      // Every triangle belongs to a piece of a column; pieces fall one after the other, the middle and the lowest first.
      const at = slab.front.attributes.position!, rest = new Float32Array(at.array), cell = new Uint16Array(at.count / 3), found = new Map<string, number>(), cells: (Cell & { n: number })[] = [];
      (at as BufferAttribute).setUsage(DynamicDrawUsage);
      const middle = pointAt((s0 + s1) / 2, -bank((s0 + s1) / 2, -1).edge); let high = 0; const at0 = pointAt(s0, 0), at1 = pointAt(s1, 0), reach = (at1.x - at0.x) ** 2 + (at1.z - at0.z) ** 2;
      const place = (x: number, z: number) => Math.max(0, Math.min(15, Math.floor((((x - at0.x) * (at1.x - at0.x) + (z - at0.z) * (at1.z - at0.z)) / reach) * 16))), rim = new Array<number>(16).fill(0);
      for (let t = 0; t < cell.length; t++) {
        let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { x += rest[t * 9 + k * 3]! / 3; y += rest[t * 9 + k * 3 + 1]! / 3; z += rest[t * 9 + k * 3 + 2]! / 3; high = Math.max(high, rest[t * 9 + k * 3 + 1]!); }
        const bin = place(x, z); rim[bin] = Math.max(rim[bin]!, y);
        // Both triangles of a square go together, and the cracks between the pieces wander.
        const mean = (axis: number) => { let sum = 0; for (let k = 0; k < 6; k++) sum += rest[(t & ~1) * 9 + k * 3 + axis]! / 6; return sum; }, qy = mean(1), along = (mean(0) - middle.x) * middle.tx + (mean(2) - middle.z) * middle.tz;
        const column = Math.floor(along / 2.7 + hash(Math.floor(qy / 4), n) * 0.4 + value(qy * 0.45, along * 0.2, 5) * 0.9), row = Math.floor(qy / 3.6 + hash(column, 3) * 0.8 + value(along * 0.5, qy * 0.2, 6) * 0.7), name = `${column} ${row}`;
        let c = found.get(name);
        if (c === undefined) { c = cells.length; found.set(name, c); const far = Math.abs(column * 2.7) / ((s1 - s0) / 2); cells.push({ n: 0, x: 0, y: 0, z: 0, late: far * 1.5 + Math.max(0, row) * 0.13 + hash(column, row) * 0.3, out: 0.6 + hash(row, column) * 1.9, aside: (hash(column, row + 9) - 0.5) * 1.6, turn: (hash(column + 5, row) - 0.35) * 0.9 }); }
        cell[t] = c; const o = cells[c]!; o.n++; o.x += x; o.y += y; o.z += z;
      }
      for (const c of cells) { c.x /= c.n; c.y /= c.n; c.z /= c.n; }

      const chunks: Chunk[] = [];
      for (let i = 0; i < 290; i++) {
        const u = random(), s = s0 + (s1 - s0) * (0.08 + 0.84 * u), edge = bank(s, -1).edge, p0 = pointAt(s, -(edge + 2.4)), h = random() * (Math.min(rim[place(p0.x, p0.z)]!, rim[place(p0.x + p0.tx * 2, p0.z + p0.tz * 2)]!, rim[place(p0.x - p0.tx * 2, p0.z - p0.tz * 2)]!) - 3.5), wet = i >= 80, big = i % 9 === 0 ? 2.6 + random() * 1.4 : 0.7 + random() * 1.5;
        // Some lands on the ice at the foot; the rest goes into the water and drifts apart along the wall.
        const out = wet ? 1 + random() * 3.5 : -(0.4 + random() * 7.5), p1 = pointAt(s, -(edge - out)), end = wet ? 0.35 + random() ** 2 * 0.75 : big * (0.65 + random() * 0.7), drift = pointAt(s + (random() - 0.5) * 44, -(bank(s, -1).edge - 0.6 - random() ** 1.5 * 11)), heap = Math.max(0, 1 - Math.abs(-out - 3.6) / 4.4) * 2.8 * Math.sin(Math.PI * (0.08 + 0.84 * u)) * random();
        chunks.push({ x0: p0.x, y0: h, z0: p0.z, x1: p1.x, y1: wet ? -0.05 : ground(p1.x, p1.z) + end * 0.15 + heap, z1: p1.z, x2: drift.x, z2: drift.z, late: Math.abs(u - 0.5) * 2.7 + (h / high) * 0.4 + random() * 0.5, size: new Vector3(0.75 + random() * 0.6, 0.6 + random() * 0.6, 0.75 + random() * 0.6), end, turn: new Vector3(random() * 6, random() * 6, random() * 6), wet });
        if (wet) chunks[i]!.size.multiplyScalar(big);
      }
      const many = (list: number, m: Material) => { const o = new InstancedMesh(block, m, list); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.visible = false; this.root.add(o); return o; };
      this.parts.push({ front, rest, cells, cell, chunks, mound: many(80, old), ice: many(210, loose), last: NaN, s0, s1, high });
    });
  }

  /** `times`: seconds since the first ice of each collapse hit the water, below zero before. */
  update(times: readonly number[], seconds: number, ear: Vector3, height: number) {
    this.parts.forEach((part, n) => {
      const t = times[n] ?? -Infinity, before = part.last, fall = t + 1.5; part.last = t;
      const passed = (at: number) => before < at && t >= at && t < at + 0.5, { s0, s1, high } = part, foot = (u: number, out: number) => { const s = s0 + (s1 - s0) * u; return pointAt(s, -(bank(s, -1).edge - out)); };
      const mid = foot(0.5, 0), near = Math.max(0, Math.min(1, 1.2 - Math.hypot(mid.x - ear.x, mid.z - ear.z) / 170)), puff = (rate: number) => { const c = seconds * rate; return Math.floor(c) + (Math.random() < c % 1 ? 1 : 0); };
      if (passed(-5.5) || passed(-3.2)) this.sound.far('crack', near); if (passed(-4.8)) this.sound.far('pour', near);
      if (passed(-1.5)) { this.sound.far('crack', near); this.sound.far('roar', near); } if (passed(0) || passed(1.3)) this.sound.far('calve', near);

      // The cracks open and ice pours out of them, more and more.
      if (t > -5.5 && t < 0.6 && near > 0) for (const [k, [u, top, wide, slant]] of ([[0.52, 0.86, 1.5, 0.12], [0.24, 0.55, 0.6, -0.1], [0.71, 0.7, 0.8, 0.2]] as const).entries()) {
        const since = t + 5.5 - k * 1.4; if (since < 0) continue; const p = foot(u, -1.3), dx = p.tz * -1, dz = p.tx;
        for (let i = 0; i < 3; i++) { const low = Math.random() ** 0.8, y = high * top * low, a = (Math.random() + Math.random() - 1) * wide * (0.5 + since * 0.3) * (1.6 - low) + (1 - low) * high * slant + Math.sin(y * 0.9 + k * 2) * 0.35; this.spray.jet({ kind: CRUMB, count: seconds * (130 + since * 110) * wide, x: p.x + p.tx * a + dx * 0.5, y, z: p.z + p.tz * a + dz * 0.5, wide: 1.7, tall: 2.2, ox: dx * 2, oz: dz * 2, up: -7, loose: 0.7, size: 0.09 + Math.random() ** 3 * 0.38, life: 1.4 }); }
        for (let i = puff((2 + since * 1.6) * wide); i > 0; i--) this.dust.emit(p.x + dx * 2 + p.tx * (Math.random() - 0.5) * 3, 1 + Math.random() * 3, p.z + dz * 2 + p.tz * (Math.random() - 0.5) * 3, dx * 2 * Math.random(), 0.4, dz * 2 * Math.random(), 2.5 + Math.random() * 2, 2.5 + Math.random() * 1.5, 0.3);
      }
      // The front goes down into a cloud that rolls out over the water.
      if (fall > 0.2 && fall < 4 && near > 0) {
        const wide = Math.min(1, 0.3 + fall * 0.4);
        for (let i = puff(75 * (1 - smooth(2.6, 4, fall))); i > 0; i--) {
          const u = 0.5 + (Math.random() - 0.5) * wide, p = foot(u, -1 - Math.random() * 3), dx = -p.tz, dz = p.tx, low = Math.random(), push = 3 + (1 - low) * 9;
          this.dust.emit(p.x, low * high * (0.75 - fall * 0.13), p.z, dx * push + p.tx * (u - 0.5) * 9, 0.4 + Math.random() * 1.6, dz * push + p.tz * (u - 0.5) * 9, 4 + Math.random() * 4, 4.5 + Math.random() * 3.5, 0.42);
        }
        for (let i = 0; i < 3; i++) {
          const p = foot(0.5 + (Math.random() - 0.5) * wide, 1.5 + Math.random() * 2), r = 2 + Math.random() * 5, from = { x: p.x, y: 0.2, z: p.z, wide: 3, ox: -p.tz * r, oz: p.tx * r, up: 9, loose: 2.5 };
          this.spray.jet({ ...from, kind: DROP, count: seconds * 2600, size: 0.07, life: 2.3 }); this.spray.jet({ ...from, kind: SHEET, count: seconds * 60, up: 7, size: 0.8, life: 1 }); this.spray.jet({ ...from, kind: MIST, count: seconds * 14, up: 4, size: 1.6, life: 3 });
        }
      }

      const { front, rest, cells, cell } = part, gone = fall > 5.2, at = front.geometry.attributes.position!; front.visible = !gone;
      if (!gone && (fall > 0 || before > -1.5)) {
        const to = at.array as Float32Array;
        for (let c = 0; c < cell.length; c++) {
          const o = cells[cell[c]!]!, w = Math.max(0, fall - o.late), down = 4.4 * w * w, out = o.out * w, a = o.turn * Math.min(1.2, w * w * 0.5), ca = Math.cos(a), sa = Math.sin(a), dx = -mid.tz, dz = mid.tx;
          for (let v = c * 9; v < c * 9 + 9; v += 3) {
            // Each piece tips over towards the water over its back edge, so nothing rises.
            const x = rest[v]! - o.x, y = rest[v + 1]! - o.y, z = rest[v + 2]! - o.z, r = x * dx + z * dz, r2 = r * ca + y * sa, y2 = y * ca - (r + 3.6) * sa;
            to[v] = rest[v]! + (r2 - r + out) * dx + mid.tx * o.aside * w; to[v + 1] = o.y + y2 - down; to[v + 2] = rest[v + 2]! + (r2 - r + out) * dz + mid.tz * o.aside * w;
          }
        }
        at.needsUpdate = true;
      }

      part.ice.visible = part.mound.visible = fall > 0;
      // Once all has come to rest the last positions stay.
      if (fall > 0 && !(before > 26 && t > 26)) {
        part.chunks.forEach((c, i) => {
          const w = Math.max(0, fall - c.late), air = Math.sqrt(Math.max(0.05, c.y0 - c.y1) / 4.4), f = Math.min(1, w / air), wet = Math.max(0, w - air), mesh = c.wet ? part.ice : part.mound;
          let x = c.x0 + (c.x1 - c.x0) * f, y = c.y0 - (c.y0 - c.y1) * f * f, z = c.z0 + (c.z1 - c.z0) * f, big = c.wet ? 1 : c.end, spin = f * 2.2;
          if (c.wet && wet > 0) {
            // It goes under, comes up again and drifts away while it falls apart.
            const go = 1 - Math.exp(-wet * 0.16), melt = 1 - Math.exp(-wet * 0.5); x += (c.x2 - x) * go; z += (c.z2 - z) * go; big = 1 + (c.end - 1) * melt;
            y -= 2.2 * Math.exp(-wet * 1.4) * Math.sin(Math.min(1.57, wet * 5)) * Math.cos(wet * 2.6); spin += Math.sin(wet * 1.4 + i) * 0.3 * Math.exp(-wet * 0.2);
          }
          this.e.set(c.turn.x * (c.wet ? 0.1 : 1) + spin, c.turn.y, c.turn.z * (c.wet ? 0.1 : 1) + spin * 0.4); this.k.copy(c.size).multiplyScalar(w > 0 ? Math.max(0.05, big) : 0.001);
          mesh.setMatrixAt(c.wet ? i - 80 : i, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e), this.k));
        });
        part.ice.instanceMatrix.needsUpdate = part.mound.instanceMatrix.needsUpdate = true;
      }
    });
    this.dust.update(seconds, height);
  }
}
