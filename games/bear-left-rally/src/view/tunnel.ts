/**
 * The tunnel of a stage and the cavern with its roundabout, on the numbers of its `Cavern`: the rock, its lamps, the floor, the signs, the mouths and the roof of land over it.
 * No light of the sky comes in here. So rock and floor do not ask the lights of the scene, but reckon in each point what the lamps give there; the car gets the same light from `World`.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Quaternion, Shape, ShapeGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3, type Material } from 'three';
import { abs, atan, attribute, cameraPosition, clamp, cos, dot, exp, float, Fn, fract, length, max, mix, normalize, normalWorld, positionWorld, pow, reflect, round, sin, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import type { Car } from '../../../../arctic-engine/sim/car.ts';
import type { Rgb } from '../../../../arctic-engine/sky/state.ts';
import type { Stage } from '../sim/stage.ts';
import { meet, type Cavern } from '../sim/cavern.ts';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>; type V4 = Node<'vec4'>;
const WHITE = [1, 0.95, 0.86] as const, COOL = [0.62, 0.78, 1] as const, WARM = [1, 0.72, 0.36] as const, BLUE = [0.035, 0.13, 1] as const;

/** Metres into the rock at a height `h`, below zero in the open. `far`: from the middle of the road, `arm` from that of the closed tunnel, `r` from that of the cavern, `dug` from the wall. */
function rock(c: Cavern, h: number, far: number, arm: number, r: number, dug: number, x: number, y: number, z: number) {
  const solid = -meet(-c.open(h, far, arm, r, dug), (r - c.pillar(h)) * 0.8, 2.4), rough = 0.2 + 0.5 * smooth(32, 20, r);
  return solid + rough * smooth(0, 2.5, h) * ((rolling(x * 0.32 + y * 0.21, z * 0.32 + y * 0.17, 91) - 0.5) * 1.5 + (rolling(x * 0.95 - y * 0.6, z * 0.95 + y * 0.7, 92) - 0.5) * 0.5);
}

/** Gathers triangles with what the lamps have to know about each point: metres to the right, along the tunnel and over the floor, how far it is a tunnel, and the way it runs. */
class Faces {
  private readonly at: number[] = []; private readonly normal: number[] = []; private readonly way: number[] = []; private readonly run: number[] = []; private readonly index: number[] = []; /** Metres behind the nearest kerb, whether it is that of an island, and metres from the middle of the tunnel: for the paint on a floor that was measured. */ private readonly foot: number[] = [];
  private readonly stage: Stage; constructor(stage: Stage) { this.stage = stage; }
  point(x: number, y: number, z: number, n: readonly [number, number, number], along?: { side: number; s: number; tx: number; tz: number; level: number }) {
    const c = this.stage.tunnel!.cavern, r = Math.hypot(x - c.x, z - c.z), arm = c.armOf(x, z), own = along ?? this.stage.road.locate(x, z), m = along || r > c.block + 10 ? null : c.measured?.middle(x, z), p = m ? { ...own, level: this.stage.level((own as { s: number }).s), /* Farther out the lines keep to the road, as they do outside the block. */ side: Math.sign((x - m.x) * -own.tz + (z - m.z) * own.tx) * m.far * smooth(60, 48, r) + own.side * smooth(48, 60, r) } : along ?? own, closed = !along && arm.along > 12 && arm.far < Math.abs(p.side);
    this.at.push(x, y, z); this.normal.push(...n); this.way.push(closed ? arm.side : p.side, closed ? arm.along + 1e4 : p.s, y - (along?.level ?? this.stage.level(p.s)), smooth(...c.fade, r)); this.run.push(closed ? c.arm.tx : p.tx, closed ? c.arm.tz : p.tz); if (c.measured) { const signed = closed ? arm.side : p.side, side = Math.abs(signed), inside = r < c.kerb.gone + 6; this.foot.push(along || !inside ? side - c.kerb.road : c.behindKerb(x, z, 1e3), !along && inside && c.measured.island(x, z) ? 1 : 0, /* With its sign, or the lines in the middle would break up between the points. */ r > 30.5 ? signed : 9); } return this.at.length / 3 - 1;
  }
  four(a: number, b: number, c: number, d: number) { this.index.push(a, b, c, a, c, d); }
  done() { const g = new BufferGeometry(); for (const [name, from, size] of [['position', this.at, 3], ['normal', this.normal, 3], ['way', this.way, 4], ['run', this.run, 2]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(from), size)); if (this.foot.length) g.setAttribute('foot', new BufferAttribute(new Float32Array(this.foot), 3)); g.setIndex(this.index); return g; }
}

/** The rock of the cavern and of where the tunnels run into it: one point in every cube through which its surface goes. */
function cavern(stage: Stage): BufferGeometry {
  const c = stage.tunnel!.cavern, BLOCK = c.block, CELL = 0.6, N = Math.round((2 * BLOCK) / CELL), H = 21, W = N + 1, LOW = -0.9, base = stage.level(stage.road.locate(c.x - c.r, c.z).s), all = new Float32Array(W * W * (H + 1)), key = (i: number, j: number, k: number) => (k * W + j) * W + i, x0 = c.x - BLOCK, z0 = c.z - BLOCK;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = x0 + i * CELL, z = z0 + j * CELL, { far, s } = stage.road.locate(x, z), arm = c.armOf(x, z).far, r = Math.hypot(x - c.x, z - c.z), floor = stage.level(s), dug = c.dugOf(x, z, far); for (let k = 0; k <= H; k++) { const y = base + LOW + k * CELL; all[key(i, j, k)] = rock(c, y - floor, far, arm, r, dug, x, y, z); } }
  const faces = new Faces(stage), made = new Int32Array(N * N * H).fill(-1), cell = (i: number, j: number, k: number) => (k * N + j) * N + i;
  for (let k = 0; k < H; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => all[key(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2))]!); let many = 0, px = 0, py = 0, pz = 0;
    for (const [a, b] of EDGES) if (v[a]! < 0 !== v[b]! < 0) { const u = v[a]! / (v[a]! - v[b]!); px += (a & 1) + ((b & 1) - (a & 1)) * u; pz += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * u; py += (a >> 2) + ((b >> 2) - (a >> 2)) * u; many++; }
    if (!many) continue; const d = (c: number) => v[c]!, nx = d(1) + d(3) + d(5) + d(7) - d(0) - d(2) - d(4) - d(6), nz = d(2) + d(3) + d(6) + d(7) - d(0) - d(1) - d(4) - d(5), ny = d(4) + d(5) + d(6) + d(7) - d(0) - d(1) - d(2) - d(3), l = Math.hypot(nx, ny, nz) || 1;
    made[cell(i, j, k)] = faces.point(x0 + (i + px / many) * CELL, base + LOW + (k + py / many) * CELL, z0 + (j + pz / many) * CELL, [-nx / l, -ny / l, -nz / l]);
  }
  // A face for every edge of the grid that goes through the surface, between the four cubes around it.
  for (let k = 1; k < H; k++) for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
    const v = all[key(i, j, k)]! < 0;
    for (const [other, a, b, c, d] of [[key(i + 1, j, k), [0, -1, -1], [0, 0, -1], [0, 0, 0], [0, -1, 0]], [key(i, j + 1, k), [-1, 0, -1], [-1, 0, 0], [0, 0, 0], [0, 0, -1]], [key(i, j, k + 1), [-1, -1, 0], [0, -1, 0], [0, 0, 0], [-1, 0, 0]]] as const) {
      if (v === all[other]! < 0) continue; const q = [a, b, c, d].map(([di, dj, dk]) => made[cell(i + di!, j + dj!, k + dk!)]!); if (q.some((n) => n < 0)) continue; faces.four(...((v ? q : q.reverse()) as [number, number, number, number]));
    }
  }
  return faces.done();
}
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
const inBlock = (c: Cavern, x: number, z: number, less = 0.9) => Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) < c.block - less;

/** How much higher than elsewhere the roof is at a place: where the real one rises to its high mouth. */
const liftOf = (stage: Stage, s: number) => { const { to, cavern: { rise, hood, vault } } = stage.tunnel!; return rise ? 1 + (hood.high / (vault.up + vault.r) - 1) * Math.max(0, Math.min(1, 1 - (to - s) / rise)) : 1; };
/** The tunnels outside the block, drawn along the road and along the closed tunnel, in lengths of which those out of sight cost nothing. */
function bores(stage: Stage, floor: boolean): BufferGeometry[] {
  const { road, level, tunnel } = stage, CAVE = tunnel!.cavern, { arm: ARM, bore: BORE, vault: VAULT, block: BLOCK } = CAVE, all: BufferGeometry[] = [], STEP = floor ? 2 : 1, WIDE = floor ? 8 : 26;
  const length = (rows: readonly number[], place: (s: number, side: number) => { x: number; z: number; tx: number; tz: number }, high: (s: number) => number, far: number) => {
    const faces = new Faces(stage); let last: number[] = [];
    for (const s of rows) {
      const y = high(s), p = place(s, 0), lift = far ? 1 : liftOf(stage, s), now = Array.from({ length: WIDE + 1 }, (_, k) => {
        if (floor) { const side = (k / WIDE - 0.5) * 2 * (BORE + 0.5), q = place(s, side); return faces.point(q.x, y, q.z, [0, 1, 0], { side, s: s + far, tx: p.tx, tz: p.tz, level: y }); }
        // From the floor on the left over the roof to the right.
        const a = -0.16 + (k / WIDE) * (Math.PI + 0.32), c = Math.cos(a), h = (VAULT.up + Math.sin(a) * VAULT.r) * (Math.sin(a) > 0 ? lift : 1) - (k === 0 || k === WIDE ? 0.8 : 0), first = place(s, -c * VAULT.r), rough = 0.2 * smooth(0, 2.5, h) * ((rolling(first.x * 0.32 + (y + h) * 0.21, first.z * 0.32 + (y + h) * 0.17, 91) - 0.5) * 1.5 + (rolling(first.x * 0.95 - (y + h) * 0.6, first.z * 0.95 + (y + h) * 0.7, 92) - 0.5) * 0.5);
        const r = VAULT.r - rough, side = -c * r, q = place(s, side), up = h - Math.sin(a) * rough; return faces.point(q.x, y + up, q.z, [(p.tz * -c), -Math.max(0, Math.sin(a)), (-p.tx * -c)], { side, s: s + far, tx: p.tx, tz: p.tz, level: y });
      });
      if (last.length) for (let k = 0; k < WIDE; k++) if (floor) faces.four(last[k]!, last[k + 1]!, now[k + 1]!, now[k]!); else faces.four(last[k]!, now[k]!, now[k + 1]!, last[k + 1]!);
      last = now;
    }
    const g = faces.done(); if (!floor) { const own = g.getAttribute('normal').clone(); g.computeVertexNormals(); const n = g.getAttribute('normal'); for (let k = 0; k < n.count; k++) if (n.getX(k) * own.getX(k) + n.getY(k) * own.getY(k) + n.getZ(k) * own.getZ(k) < 0) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k)); } all.push(g);
  };
  if (!tunnel) return all; let rows: number[] = []; const many = Math.ceil((tunnel.to - tunnel.from) / STEP), flush = () => { if (rows.length > 1) length(rows, (s, side) => road.pointAt(s, side), level, 0); rows = []; };
  for (let n = 0; n <= many; n++) { const s = tunnel.from + ((tunnel.to - tunnel.from) * n) / many, p = road.pointAt(s), /* A tunnel that leaves the block at a slant begins where its first side does. */ sides = CAVE.measured ? [-VAULT.r, VAULT.r].map((d) => road.pointAt(s, d)) : [p]; if (sides.every((q) => inBlock(CAVE, q.x, q.z))) { flush(); continue; } rows.push(s); if (rows.length > 60 / STEP) { const at = s; flush(); rows.push(at); } } flush();
  const out = Array.from({ length: 13 }, (_, n) => { const from = CAVE.measured ? (BLOCK - 1 - VAULT.r * Math.min(Math.abs(ARM.tx), Math.abs(ARM.tz))) / Math.max(Math.abs(ARM.tx), Math.abs(ARM.tz)) : BLOCK - 1; return from + (n / 12) * (ARM.long + 4 - from); }), y = stage.level(stage.road.locate(CAVE.x + CAVE.r, CAVE.z).s); length(out, (t, side) => ({ x: CAVE.x + ARM.tx * t - ARM.tz * side, z: CAVE.z + ARM.tz * t + ARM.tx * side, tx: ARM.tx, tz: ARM.tz }), () => y, 1e4);
  return all;
}
/** The floor within the block. */
function ground(stage: Stage): BufferGeometry {
  const { tunnel, road, level } = stage, c = tunnel!.cavern, /* Painted lines along kerbs that were measured need a finer floor. */ S = c.measured ? 0.5 : 1, faces = new Faces(stage), N = (2 * c.block) / S, points = new Map<number, number>(), x0 = c.x - c.block, z0 = c.z - c.block, point = (i: number, j: number) => { const k = j * (N + 1) + i, x = x0 + i * S, z = z0 + j * S; let p = points.get(k); if (p === undefined) points.set(k, p = faces.point(x, level(road.locate(x, z).s), z, [0, 1, 0])); return p; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (c.dugOf(x0 + (i + 0.5) * S, z0 + (j + 0.5) * S, road.locate(x0 + (i + 0.5) * S, z0 + (j + 0.5) * S).far) < 1.6) faces.four(point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j));
  return faces.done();
}

/** The stones of the kerbs, and what is paved behind them, on the heights that a wheel feels: from the line at the foot of a kerb straight away from the road, to the rock or to the pillar. */
function kerbs(stage: Stage): { stones: BufferGeometry; paving: BufferGeometry } {
  const { road, level, tunnel } = stage, CAVE = tunnel!.cavern, { kerb: KERB, behindKerb, kerbOf } = CAVE, STEP = 0.5, HALF = KERB.gone + 1, N = Math.round((2 * HALF) / STEP), farOf = (x: number, z: number) => road.locate(x, z).far, off = (x: number, z: number) => behindKerb(x, z, farOf(x, z));
  const x0 = CAVE.x - HALF, z0 = CAVE.z - HALF, field = new Float32Array((N + 1) * (N + 1)); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) field[j * (N + 1) + i] = off(x0 + i * STEP, z0 + j * STEP);
  const stones = new Faces(stage), paving = new Faces(stage), FACE = [0, 0.25, 0.5, 0.75, 1].map((u) => u * KERB.wide).concat(STONE), rays = new Map<number, { stones: number[]; paving: number[] }>();
  // One ray away from the road for each edge of the grid that the line crosses.
  const ray = (key: number, x: number, z: number) => {
    let got = rays.get(key); if (got) return got; const e = 0.03, slope = (x: number, z: number) => { const gx = off(x + e, z) - off(x - e, z), gz = off(x, z + e) - off(x, z - e), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l, l / (2 * e)] as const; };
    for (let k = 0; k < 3; k++) { const [gx, gz, l] = slope(x, z), d = off(x, z) / Math.max(0.3, l); x -= gx * d; z -= gz * d; }
    const [gx, gz, l] = slope(x, z), island = Math.hypot(x - CAVE.x, z - CAVE.z) < CAVE.round - 2, per = 1 / Math.max(0.5, l); let end = STONE + 0.2; while (end < (CAVE.measured ? 9 : 6) && (island ? Math.hypot(x + gx * end - CAVE.x, z + gz * end - CAVE.z) > CAVE.foot - 0.3 : tunnel!.dug(x + gx * end, z + gz * end) < 0.7)) end += 0.1;
    const point = (to: Faces, d: number, n: readonly [number, number, number]) => { const px = x + gx * d, pz = z + gz * d; return to.point(px, level(road.locate(px, pz).s) + kerbOf(px, pz, farOf(px, pz)) + 0.004, pz, n); };
    if (CAVE.measured && !island && CAVE.measured.island(x + gx * 0.1, z + gz * 0.1)) { /* On a small island the paving ends in its middle. */ let d = 0.1; while (d < 3 && off(x + gx * (d + 0.1), z + gz * (d + 0.1)) > off(x + gx * d, z + gz * d)) d += 0.1; end = Math.max(STONE + 0.05, d); }
    got = { stones: FACE.map((d, k) => { const u = Math.min(1, d / KERB.wide), steep = k === FACE.length - 1 ? 0 : (6 * u * (1 - u) * KERB.high) / KERB.wide, m = Math.hypot(steep, 1); return point(stones, d * (k === FACE.length - 1 ? 1 : per), [(-gx * steep) / m, 1 / m, (-gz * steep) / m]); }), paving: (CAVE.measured ? [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1] : [0, 0.5, 1]).map((u) => point(paving, STONE + (end - STONE) * u, [0, 1, 0])) };
    rays.set(key, got); return got;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([a, b]) => ({ x: x0 + (i + a) * STEP, z: z0 + (j + b) * STEP, v: field[(j + b) * (N + 1) + i + a]! })); if (Math.hypot(c[0]!.x - CAVE.x, c[0]!.z - CAVE.z) > KERB.gone) continue;
    // With the road on the left of each piece of the line.
    const ends = c.flatMap((p, k) => { const q = c[(k + 1) % 4]!; if (p.v < 0 === q.v < 0) return []; const u = p.v / (p.v - q.v), key = k % 2 ? (j * (N + 1) + i + (k === 1 ? 1 : 0)) * 2 + 1 : ((j + (k === 2 ? 1 : 0)) * (N + 1) + i) * 2; return [{ out: q.v >= 0, ray: () => ray(key, p.x + (q.x - p.x) * u, p.z + (q.z - p.z) * u) }]; });
    if (ends.length !== 2) continue; const a = ends.find((e) => e.out)!.ray(), b = ends.find((e) => !e.out)!.ray();
    for (const [to, p, q] of [[stones, a.stones, b.stones], [paving, a.paving, b.paving]] as const) for (let k = 0; k + 1 < p.length; k++) to.four(p[k]!, q[k]!, q[k + 1]!, p[k + 1]!);
  }
  return { stones: stones.done(), paving: paving.done() };
}
/** Metres from the foot of a kerb to the joint behind its stones. */ const STONE = 0.34;

/** What the car is for the floor and the walls: its place, the way it points, and how brightly its lamps shine. */
const CAR = { at: uniform(new Vector3(0, -1e4, 0)), way: uniform(new Vector2(0, 1)), lamps: uniform(1) };
const shared = (c: Cavern) => {
  const CAVE = c, LAMP = c.lamps, RING = c.lamps.ring, FOOT = c.lamps.foot, centre = vec2(CAVE.x, CAVE.z), rgb = (c: readonly number[]) => vec3(c[0]!, c[1]!, c[2]!);
  /** What the lamps give a surface that faces to `n`. */
  const lit = (n: V3, sky: V3, from: number, to: number) => Fn(() => {
    const way = attribute('way', 'vec4') as unknown as V4, run = attribute('run', 'vec2') as unknown as V2, p = positionWorld as unknown as V3, side = way.x, s = way.y, h = way.z, tunnel = way.w, flat = p.xz.sub(centre).toVar(), r = length(flat).max(0.01).toVar(), out = flat.div(r).toVar();
    const nearest = (ring: { r: number; up: number }) => vec3(out.x.mul(float(ring.r).sub(r)), float(ring.up).sub(h), out.y.mul(float(ring.r).sub(r)));
    // The row along the roof of the tunnel: the lamp that is nearest and the two beside it.
    const own = vec3(n.z.mul(run.x).sub(n.x.mul(run.y)), n.y, n.x.mul(run.x).add(n.z.mul(run.y))).toVar(), lamp = round(s.div(LAMP.every)).mul(LAMP.every); let row = float(0) as unknown as F;
    for (const k of [-1, 0, 1]) { const to = vec3(side.negate(), float(LAMP.up).sub(h), lamp.add(k * LAMP.every).sub(s)), d = dot(to, to).add(0.5); row = row.add(max(0, dot(own, to).div(d.sqrt())).mul(0.85).add(0.15).div(d.add(4)).mul(smoothstep(1.9, 1.1, float(k).add(lamp.sub(s).div(LAMP.every)).abs()))) as unknown as F; }
    const white = rgb(WHITE).mul(row.mul(1.9 * LAMP.every)).mul(tunnel);
    const a = nearest(RING).toVar(), da = length(a).add(0.5), cool = rgb(COOL).mul(max(0, dot(n, a.div(da))).mul(0.8).add(0.2)).mul(float(1.7).div(da.mul(da).mul(0.06).add(da)));
    const b = nearest(FOOT).toVar(), db = length(b).add(0.15), warm = rgb(WARM).mul(max(0, dot(n, b.div(db))).mul(0.75).add(0.25)).mul(float(4.2).div(db.mul(db).mul(0.55).add(0.8))).mul(smoothstep(14, 6, r));
    // The blue light comes from the floor at the walls and fills the whole roof.
    const patches = texture(clouds(), p.xz.mul(0.016).add(vec2(p.y.mul(0.011), 0))).z, blue = rgb(BLUE).mul(float(0.5).add(smoothstep(0.35, 0.75, patches).mul(0.9))).mul(mix(float(0.95), float(0.09), smoothstep(-0.4, 0.95, n.y))).mul(smoothstep(0, 3.5, h).mul(0.75).add(0.25)).mul(exp(max(0, r.sub(CAVE.r)).mul(-0.075))).mul(0.95);
    const day = sky.mul(exp(s.sub(from).min(float(to).sub(s)).max(0).mul(-0.16))).mul(smoothstep(45, 60, r));
    // The car: its lamps, and the dark under it.
    const q = p.sub(CAR.at).toVar(), ahead = q.x.mul(CAR.way.x).add(q.z.mul(CAR.way.y)), beside = q.x.mul(CAR.way.y).sub(q.z.mul(CAR.way.x)), dist = length(q).add(1), cone = smoothstep(0.86, 0.985, ahead.sub(1.2).div(dist)), beam = vec3(1, 0.93, 0.8).mul(cone).mul(CAR.lamps).mul(float(5).div(dist.add(7))).mul(max(0, dot(n, q.negate().div(dist))).mul(0.9).add(0.12));
    const under = smoothstep(0, 1, length(vec2(max(0, abs(ahead).sub(1.75)), max(0, abs(beside).sub(0.7)))).add(smoothstep(0.35, 1.3, h))).mul(0.85).add(0.15);
    return white.add(cool).add(warm).add(blue).add(day).mul(under).add(beam).add(vec3(0.004, 0.006, 0.01));
  })() as unknown as V3;
  return { lit, centre };
};

function rockMaterial(c: Cavern, sky: V3, from: number, to: number) {
  const m = new MeshBasicNodeMaterial({ side: DoubleSide }), { lit, centre } = shared(c), p = positionWorld as unknown as V3;
  const look = Fn(() => {
    const g = normalize(normalWorld as unknown as V3).toVar(), w = pow(abs(g), vec3(3)).toVar(), share = w.div(w.x.add(w.y).add(w.z)).toVar();
    const at = (k: number) => { const a = texture(clouds(), p.zy.mul(k)), b = texture(clouds(), p.xz.mul(k)), c = texture(clouds(), p.xy.mul(k)); return { soft: a.z.mul(share.x).add(b.z.mul(share.y)).add(c.z.mul(share.z)), bump: vec3(0, a.y.sub(0.5), a.x.sub(0.5)).mul(share.x).add(vec3(b.x.sub(0.5), 0, b.y.sub(0.5)).mul(share.y)).add(vec3(c.x.sub(0.5), c.y.sub(0.5), 0).mul(share.z)) }; };
    // Concrete sprayed on blasted rock: lumps a metre wide, and grains on them.
    const big = at(0.11), small = at(0.47), n = normalize(g.sub(big.bump.mul(1.5)).sub(small.bump.mul(0.9))) as unknown as V3, h = (attribute('way', 'vec4') as unknown as V4).z, cave = smoothstep(34, 20, length(p.xz.sub(centre)));
    const grey = mix(vec3(0.34, 0.335, 0.325), vec3(0.5, 0.5, 0.5), cave).mul(big.soft.mul(0.8).add(0.55)).mul(small.soft.mul(0.5).add(0.75)), damp = smoothstep(0.58, 0.72, texture(clouds(), vec2(p.x.add(p.z).mul(0.045), p.y.mul(0.01))).z).mul(0.45).oneMinus(), dirt = smoothstep(0, 1.3, h).mul(0.55).add(0.45);
    return grey.mul(damp).mul(dirt).mul(lit(n, sky, from, to));
  })();
  m.colorNode = look as unknown as typeof m.colorNode; return m;
}

/** Before the real roundabout: bars across the lane, which one hears, 60 m and more from the pillar, and the row of triangles at the edge of the ring. */
function measuredBars(side: F, s: F, r: F, entry: F, line: (v: F, half: number) => F): F {
  const bars = line(fract(s.div(1.9)).sub(0.5).mul(1.9) as unknown as F, 0.17).mul(smoothstep(60, 60.5, r)).mul(smoothstep(74, 73.5, r)).mul(line(side.sub(1.9) as unknown as F, 1.5)), deep = r.sub(20.6).toVar();
  return bars.add(step(0, deep).mul(step(deep, 1)).mul(smoothstep(0.02, -0.02, abs(fract(side.div(0.9)).sub(0.5)).sub(deep.oneMinus().mul(0.36)))).mul(line(side.sub(4) as unknown as F, 2.4))).mul(entry) as unknown as F;
}

function floorMaterial(c: Cavern, sky: V3, from: number, to: number) {
  const CAVE = c, LAMP = c.lamps, RING = c.lamps.ring, m = new MeshBasicNodeMaterial({ side: DoubleSide }), { lit, centre } = shared(c), p = positionWorld as unknown as V3;
  const look = Fn(() => {
    const way = attribute('way', 'vec4') as unknown as V4, run = attribute('run', 'vec2') as unknown as V2, side = way.x, s = way.y, flat = p.xz.sub(centre).toVar(), r = length(flat).toVar(), worn = texture(clouds(), p.xz.mul(0.07)).z, stones = texture(clouds(), p.xz.mul(1.31)).z.mul(0.5).add(texture(clouds(), p.xz.mul(2.37).add(worn)).z.mul(0.5)), chipped = smoothstep(0.25, 0.42, stones).mul(0.5).add(0.5);
    const line = (v: F, half: number) => smoothstep(half + 0.03, half - 0.03, abs(v)) as unknown as F, entry = step(s, (from + to) / 2).mul(step(s, 9e3)).mul(step(side, 0).oneMinus()), road = smoothstep(27, 28, r), lane = line(side.sub(1.65) as unknown as F, 1.25);
    const edges = line(side.abs().sub(3.4) as unknown as F, 0.07).mul(road), round = line(r.sub(18.9) as unknown as F, 0.1).mul(step(fract((flat.x.add(flat.y.mul(0.37))).mul(0.45)), 0.6)).add(line(r.sub(9.55) as unknown as F, 0.08));
    // Cross lines that come before the roundabout, and the row of triangles where one gives way.
    const bars = line(fract(s.div(1.9)).sub(0.5).mul(1.9) as unknown as F, 0.17).mul(smoothstep(29, 29.5, r)).mul(smoothstep(47, 46.5, r)).mul(entry).mul(lane), deep = r.sub(24.4).div(1).toVar(), teeth = step(0, deep).mul(step(deep, 1)).mul(smoothstep(0.02, -0.02, abs(fract(side.div(0.9)).sub(0.5)).sub(deep.oneMinus().mul(0.36)))).mul(entry).mul(line(side.sub(1.8) as unknown as F, 1.8));
    // Where the kerbs were measured the lines follow them: white along the walls, yellow around the islands, and a double one in the middle of each tunnel, from the tip of its island.
    const kerb = (c.measured ? attribute('foot', 'vec3') : vec3(0)) as unknown as V3, along = line(kerb.x.add(0.27) as unknown as F, 0.06), isle = step(0.5, kerb.y) as unknown as F;
    const paint = clamp((c.measured ? along.mul(isle.oneMinus()).add(measuredBars(side, s, r, entry as unknown as F, line)) : edges.add(round).add(bars).add(teeth)) as unknown as F, 0, 1).mul(chipped), yellow = (c.measured ? max(along.mul(isle), line(kerb.z.abs().sub(0.13) as unknown as F, 0.05)) : line(side.abs().sub(0.13) as unknown as F, 0.05).mul(road)).mul(chipped);
    const tar = vec3(0.068, 0.07, 0.073).mul(worn.mul(0.7).add(0.65)).mul(stones.mul(0.7).add(0.65)), paving = vec3(0.17, 0.17, 0.165).mul(stones.mul(0.5).add(0.7)), base = mix(mix(tar, paving, c.measured ? smoothstep(0.02, 0.1, kerb.x) : max(smoothstep(9.05, 8.95, r), smoothstep(4.15, 4.2, side.abs()).mul(road))), vec3(0.62), paint), albedo = mix(base, vec3(0.62, 0.37, 0.05), yellow);
    // The road is damp: the lamps lie in it as long streaks.
    const look = normalize(p.sub(cameraPosition)).toVar(), tilt = texture(clouds(), p.xz.mul(0.63)).xy.sub(0.5).mul(0.05).add(texture(clouds(), p.xz.mul(2.9)).xy.sub(0.5).mul(0.035)), up = normalize(vec3(tilt.x, 1, tilt.y)), back = reflect(look, up).toVar(), climb = back.y.max(0.02), shine = pow(look.y.negate().clamp(0, 1).oneMinus(), 5).mul(0.9).add(0.03);
    const t = float(LAMP.up).div(climb), over = back.x.mul(run.y).negate().add(back.z.mul(run.x)), on = back.x.mul(run.x).add(back.z.mul(run.y)), blur = t.mul(0.035).add(0.12), dx = side.add(over.mul(t)).div(blur.add(0.3)), ds = fract(s.add(on.mul(t)).div(LAMP.every).add(0.5)).sub(0.5).mul(LAMP.every).div(blur.mul(3.5).add(0.8));
    const row = exp(dx.mul(dx).negate()).mul(exp(ds.mul(ds).negate())).mul(float(1).div(blur.add(0.55))).mul(way.w).mul(smoothstep(190, 60, t)), tr = float(RING.up).div(climb), hit = length(flat.add(vec2(back.x, back.z).mul(tr))).sub(RING.r).div(tr.mul(0.05).add(0.25)), foot = length(flat.add(vec2(back.x, back.z).mul(r.sub(CAVE.foot).max(0).mul(0.9)))), ember = smoothstep(CAVE.foot + 2.5, CAVE.foot - 1, foot).mul(smoothstep(0.9, 0.15, back.y)).mul(way.w.oneMinus()), ring = exp(hit.mul(hit).negate()).mul(float(1.1).div(tr.mul(0.05).add(0.5)));
    const glow = vec3(1, 0.95, 0.86).mul(row.mul(3.2)).add(vec3(0.62, 0.78, 1).mul(ring.mul(1.5))).add(vec3(1, 0.68, 0.32).mul(ember.mul(1.1))).add(vec3(0.06, 0.13, 0.55).mul(0.13).mul(way.w.oneMinus())), damp = worn.mul(0.9).add(0.35).mul(paint.add(yellow).mul(0.6).clamp(0, 1).oneMinus());
    const n = vec3(0, 1, 0) as unknown as V3, q = p.sub(CAR.at), ahead = q.x.mul(CAR.way.x).add(q.z.mul(CAR.way.y)), beside = q.x.mul(CAR.way.y).sub(q.z.mul(CAR.way.x)), car = smoothstep(0, 0.9, length(vec2(max(0, abs(ahead).sub(1.9)), max(0, abs(beside).sub(0.75)))));
    return albedo.mul(lit(n, sky, from, to)).add(glow.mul(shine).mul(damp).mul(car));
  })();
  m.colorNode = look as unknown as typeof m.colorNode; return m;
}

/** Kerbs of pale granite, worn by tyres at the foot, in stones of a metre; or the slabs behind them. */
function stoneMaterial(c: Cavern, sky: V3, from: number, to: number, slabs: boolean) {
  const KERB = c.kerb, m = new MeshBasicNodeMaterial({ side: DoubleSide }), { lit, centre } = shared(c), p = positionWorld as unknown as V3;
  const look = Fn(() => {
    const way = attribute('way', 'vec4') as unknown as V4, flat = p.xz.sub(centre).toVar(), r = length(flat), n = normalize(normalWorld as unknown as V3).toVar(), up = vec3(n.x, abs(n.y), n.z) as unknown as V3, grain = texture(clouds(), p.xz.mul(1.9)).z.mul(0.5).add(texture(clouds(), p.xz.mul(0.13)).z.mul(0.5));
    // Around the pillar and along the wall the joints stand across the kerb; `way.y` counts metres along the road in the tunnels.
    const turn = atan(flat.y, flat.x).mul(mix(float(KERB.island), float(KERB.ring), step(c.round, r))), on = mix(turn, way.y, step(0.5, way.w)), joint = smoothstep(0.012, 0.03, abs(fract(on).sub(0.5))).mul(0.5).add(0.5);
    const stone = vec3(0.66, 0.66, 0.64).mul(grain.mul(0.5).add(0.72)).mul(joint).mul(smoothstep(0.1, 0.95, n.y.abs()).mul(0.35).add(0.65)), slab = vec3(0.19, 0.19, 0.185).mul(grain.mul(0.7).add(0.6));
    return (slabs ? slab : stone).mul(lit(up, sky, from, to));
  })();
  m.colorNode = look as unknown as typeof m.colorNode; return m;
}

/** A picture with words or a sign, drawn in code. */
function board(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) { const e = document.createElement('canvas'); e.width = width; e.height = height; const c = e.getContext('2d')!; draw(c); const t = new CanvasTexture(e); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; }
const glowing = (map: CanvasTexture, much: number) => { const m = new MeshBasicNodeMaterial({ transparent: true, alphaTest: 0.5 }); const t = texture(map) as unknown as V4; m.colorNode = t.rgb.mul(much) as unknown as typeof m.colorNode; m.opacityNode = t.a as unknown as typeof m.opacityNode; m.transparent = false; return m; };
const plain = (c: readonly number[], much = 1) => { const m = new MeshBasicNodeMaterial(); m.colorNode = vec3(c[0]! * much, c[1]! * much, c[2]! * much) as unknown as typeof m.colorNode; return m; };

/** The roof over what was dug out, in the shape that the land had there: one sees it from outside, over the mouths. */
function roof(stage: Stage): BufferGeometry {
  const { road, tunnel, level, over } = stage, { from, to, dug, cavern: CAVE } = tunnel!, { arm: ARM, bore: BORE } = CAVE, cells = new Set<number>(), key = (i: number, j: number) => (j + 4096) * 8192 + i + 4096, at: number[] = [], index: number[] = [], points = new Map<number, number>();
  const take = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), k = key(i, j); if (cells.has(k)) return; const { s } = road.locate(i + 0.5, j + 0.5); if ((s < from + 0.2 || s > to - 0.2) || dug(i + 0.5, j + 0.5) > 9) return; cells.add(k); };
  for (let s = from; s <= to; s += 0.7) for (let side = -15; side <= 15; side += 0.7) { const p = road.pointAt(s, side); take(p.x, p.z); } if (CAVE.measured) { const far = ARM.long + 12; for (let x = -far; x <= far; x++) for (let z = -far; z <= far; z++) if (CAVE.armOf(CAVE.x + x, CAVE.z + z).far < 30 || Math.hypot(x, z) < 72) take(CAVE.x + x, CAVE.z + z); } else for (let x = -36; x <= ARM.long + 12; x++) for (let z = -36; z <= 36; z++) take(CAVE.x + x, CAVE.z + z);
  const point = (i: number, j: number) => { const k = key(i, j); let n = points.get(k); if (n === undefined) { const { s, far } = road.locate(i, j), d = s <= from || s >= to ? far - BORE : dug(i, j), y = Math.max(over(i, j), level(s) + 8.4 + 6.5 * (liftOf(stage, s) - 1) - 0.9 * Math.max(0, d - 1) ** 1.35) - 0.7 * smooth(6.6, 8.6, d); n = at.length / 3; at.push(i, y, j); points.set(k, n); } return n; };
  for (const k of cells) { const i = (k % 8192) - 4096, j = Math.floor(k / 8192) - 4096, a = point(i, j), b = point(i, j + 1), c = point(i + 1, j + 1), d = point(i + 1, j); index.push(a, b, c, a, c, d); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

export class TunnelView {
  readonly root = new Group(); private readonly stage: Stage; private readonly lamps: number;
  /** Light that the car gets from the lamps: how much it lies under the roof, from all around, and from the two lamps that count most. */
  readonly car = { roofed: 0, around: new Vector3(), lamps: [{ at: new Vector3(), much: 0, colour: WHITE as readonly number[] }, { at: new Vector3(), much: 0, colour: WHITE as readonly number[] }] };
  /** `lamps`: how much the lamps of the car are needed outside. `light`: colour of the sky by day. */
  constructor(stage: Stage, lamps: number, light: Rgb) {
    this.stage = stage; this.lamps = lamps; const CAVE = stage.tunnel!.cavern, { arm: ARM, vault: VAULT, hood: HOOD, kerb: KERB, lamps: LAMP } = CAVE, { ring: RING } = LAMP, { root } = this, { road, level } = stage, { from, to } = stage.tunnel!, sky = uniform(new Vector3(...light).multiplyScalar(0.75)) as unknown as V3, show = (g: BufferGeometry, m: Material, shade = false) => { const o = new Mesh(g, m); o.castShadow = shade; o.matrixAutoUpdate = true; root.add(o); return o; };
    const wall = rockMaterial(CAVE, sky, from, to), floor = floorMaterial(CAVE, sky, from, to), base = level(road.locate(CAVE.x - CAVE.r, CAVE.z).s);
    show(cavern(stage), wall); show(ground(stage), floor); const { stones, paving } = kerbs(stage); show(stones, stoneMaterial(CAVE, sky, from, to, false)); show(paving, stoneMaterial(CAVE, sky, from, to, true)); for (const g of bores(stage, false)) show(g, wall, true); for (const g of bores(stage, true)) show(g, floor);
    // ---- The land over it ----
    const snow = new MeshStandardNodeMaterial({ roughness: 0.92, side: DoubleSide }), p = positionWorld as unknown as V3, patch = texture(clouds(), p.xz.mul(0.05)).z.mul(0.6).add(texture(clouds(), p.xz.mul(0.31)).z.mul(0.4)), steep = (normalWorld as unknown as V3).y.add(patch.sub(0.5).mul(0.55));
    /* Between real slopes it is bare where they are. */ snow.colorNode = mix((CAVE.measured ? vec3(0.2, 0.185, 0.17) : vec3(0.1, 0.098, 0.095)).mul(patch.add(0.4)), vec3(0.8, 0.84, 0.89), CAVE.measured ? smoothstep(0.68, 0.76, steep) : smoothstep(0.2, 0.34, steep)) as unknown as typeof snow.colorNode; const cover = show(roof(stage), snow, true); cover.receiveShadow = true;
    // ---- The mouths ----
    const concrete = new MeshStandardNodeMaterial({ roughness: 0.88 }); concrete.colorNode = vec3(0.36, 0.36, 0.35).mul(texture(clouds(), vec2(p.x.add(p.z).mul(0.12), p.y.mul(0.05))).z.mul(0.6).add(0.62)).mul(smoothstep(0.02, 0.05, fract(p.y.div(1.25)))  .mul(0.2).add(0.8)) as unknown as typeof concrete.colorNode;
    // The bare rock beside the portal at the bridge, with snow on its ledges.
    const cliff = new MeshStandardNodeMaterial({ roughness: 0.95 }), flat = vec2(p.x.add(p.z), p.y.mul(1.7)), lumps = texture(clouds(), flat.mul(0.045)).z.mul(0.55).add(texture(clouds(), flat.mul(0.19)).z.mul(0.3)).add(texture(clouds(), flat.mul(0.9)).z.mul(0.15)); /* Ledges lie nearly level, and their snow is thin. */ const ledges = texture(clouds(), vec2(flat.x.mul(0.03), p.y.add(flat.x.mul(0.12)).mul(0.24))).z.mul(0.75).add(lumps.mul(0.25)), cracks = texture(clouds(), vec2(flat.x.mul(0.34), p.y.mul(0.06))).z;
    cliff.colorNode = mix(vec3(0.2, 0.195, 0.185).mul(lumps.mul(0.9).add(0.45)).mul(smoothstep(0.3, 0.55, cracks).mul(0.45).add(0.55)), vec3(0.74, 0.78, 0.84), smoothstep(0.6, 0.7, ledges).mul(0.8)) as unknown as typeof cliff.colorNode;
    const white = new MeshStandardMaterial({ color: 0xe9eff5, roughness: 0.95 });
    for (const [s, way] of [[from, 1], [to, -1]] as const) {
      const q = road.pointAt(s), L = liftOf(stage, s), face = new Shape([new Vector2(-13.5, -4), new Vector2(13.5, -4), new Vector2(13.5, 6.4 * L), new Vector2(8, 9.3 * L), new Vector2(-8, 9.3 * L), new Vector2(-13.5, 6.4 * L)]), hole = new Path(); for (let k = 0; k <= 24; k++) { const a = -0.24 + (k / 24) * (Math.PI + 0.48), x = Math.cos(a) * (VAULT.r - 0.12), y = k === 0 || k === 24 ? -3.9 : (VAULT.up + Math.sin(a) * (VAULT.r - 0.12)) * (Math.sin(a) > 0 ? L : 1); if (k) hole.lineTo(x, y); else hole.moveTo(x, y); } face.holes.push(hole);
      const block = show(new ExtrudeGeometry(face, { depth: 2.1, bevelEnabled: false }).translate(0, 0, -0.7), way < 0 && stage.tunnel!.hood ? cliff : concrete, true), place = (o: Mesh) => { o.position.set(q.x, level(s), q.z); o.rotation.y = Math.atan2(q.tx * way, q.tz * way); o.receiveShadow = true; }; place(block);
      if (L === 1) for (const [x, y, long, turn] of [[0, 9.42, 16.4, 0], [10.75, 7.98, 6.3, -0.485], [-10.75, 7.98, 6.3, 0.485]] as const) { const cap = new BoxGeometry(long, 0.3, 2.3).rotateZ(turn).translate(x, y, 0.35); place(show(cap, white, true)); }
      if (way < 0 && stage.tunnel!.hood) continue;
      const name = board(1024, 192, (c) => { c.fillStyle = '#123a7a'; c.fillRect(0, 0, 1024, 192); c.strokeStyle = '#fff'; c.lineWidth = 8; c.strokeRect(14, 14, 996, 164); c.fillStyle = '#fff'; c.font = '600 104px sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText(`Vallavik  ${CAVE.measured ? 8350 : Math.round((to - from) / 10) * 10} m`, 512, 102); });
      const sign = new MeshStandardMaterial({ map: name, roughness: 0.5 }), o = show(new PlaneGeometry(6.4, 1.2).rotateY(Math.PI).translate(0, 7.85, -0.74), sign); place(o);
    }
    // The concrete before the mouth at the bridge: high, narrow towards the top, and its front leans back.
    const hoods: [s: number, way: number, size: Cavern['hood']][] = stage.tunnel!.hood ? [[to, 1, HOOD]] : []; if (stage.shut) hoods.push([road.length - 0.5, -1, { ...HOOD, deep: 11, top: 5, high: 15 }]);
    for (const [s, way, HOOD] of hoods) {
      const q = road.pointAt(s), bare = concrete.clone(); bare.side = DoubleSide; const at: number[] = [], four = (a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[]) => at.push(...a, ...b, ...c, ...a, ...c, ...d), T = HOOD.thick, MANY = 10;
      // At a height: the inside, the outside and the front of a wall.
      const row = (k: number) => { const h = -1.5 + ((HOOD.high + 1.5) * k) / MANY, u = Math.max(0, h) / HOOD.high; return { h, w: HOOD.narrow + (HOOD.wide - HOOD.narrow) * (1 - u) ** 1.25, z: HOOD.top + (HOOD.deep - HOOD.top) * (1 - u) ** 1.15 }; };
      for (const x of [-1, 1]) for (let k = 0; k < MANY; k++) { const a = row(k), b = row(k + 1), p = (r: typeof a, out: number, z: number) => [x * (r.w + out), r.h, z]; four(p(a, 0, 0.3), p(a, 0, a.z), p(b, 0, b.z), p(b, 0, 0.3)); four(p(a, 0, a.z), p(a, T, a.z), p(b, T, b.z), p(b, 0, b.z)); four(p(a, T, a.z), p(a, T, -3), p(b, T, -3), p(b, T, b.z)); }
      const { w, z, h } = row(MANY), W = w + T; four([-w, h, 0.3], [-w, h, z], [w, h, z], [w, h, 0.3]); four([-W, h, z], [W, h, z], [W, h + T, z - 0.3], [-W, h + T, z - 0.3]); four([-W, h + T, z - 0.3], [W, h + T, z - 0.3], [W, h + T, -3], [-W, h + T, -3]); for (const x of [-W, W]) four([x, h, z], [x, h, -3], [x, h + T, -3], [x, h + T, z - 0.3]); const back = row(5); if (!CAVE.rise) four([-back.w - T, 8.5, 0.35], [back.w + T, 8.5, 0.35], [W, h + T, 0.35], [-W, h + T, 0.35]);
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.computeVertexNormals(); const o = show(g, bare, true); o.receiveShadow = true; o.position.set(q.x, level(s), q.z); o.rotation.y = Math.atan2(q.tx * way, q.tz * way);
      if (way < 0) {
        // The next tunnel, which the game does not have: its mouth is dark, and a gate stands across the road.
        const night = plain([0.006, 0.007, 0.01]), red = plain([0.55, 0.04, 0.03], 0.8), pale = plain([0.6, 0.6, 0.58], 0.8), put = (g: BufferGeometry, m: Material) => { const o = show(g, m); o.position.set(q.x, level(s), q.z); o.rotation.y = Math.atan2(q.tx * way, q.tz * way); };
        const dark = [0, ...Array.from({ length: MANY + 1 }, (_, k) => k)].map((k, n) => { const a = row(k); return [a.w + T / 2, n ? a.h : -3] as const; }); put(new ShapeGeometry(new Shape([...dark.map(([x, y]) => new Vector2(x, y)), ...dark.reverse().map(([x, y]) => new Vector2(-x, y))])).translate(0, 0, 0.4), night); for (let n = 0; n < 10; n++) put(new BoxGeometry(1.4, 0.22, 0.08).translate((n - 4.5) * 1.4, 1, 1.5), n % 2 ? red : pale);
      }
    }
    // ---- The lamps ----
    const turnTo = (tx: number, tz: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(tx, tz)), one = new Vector3(1, 1, 1), row: Matrix4[] = [], tray: Matrix4[] = [];
    // Close to the cavern the row hangs over the middle of the tunnel, where the road of the stage already keeps to its lane.
    const over = (s: number) => { const q = road.pointAt(s), m = CAVE.measured?.middle(q.x, q.z); return m && m.far < 7 && Math.hypot(q.x - CAVE.x, q.z - CAVE.z) > 27 ? { ...q, x: m.x, z: m.z } : q; }, start = CAVE.measured ? 30 : LAMP.clear;
    for (let s = Math.ceil((from + 3) / LAMP.every) * LAMP.every; s < to - 2; s += LAMP.every) { const q = over(s); if (Math.hypot(q.x - CAVE.x, q.z - CAVE.z) < start) continue; row.push(new Matrix4().compose(new Vector3(q.x, level(s) + LAMP.up, q.z), turnTo(q.tx, q.tz), one)); }
    for (let s = from + 1; s < to - 1; s += 2.5) { const q = over(s); if (Math.hypot(q.x - CAVE.x, q.z - CAVE.z) > start - 1) tray.push(new Matrix4().compose(new Vector3(q.x, level(s) + LAMP.up + 0.13, q.z), turnTo(q.tx, q.tz), one)); }
    // From there, and along the closed tunnel, straight to the ring.
    const rows: (readonly [tx: number, tz: number, from: number, to: number])[] = [[ARM.tx, ARM.tz, CAVE.measured ? RING.r : LAMP.clear, ARM.long]]; if (CAVE.measured) for (const s of [from, to]) { let e = s; const way = s === from ? 1 : -1; while (Math.hypot(road.pointAt(e).x - CAVE.x, road.pointAt(e).z - CAVE.z) > 32) e += way; const q = over(e), l = Math.hypot(q.x - CAVE.x, q.z - CAVE.z); rows.push([(q.x - CAVE.x) / l, (q.z - CAVE.z) / l, RING.r, 31]); }
    for (const [tx, tz, a, b] of rows) { const at = (t: number, up: number) => new Vector3(CAVE.x + tx * t, base + up + /* It rises to the ring, which hangs higher. */ (CAVE.measured ? (RING.up - LAMP.up - 0.05) * smooth(26, RING.r, t) : 0), CAVE.z + tz * t); for (let t = a; t < b; t += 2.5) tray.push(new Matrix4().compose(at(t, LAMP.up + 0.13), turnTo(tx, tz), one)); for (let t = Math.ceil(a / LAMP.every) * LAMP.every; t < b; t += LAMP.every) row.push(new Matrix4().compose(at(t, LAMP.up), turnTo(tx, tz), one)); }
    const many = (g: BufferGeometry, m: Material, list: readonly Matrix4[]) => { const o = new InstancedMesh(g, m, list.length); list.forEach((l, n) => o.setMatrixAt(n, l)); o.computeBoundingSphere(); root.add(o); return o; }, dark = plain([0.012, 0.014, 0.02]), glass = plain(WHITE, 5), blue = plain([0.72, 0.85, 1], 3.6);
    many(new BoxGeometry(0.34, 0.1, 1.9), glass, row); many(new BoxGeometry(0.34, 0.05, 2.5), dark, tray);
    const middle = new Vector3(CAVE.x, base, CAVE.z), ring = Array.from({ length: RING.many }, (_, n) => { const a = ((n + 0.5) / RING.many) * Math.PI * 2, out = new Vector3(Math.cos(a), 0, Math.sin(a)); return { a, out }; });
    many(new BoxGeometry(1.55, 0.1, 0.26), blue, ring.map(({ a, out }) => new Matrix4().compose(middle.clone().addScaledVector(out, RING.r + 0.05).setY(base + RING.up), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2 - a), one)));
    many(new CylinderGeometry(0.018, 0.018, 3.2, 5).translate(0, 1.6, 0), dark, ring.filter((_, n) => n % 3 === 0).map(({ out }) => new Matrix4().makeTranslation(middle.x + out.x * RING.r, base + RING.up + 0.1, middle.z + out.z * RING.r)));
    for (const r of [RING.r - 0.22, RING.r + 0.26]) { const o = show(new TorusGeometry(r, 0.045, 6, 90).rotateX(Math.PI / 2), dark); o.position.copy(middle).setY(base + RING.up + 0.12); }
    // ---- The foot of the pillar ----
    const turned = (profile: readonly (readonly [number, number])[], m: Material) => { const o = show(new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 72), m); o.position.copy(middle).setY(base + (CAVE.measured ? CAVE.kerbOf(CAVE.x + CAVE.foot, CAVE.z, 1e3) : KERB.high)); return o; }, band = plain([0.03, 0.026, 0.022]); (band as MeshBasicNodeMaterial).side = DoubleSide;
    const panel = new MeshBasicNodeMaterial({ side: DoubleSide }), round = positionWorld.xz.sub(vec2(CAVE.x, CAVE.z)), turnOf = (k: number) => { const a = round.normalize(); return sin(a.x.mul(k)).add(cos(a.y.mul(k * 1.3))); }; panel.colorNode = vec3(1, 0.68, 0.3).mul(texture(clouds(), vec2(turnOf(2.1), positionWorld.y.mul(0.2))).z.mul(0.9).add(0.45)).mul(0.9) as unknown as typeof panel.colorNode;
    turned([[CAVE.foot, 0], [CAVE.foot, 0.55]], panel); turned([[CAVE.foot + 0.05, 0.52], [CAVE.foot + 0.05, 0.98], [CAVE.foot - 0.22, 0.98], [CAVE.foot - 0.22, 0]], band);
    // ---- Signs, and the barriers before the closed tunnel ----
    let e = from; while (e < to) { const q = road.pointAt(e); if (Math.hypot(q.x - CAVE.x, q.z - CAVE.z) < 36) break; e++; }
    const at = (s: number, side: number, up: number, o: Mesh) => { const q = road.pointAt(s, side); o.position.set(q.x, level(s) + up, q.z); o.rotation.y = Math.atan2(-q.tx, -q.tz); return o; };
    const words = board(1024, 440, (c) => { c.fillStyle = '#f3b21a'; c.fillRect(0, 0, 1024, 440); c.strokeStyle = '#111'; c.lineWidth = 10; c.strokeRect(14, 14, 996, 412); c.fillStyle = '#111'; c.font = '600 150px sans-serif'; c.textBaseline = 'middle'; if (CAVE.measured) { c.fillText('←  13  Odda', 70, 130); c.fillText('↑  13  Voss', 70, 310); return; } c.fillText('←  Bergen', 70, 130); c.fillText('↑  Odda', 70, 310); c.strokeStyle = '#c11'; c.lineWidth = 26; c.beginPath(); c.moveTo(60, 370); c.lineTo(660, 250); c.stroke(); });
    at(e - 2, 0.6, 4.75, show(new PlaneGeometry(3.7, 1.6), glowing(words, 0.8))); at(e - 2.06, 0.6, 4.75, show(new PlaneGeometry(3.8, 1.7), dark)).rotateY(Math.PI); for (const x of [-0.7, 1.9]) at(e - 2, x, 6, show(new CylinderGeometry(0.03, 0.03, 1, 6), dark));
    const sign = (draw: (c: CanvasRenderingContext2D) => void) => glowing(board(256, 256, draw), 0.75), disc = (c: CanvasRenderingContext2D) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill(); c.fillStyle = '#1450b4'; c.beginPath(); c.arc(128, 128, 116, 0, 7); c.fill(); c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 20; };
    const arrow = (c: CanvasRenderingContext2D, x: number, y: number, a: number) => { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(34, 0); c.lineTo(-10, -30); c.lineTo(-10, 30); c.fill(); c.restore(); };
    const yields = sign((c) => { c.fillStyle = '#d01818'; c.beginPath(); c.moveTo(4, 18); c.lineTo(252, 18); c.lineTo(128, 236); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(58, 50); c.lineTo(198, 50); c.lineTo(128, 174); c.fill(); }), turns = sign((c) => { disc(c); for (let k = 0; k < 3; k++) { const a = (k * Math.PI * 2) / 3; c.beginPath(); c.arc(128, 128, 62, a + 0.5, a + 1.85); c.stroke(); arrow(c, 128 + Math.cos(a + 0.35) * 62, 128 + Math.sin(a + 0.35) * 62, a + 0.35 - Math.PI / 2); } }), keep = sign((c) => { disc(c); c.beginPath(); c.moveTo(70, 70); c.lineTo(160, 160); c.stroke(); arrow(c, 172, 172, Math.PI / 4); });
    const striped = glowing(board(64, 256, (c) => { c.fillStyle = '#f5b800'; c.fillRect(0, 0, 64, 256); c.fillStyle = '#111'; for (let y = -64; y < 256; y += 64) { c.beginPath(); c.moveTo(0, y); c.lineTo(64, y + 64); c.lineTo(64, y + 96); c.lineTo(0, y + 32); c.fill(); } }), 0.6);
    const posts = stage.solid.all.filter((b) => b.kind === 'wall' && b.r === 0.12); posts.forEach((b, n) => { const post = (up: number, r: number, m: Material, lift = 0.02) => { const o = show(new CircleGeometry(r, 32), m), q = road.pointAt(b.s); o.position.set(b.x - q.tx * (0.08 + lift), level(b.s) + up, b.z - q.tz * (0.08 + lift)); o.rotation.y = Math.atan2(-q.tx, -q.tz); }, stand = show(new CylinderGeometry(0.045, 0.045, n ? 3 : 1.9, 8).translate(0, n ? 1.5 : 0.95, 0), dark); stand.position.set(b.x, stage.ground.height(b.x, b.z), b.z); if (n) { post(2.72, 0.46, yields); post(1.95, 0.36, turns); } else { post(1.72, 0.36, keep); const q = road.pointAt(b.s), o = show(new PlaneGeometry(0.3, 1.15), striped); o.position.set(b.x - q.tx * 0.1, level(b.s) + 0.72, b.z - q.tz * 0.1); o.rotation.y = Math.atan2(-q.tx, -q.tz); } });
    const red = plain([0.5, 0.03, 0.02], 0.55), pale = plain([0.5, 0.52, 0.6], 0.75), block = new BoxGeometry(0.55, 0.85, 1.45).translate(0, 0.43, 0), list = Array.from({ length: 8 }, (_, n) => new Matrix4().compose(new Vector3(CAVE.x + ARM.tx * ARM.bar - ARM.tz * (n - 3.5) * 1.55, base, CAVE.z + ARM.tz * ARM.bar + ARM.tx * (n - 3.5) * 1.55), turnTo(-ARM.tz, ARM.tx), one));
    many(block, red, list.filter((_, n) => n % 2 === 0)); many(block, pale, list.filter((_, n) => n % 2 === 1));
    const end = show(new PlaneGeometry(14, 9), dark); end.position.set(CAVE.x + ARM.tx * (ARM.long + 2), base + 3.5, CAVE.z + ARM.tz * (ARM.long + 2)); end.rotation.y = Math.atan2(-ARM.tx, -ARM.tz);
  }
  /** Once for each picture: what the lamps do to the car, and the car to the floor. */
  update(car: Car) {
    const { road, tunnel, level } = this.stage, { from, to, dug, cavern: CAVE } = tunnel!, { lamps: LAMP } = CAVE, { ring: RING, foot: FOOT } = LAMP, { s } = road.locate(car.x, car.z), own = this.car, r = Math.hypot(car.x - CAVE.x, car.z - CAVE.z), cave = smooth(30, 20, r), y = level(s);
    own.roofed = dug(car.x, car.z) < 2 ? smooth(-1, 9, Math.min(s - from, to - s)) : 0; CAR.at.value.set(car.x, car.y, car.z); CAR.way.value.set(Math.sin(car.yaw), Math.cos(car.yaw)); CAR.lamps.value = 0.25 + 0.75 * Math.max(this.lamps, own.roofed);
    own.around.set(0.3 * (1 - cave) + 0.07 * cave, 0.29 * (1 - cave) + 0.12 * cave, 0.27 * (1 - cave) + 0.45 * cave);
    const at = s / LAMP.every, low = Math.floor(at);
    for (const k of [0, 1] as const) {
      const l = own.lamps[k]!, n = (low + k) * LAMP.every, q = road.pointAt(n), near = 1 - Math.abs(at - low - k);
      // In the cavern one is the nearest part of the ring and the other the foot of the pillar.
      if (cave > 0.5) { const ring = k ? FOOT : RING, u = Math.max(0.1, r); l.at.set(CAVE.x + ((car.x - CAVE.x) / u) * ring.r, y + ring.up, CAVE.z + ((car.z - CAVE.z) / u) * ring.r); l.colour = k ? WARM : COOL; l.much = own.roofed * (cave * 2 - 1) * (k ? 9 : 30); } else { l.at.set(q.x, level(n) + LAMP.up - 0.1, q.z); l.colour = WHITE; l.much = own.roofed * near * (1 - cave * 2) * 26; }
    }
  }
}
