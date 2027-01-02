/** The river that falls down the wall: white water over the rock where the survey has it, and its spray. */
import { BufferAttribute, BufferGeometry, Group, Mesh, type Vector3 } from 'three';
import { attribute, float, max, mix, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { Powder } from '../../../../arctic-engine/effects/powder.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { EDGE, type Stage } from '../sim/stage.ts';

/** Metres between two rows of the water, points across it, and metres on both sides that it keeps wet and free of snow. Closer to the road than `GONE` metres it runs under it, in a pipe, where there is no bridge. */
const STEP = 1.5, ACROSS = 21, WET = 4.5, GONE = EDGE + 3;
type Spot = { x: number; y: number; z: number };
export class Waterfall {
  readonly root = new Group(); private readonly time = uniform(0); /** Where the water breaks up: in front of the bridge and below it. */ private readonly spray: readonly Spot[];
  constructor({ hills, bed, bridges, road }: Stage) {
    const river = hills!.river!, many = Math.floor(((river.length - 1) * 10) / STEP), at = new Float32Array((many + 1) * ACROSS * 3), flow = new Float32Array((many + 1) * ACROSS * 3), index: number[] = [], rows: Spot[] = [];
    const point = (d: number) => { const u = Math.max(0, Math.min(river.length - 1.001, d / 10)), k = Math.floor(u), f = u - k, p = river[k]!, q = river[k + 1]!; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f] as const; };
    for (let n = 0; n <= many; n++) {
      const d = n * STEP; let x = 0, z = 0; for (let k = -2; k <= 2; k++) { const p = point(d + k * 4); x += p[0] / 5; z += p[1] / 5; }
      const a = point(d - 9), b = point(d + 9), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, drop = Math.max(0, bed.height(a[0], a[1]) - bed.height(b[0], b[1])) / l, half = bridges.length ? /* Stigfossen after photographs: a fan where it falls free, narrow where it gathers again. */ 3.4 + 1.1 * Math.sin(d * 0.055) + Math.min(7, Math.max(0, drop - 0.35) * 6) : 4.2 + 1.8 * Math.sin(d * 0.021) + Math.min(2.4, drop * 2);
      rows.push({ x, y: bed.height(x, z), z });
      for (let k = 0; k < ACROSS; k++) { const v = ((k / (ACROSS - 1)) * 2 - 1) * (1 + WET / half), px = x - tz * v * half, pz = z + tx * v * half, land = bed.height(px, pz) + 0.14, o = (n * ACROSS + k) * 3; at[o] = px; at[o + 1] = Math.abs(v) > 1 ? land : Math.min(land + 0.5 * (1 - v * v), Math.max(rows[n]!.y + 0.9, land - 1.5)); at[o + 2] = pz; flow[o] = Math.abs(v) > 1 ? v * (1 + Math.max(0, Math.abs(land - rows[n]!.y) - 3) * 0.08) : v; flow[o + 1] = d; flow[o + 2] = Math.min(1, drop * 1.3); if (!bridges.length && road.locate(px, pz).far < GONE) flow[o] = 9; }
    }
    for (let n = 0; n < many; n++) for (let k = 0; k < ACROSS - 1; k++) { const a = n * ACROSS + k; index.push(a, a + 1, a + ACROSS, a + 1, a + ACROSS + 1, a + ACROSS); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('flow', new BufferAttribute(flow, 3)); g.setIndex(index); g.computeVertexNormals(); const up = g.attributes.normal!; if (up.getY(Math.floor(up.count / 2)) < 0) { for (let n = 0; n < up.count * 3; n++) up.array[n] = -up.array[n]!; for (let n = 0; n < index.length; n += 3) [index[n], index[n + 1]] = [index[n + 1]!, index[n]!]; g.setIndex(index); }
    const m = new MeshStandardNodeMaterial({ metalness: 0, transparent: true, depthWrite: false }), f = attribute('flow', 'vec3') as unknown as Node<'vec3'>, map = clouds(), wide = f.x.mul(4.5), fast = this.time.mul(5.5);
    // Long threads that run down, and clots that run with them.
    const threads = texture(map, vec2(wide.mul(0.33), f.y.sub(fast).mul(0.028))).z, clots = texture(map, vec2(wide.mul(0.16).add(0.4), f.y.sub(fast.mul(1.25)).mul(0.07))).z, fine = texture(map, vec2(wide.mul(0.9), f.y.sub(fast.mul(1.1)).mul(0.11))).z, banks = texture(map, vec2(f.x.mul(0.2), f.y.mul(0.045))).z, stone = texture(map, vec2(wide.mul(0.12), f.y.mul(0.05))).z;
    const broken = threads.mul(0.5).add(clots.mul(0.3)).add(fine.mul(0.2)), white = smoothstep(0.38, 0.6, broken.add(f.z.mul(0.24))), water = smoothstep(1.05, 0.75, f.x.abs().add(banks.sub(0.5).mul(1)).add(fine.sub(0.5).mul(0.3)));
    // Beside it the rock is wet and black, with ice where the spray freezes.
    const ragged = smoothstep(1, 0.8, f.x.abs().sub(1).add(stone.sub(0.5).mul(1.6)).add(banks.sub(0.5).mul(1.2))), frozen = smoothstep(0.56, 0.66, stone), beside = mix(vec3(0.022, 0.024, 0.027).mul(banks.add(0.6)), vec3(0.42, 0.56, 0.64), frozen.mul(0.85));
    m.colorNode = mix(beside, mix(vec3(0.03, 0.065, 0.07), vec3(0.8, 0.85, 0.88), white), water); m.roughnessNode = mix(float(0.3), mix(float(0.16), float(0.75), white), water); m.opacityNode = max(water.mul(0.97), ragged.mul(0.95)); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
    const sheet = new Mesh(g, m); sheet.name = 'waterfall'; sheet.receiveShadow = true; sheet.renderOrder = 3; this.root.add(sheet);
    const bridge = bridges[0];
    if (bridge) { const c = road.pointAt((bridge[0] + bridge[1]) / 2), near = rows.reduce((a, b, n) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(rows[a]!.x - c.x, rows[a]!.z - c.z) ? n : a), 0); const up = rows.slice(0, near).map((p, n) => ({ p, fall: p.y - rows[Math.min(near, n + 16)]!.y, n })).reduce((a, b) => (b.fall > a.fall ? b : a)); this.spray = [...[-26, -14, 8, 24].map((d) => rows[Math.max(0, Math.min(many, near + Math.round(d / STEP)))]!), /* And at the foot of the highest leap. */ rows[Math.min(near, up.n + 20)]!]; }
    // Without a bridge: at the foot of its five steepest places, apart from each other.
    else { const far = Math.round(12 / STEP), falls = rows.slice(far).map((p, n) => ({ p, n, drop: rows[n]!.y - p.y })).sort((a, b) => b.drop - a.drop), own: typeof falls = []; for (const f of falls) if (own.length < 5 && own.every((o) => Math.abs(o.n - f.n) > 2 * far)) own.push(f); this.spray = own.map((f) => f.p); }
  }
  update(time: number, seconds: number, eye: Vector3, powder: Powder) {
    this.time.value = time % 2000; if (!seconds) return;
    this.spray.forEach((p, n) => { if (Math.hypot(p.x - eye.x, p.z - eye.z) < 260) powder.emit(50 + n, { kind: 'powder', count: seconds * 70, x: p.x, y: p.y + 1, z: p.z, vx: 0.6, vy: 2.2, vz: -1.2, wide: 3, wild: 1.6, size: 0.9, life: 2.6 }); });
  }
}
