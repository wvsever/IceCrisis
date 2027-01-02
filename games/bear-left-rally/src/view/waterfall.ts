/** The river that falls down the wall: white water over the rock where the survey has it, and its spray. */
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { attribute, float, max, mix, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { Powder } from '../../../../arctic-engine/effects/powder.ts';
import { boulder, rockSurface } from '../../../../arctic-engine/land/rocks.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { EDGE, type Stage } from '../sim/stage.ts';

/** Metres between two rows of the water, points across it, and metres on both sides that it keeps wet and free of snow. Closer to the road than `GONE` metres it runs under it, in a pipe, where there is no bridge. */
const STEP = 1.5, ACROSS = 21, WET = 4.5, /* The same at Stigfossen, where photographs show the rock dark far beside the water. */ BLACK = 9, GONE = EDGE + 3;
type Spot = { x: number; y: number; z: number };
const chance = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Wet blocks as large as a car that lie in the water where it does not fall too steeply, and part it. Where each lies is invented. */
function boulders(rows: readonly (Spot & { half: number; drop: number; tx: number; tz: number })[]) {
  const wet = new MeshStandardNodeMaterial({ metalness: 0 }); Object.assign(wet, rockSurface({ snow: float(0), rough: float(0.45), bands: float(0.5), deep: vec3(0.05, 0.051, 0.053), light: vec3(0.17, 0.17, 0.168) })); const spots = rows.filter((p, n) => p.drop > 0.12 && p.drop < 1.15 && chance(n, 5) < 0.17), o = new InstancedMesh(boulder(23, 0.08), wet, Math.max(1, spots.length));
  spots.forEach((p, n) => { const v = (chance(n, 6) * 2 - 1) * 0.85, r = 0.7 + 1.5 * chance(n, 7) ** 2; o.setMatrixAt(n, new Matrix4().compose(new Vector3(p.x - p.tz * v * p.half, p.y + r * 0.12, p.z + p.tx * v * p.half), new Quaternion().setFromAxisAngle(new Vector3(chance(n, 8) - 0.5, 1, chance(n, 9) - 0.5).normalize(), chance(n, 10) * 6.3), new Vector3(r * 1.1, r, r * 0.9))); });
  o.count = spots.length; o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); return o;
}
export class Waterfall {
  readonly root = new Group(); private readonly time = uniform(0); /** Where the water breaks up: in front of the bridge and below it. */ private readonly spray: readonly Spot[];
  constructor({ hills, bed, bridges, road }: Stage) {
    const river = hills!.river!, many = Math.floor(((river.length - 1) * 10) / STEP), at = new Float32Array((many + 1) * ACROSS * 3), flow = new Float32Array((many + 1) * ACROSS * 3), metres = new Float32Array((many + 1) * ACROSS), index: number[] = [], rows: (Spot & { half: number; drop: number; tx: number; tz: number })[] = [];
    const point = (d: number) => { const u = Math.max(0, Math.min(river.length - 1.001, d / 10)), k = Math.floor(u), f = u - k, p = river[k]!, q = river[k + 1]!; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f] as const; };
    for (let n = 0; n <= many; n++) {
      const d = n * STEP; let x = 0, z = 0; for (let k = -2; k <= 2; k++) { const p = point(d + k * 4); x += p[0] / 5; z += p[1] / 5; }
      const a = point(d - 9), b = point(d + 9), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, drop = Math.max(0, bed.height(a[0], a[1]) - bed.height(b[0], b[1])) / l, half = bridges.length ? /* Stigfossen after photographs: a fan where it falls free, narrow where it gathers again. */ 3.4 + 1.1 * Math.sin(d * 0.055) + Math.min(7, Math.max(0, drop - 0.35) * 6) : 4.2 + 1.8 * Math.sin(d * 0.021) + Math.min(2.4, drop * 2);
      rows.push({ x, y: bed.height(x, z), z, half, drop, tx, tz });
      for (let k = 0; k < ACROSS; k++) { const v = ((k / (ACROSS - 1)) * 2 - 1) * (1 + (bridges.length ? BLACK : WET) / half), px = x - tz * v * half, pz = z + tx * v * half, land = bed.height(px, pz) + 0.14, o = (n * ACROSS + k) * 3; at[o] = px; at[o + 1] = Math.abs(v) > 1 ? land : Math.min(land + 0.5 * (1 - v * v), Math.max(rows[n]!.y + 0.9, land - 1.5)); at[o + 2] = pz; flow[o] = Math.abs(v) > 1 ? v * (1 + Math.max(0, Math.abs(land - rows[n]!.y) - 3) * 0.08) : v; metres[n * ACROSS + k] = v * half; flow[o + 1] = d; flow[o + 2] = Math.min(1, drop * 1.3); if (!bridges.length && road.locate(px, pz).far < GONE) flow[o] = 9; }
    }
    for (let n = 0; n < many; n++) for (let k = 0; k < ACROSS - 1; k++) { const a = n * ACROSS + k; index.push(a, a + 1, a + ACROSS, a + 1, a + ACROSS + 1, a + ACROSS); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('flow', new BufferAttribute(flow, 3)); g.setAttribute('metres', new BufferAttribute(metres, 1)); g.setIndex(index); g.computeVertexNormals(); const up = g.attributes.normal!; if (up.getY(Math.floor(up.count / 2)) < 0) { for (let n = 0; n < up.count * 3; n++) up.array[n] = -up.array[n]!; for (let n = 0; n < index.length; n += 3) [index[n], index[n + 1]] = [index[n + 1]!, index[n]!]; g.setIndex(index); }
    const m = new MeshStandardNodeMaterial({ metalness: 0, transparent: true, depthWrite: false }), f = attribute('flow', 'vec3') as unknown as Node<'vec3'>, map = clouds(), wide = f.x.mul(4.5), fast = this.time.mul(5.5);
    // Long threads that run down, and clots that run with them.
    const threads = texture(map, vec2(wide.mul(0.33), f.y.sub(fast).mul(0.028))).z, clots = texture(map, vec2(wide.mul(0.16).add(0.4), f.y.sub(fast.mul(1.25)).mul(0.07))).z, fine = texture(map, vec2(wide.mul(0.9), f.y.sub(fast.mul(1.1)).mul(0.11))).z, banks = texture(map, vec2(f.x.mul(0.2), f.y.mul(0.045))).z, stone = texture(map, vec2(wide.mul(0.12), f.y.mul(0.05))).z;
    const broken = threads.mul(0.5).add(clots.mul(0.3)).add(fine.mul(0.2)), white = smoothstep(0.38, 0.6, broken.add(f.z.mul(0.24))), water = smoothstep(1.05, 0.75, f.x.abs().add(banks.sub(0.5).mul(1)).add(fine.sub(0.5).mul(0.3)));
    // Beside it the rock is wet and black, with ice where the spray freezes.
    const ragged = smoothstep(1, 0.8, f.x.abs().sub(1).add(stone.sub(0.5).mul(1.6)).add(banks.sub(0.5).mul(1.2))), frozen = smoothstep(0.56, 0.66, stone), beside = mix(vec3(0.022, 0.024, 0.027).mul(banks.add(0.6)), vec3(0.42, 0.56, 0.64), frozen.mul(0.85));
    m.colorNode = mix(beside, mix(vec3(0.03, 0.065, 0.07), vec3(0.8, 0.85, 0.88), white), water); m.roughnessNode = mix(float(0.3), mix(float(0.16), float(0.75), white), water); m.opacityNode = max(water.mul(0.97), ragged.mul(0.95)); m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
    if (bridges.length) this.torn(m, f); // As the photographs show Stigfossen.
    const sheet = new Mesh(g, m); sheet.name = 'waterfall'; sheet.receiveShadow = true; sheet.renderOrder = 3; this.root.add(sheet);
    const bridge = bridges[0]; if (bridge) this.root.add(boulders(rows.filter((p) => road.locate(p.x, p.z).far > 13)));
    if (bridge) { const c = road.pointAt((bridge[0] + bridge[1]) / 2), near = rows.reduce((a, b, n) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(rows[a]!.x - c.x, rows[a]!.z - c.z) ? n : a), 0); const up = rows.slice(0, near).map((p, n) => ({ p, fall: p.y - rows[Math.min(near, n + 16)]!.y, n })).reduce((a, b) => (b.fall > a.fall ? b : a)); this.spray = [...[-26, -14, 8, 24].map((d) => rows[Math.max(0, Math.min(many, near + Math.round(d / STEP)))]!), /* And at the foot of the highest leap. */ rows[Math.min(near, up.n + 20)]!]; }
    // Without a bridge: at the foot of its five steepest places, apart from each other.
    else { const far = Math.round(12 / STEP), falls = rows.slice(far).map((p, n) => ({ p, n, drop: rows[n]!.y - p.y })).sort((a, b) => b.drop - a.drop), own: typeof falls = []; for (const f of falls) if (own.length < 5 && own.every((o) => Math.abs(o.n - f.n) > 2 * far)) own.push(f); this.spray = own.map((f) => f.p); }
  }
  /** Water that is torn into threads on the rock, white where it breaks and with wet dark rock between, and no clean edge: for a fall that one passes close by. */
  private torn(m: MeshStandardNodeMaterial, f: Node<'vec3'>) {
    const map = clouds(), x = attribute('metres', 'float') as unknown as Node<'float'>, d = f.y, run = this.time.mul(6.5), bent = texture(map, vec2(x.mul(0.03), d.mul(0.022))).z.sub(0.5), u = x.add(bent.mul(5));
    const wide = texture(map, vec2(u.mul(0.16), d.sub(run).mul(0.011))).z, threads = texture(map, vec2(u.mul(0.42).add(0.3), d.sub(run.mul(1.15)).mul(0.019))).z, fine = texture(map, vec2(u.mul(1.1).add(0.7), d.sub(run.mul(1.3)).mul(0.045))).z, clots = texture(map, vec2(u.mul(0.35), d.sub(run.mul(1.2)).mul(0.12))).z;
    // Ledges and knobs that stay where they are part the water.
    const knobs = texture(map, vec2(x.mul(0.085).add(0.2), d.mul(0.075))).z, ledges = texture(map, vec2(x.mul(0.022), d.mul(0.11).add(0.6))).z, rim = f.x.abs(), steep = smoothstep(0.1, 0.7, f.z);
    const much = float(0.78).sub(rim.pow(2).mul(0.62)).sub(smoothstep(0.52, 0.68, knobs).mul(0.55)).add(ledges.sub(0.5).mul(0.5)).add(threads.sub(0.5).mul(1.5)).add(fine.sub(0.5).mul(0.75)).add(wide.sub(0.5).mul(0.6)).toVar(), water = smoothstep(0.24, 0.46, much).mul(smoothstep(1.3, 1.05, rim)).toVar(), white = smoothstep(0.3, 0.85, much.add(clots.sub(0.5).mul(0.7)).add(steep.mul(0.22)).sub(0.1)).toVar();
    const stone = texture(map, positionWorld.zy.add(positionWorld.xy).mul(0.16)).z, grain = texture(map, positionWorld.zy.add(positionWorld.xy).mul(0.9)).z, off = x.abs().sub(x.abs().div(rim.max(0.05))).div(BLACK), wet = smoothstep(1.02, 0.82, off.mul(0.85).add(knobs.sub(0.5).mul(1.2)).add(fine.sub(0.5).mul(0.25)).add(ledges.sub(0.5).mul(0.6)).add(0.35)).toVar(), dark = vec3(0.075, 0.075, 0.076).mul(stone.mul(1.3).add(0.35)).mul(grain.mul(0.9).add(0.55));
    const pool = mix(vec3(0.05, 0.085, 0.09), vec3(0.3, 0.37, 0.4), steep), drawn = mix(pool, vec3(0.83, 0.87, 0.89), white).mul(fine.mul(0.3).add(0.84));
    m.colorNode = mix(dark, drawn, water); m.roughnessNode = mix(mix(float(0.42), float(0.28), grain), mix(float(0.2), float(0.8), white), water); m.opacityNode = max(water.mul(0.97), wet.mul(0.93));
  }
  update(time: number, seconds: number, eye: Vector3, powder: Powder) {
    this.time.value = time % 2000; if (!seconds) return;
    this.spray.forEach((p, n) => { if (Math.hypot(p.x - eye.x, p.z - eye.z) < 260) powder.emit(50 + n, { kind: 'powder', count: seconds * 70, x: p.x, y: p.y + 1, z: p.z, vx: 0.6, vy: 2.2, vz: -1.2, wide: 3, wild: 1.6, size: 0.9, life: 2.6 }); });
  }
}
