import { flowing, makeCourse, type Course, type Plan, type Rules } from './track.ts';

/**
 * A course over land instead of water: hills, a trail that is packed hard in the middle and deep at the sides, and a frozen lake.
 * The height of the ground is worked out once on a grid. The rules and the drawing both read that grid, so a scooter always stands on what is seen.
 */
export interface SnowPlan extends Omit<Plan, 'blocks' | 'calves'> {
  /** Heights of the trail: place on the lap and metres. The trail runs smoothly through them. */ profile: readonly (readonly [number, number])[];
  /** Waves across the trail: from and to on the lap, how many, and their height in metres. */ rollers: readonly (readonly [number, number, number, number])[];
  /** Flat ice: the middle of an ellipse and its half axes. */ lakes: readonly (readonly [number, number, number, number])[];
  /** Hills beside the trail: middle, reach and height in metres; below zero for a hollow. */ hills: readonly (readonly [number, number, number, number])[];
}
/** The land of every snow course: the same piece as the pack ice, because the maps of the light are made for it. */
export const LAND = { x: -188, z: -152, w: 375, h: 295 } as const;
/** Metres between the points of the grid. */
export const CELL = 0.75;
const W = LAND.w / CELL + 1, H = Math.floor(LAND.h / CELL) + 1;
/** Where a kicker begins and ends along the trail, half its flat width, how far its sides slope down, and its height at the lip. */
export const KICKER = { from: -8.5, to: 1.6, wide: 2.6, soft: 1.3, high: 1.35 } as const;

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Sines are not the same to the last bit in every browser, so this noise uses whole numbers only. */
const grain = (i: number, j: number, s: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) & 65535) / 65535; };
/** Soft noise, 0 to 1. */
export function rolling(x: number, z: number, s: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10);
  return (grain(i, j, s) * (1 - a) + grain(i + 1, j, s) * a) * (1 - b) + (grain(i, j + 1, s) * (1 - a) + grain(i + 1, j + 1, s) * a) * b;
}

export interface Slope { /** Height. */ y: number; /** How much it rises per metre along x and z. */ dx: number; dz: number }
/** The ground of a course over snow. */
export interface Snow {
  /** Heights on a grid of `width` by `height` points, `CELL` apart, from the corner of LAND. The ground is a smooth surface near these points, see `at`. */
  readonly grid: { readonly data: Float32Array; readonly width: number; readonly height: number };
  /** The ground under a place. The surface has no edges, so nothing bumps over the grid. */ at(x: number, z: number): Slope;
  height(x: number, z: number): number;
  /** 1 on the bare ice of a lake, 0 on snow. */ ice(x: number, z: number): number;
  /** Where a place lies on the lap, without steps between the points of the line. */ onLap(x: number, z: number): { s: number; side: number; far: number };
}

export type SnowCourse = Course & { readonly snow: Snow; readonly rules: Rules };
export function makeSnowCourse(plan: SnowPlan, rules: Rules): SnowCourse {
  const base = makeCourse({ ...plan, calves: false }), { LINE, LENGTH, nearest, pointAt, bank, LANE, between } = base, N = LINE.length;

  /** The height of the trail itself, without what lies on it. */
  const trail = (() => {
    const p = plan.profile, n = p.length, at = new Float64Array(N);
    for (let k = 0; k < N; k++) {
      const part = k / N; let i = p.findIndex(([q]) => q > part) - 1; if (i < 0) i = p[0]![0] > part ? -1 : n - 1;
      // A smooth line through the points that never overshoots them.
      const get = (j: number) => { const m = ((j % n) + n) % n; return [p[m]![0] + Math.floor(j / n), p[m]![1]] as const; };
      const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)], h = c[0] - b[0], slope = (q: readonly [number, number], r: readonly [number, number], t: readonly [number, number]) => { const f = (r[1] - q[1]) / (r[0] - q[0]), g = (t[1] - r[1]) / (t[0] - r[0]); return f * g <= 0 ? 0 : (2 * f * g) / (f + g); };
      const u = (part - b[0]) / h, m0 = slope(a, b, c) * h, m1 = slope(b, c, d) * h, u2 = u * u, u3 = u2 * u;
      at[k] = b[1] * (2 * u3 - 3 * u2 + 1) + m0 * (u3 - 2 * u2 + u) + c[1] * (3 * u2 - 2 * u3) + m1 * (u3 - u2);
    }
    return at;
  })();
  const trailAt = (s: number) => { const f = (base.wrap(s) / LENGTH) * N, i = Math.floor(f) % N, u = f - Math.floor(f); return trail[i]! * (1 - u) + trail[(i + 1) % N]! * u; };
  /** How sharply the trail bends, 1 / radius, above zero to the right. */
  const bend = Float64Array.from({ length: N }, (_, n) => { const a = LINE[(n + N - 5) % N]!, b = LINE[(n + 5) % N]!; return Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) / ((10 * LENGTH) / N); });

  function onLap(x: number, z: number) {
    const near = nearest(x, z), i = Math.round((near.s / LENGTH) * N) % N, p = LINE[i]!, dx = x - p.x, dz = z - p.z, step = LENGTH / N, ahead = Math.max(-step / 2, Math.min(step / 2, dx * p.tx + dz * p.tz));
    return { s: base.wrap(near.s + ahead), side: dz * p.tx - dx * p.tz, far: near.far };
  }
  const lake = (x: number, z: number) => { let most = 0; for (const [cx, cz, a, b] of plan.lakes) { const d = Math.hypot((x - cx) / a, (z - cz) / b) + (rolling(x * 0.07, z * 0.07, 3) - 0.5) * 0.16; most = Math.max(most, 1 - smooth(0.93, 1.0, d)); } return most; };

  /** What the kickers add to the ground at a place along the lap. */
  const shovelled = (s: number, side: number) => { let y = 0; for (const k of base.RAMPS) { const d = between(k.s, s), out = Math.abs(side - k.side); if (d > KICKER.from && d < KICKER.to && out < KICKER.wide + KICKER.soft) { const u = d < 0 ? (d - KICKER.from) / -KICKER.from : 1 - smooth(0, 1, d / KICKER.to); y += KICKER.high * (d < 0 ? u * u * (1.55 - 0.55 * u) : u) * (1 - smooth(KICKER.wide, KICKER.wide + KICKER.soft, out)); } } return y; };
  /** A kicker on a lake is a heap of snow, so there is no bare ice on it. */
  const ice = (x: number, z: number) => { const bare = lake(x, z); if (!bare) return 0; const { s, side, far } = onLap(x, z); return far < LANE + 2 ? bare * (1 - smooth(0.02, 0.14, shovelled(s, side))) : bare; };

  const  sparse = LINE.filter((_, n) => n % 6 === 0), low = sparse.map((_, n) => trail[n * 6]!);
  /** The height of the trail near by, as an average that far places hardly count in. It changes slowly, so it is worked out every eight metres. */
  const ROUGH = 8, RW = Math.ceil(LAND.w / ROUGH) + 2, RH = Math.ceil(LAND.h / ROUGH) + 2; let coarse: Float64Array | null = null;
  function lie(x: number, z: number) {
    coarse ??= Float64Array.from({ length: RW * RH }, (_, k) => { const cx = LAND.x + (k % RW) * ROUGH, cz = LAND.z + Math.floor(k / RW) * ROUGH; let sum = 0, all = 0; for (let n = 0; n < sparse.length; n++) { const d = (sparse[n]!.x - cx) ** 2 + (sparse[n]!.z - cz) ** 2 + 60, w = 1 / (d * d); sum += low[n]! * w; all += w; } return sum / all; });
    const u = (x - LAND.x) / ROUGH, v = (z - LAND.z) / ROUGH, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, n = j * RW + i;
    return (coarse[n]! * (1 - a) + coarse[n + 1]! * a) * (1 - b) + (coarse[n + RW]! * (1 - a) + coarse[n + RW + 1]! * a) * b;
  }
  function made(x: number, z: number) {
    const { s, side, far } = onLap(x, z), way = side < 0 ? -1 : 1, { edge } = bank(s, way), off = Math.abs(side);
    // Away from the trail the land follows the trail near by, with hills and hollows on it.
    const open = smooth(edge + 2, edge + 34, far); let wild = lie(x, z);
    for (const [hx, hz, r, h] of plan.hills) { const d = Math.hypot(x - hx, z - hz) / r; if (d < 1) wild += h * (1 - smooth(0, 1, d)); }
    // Drifts lie along the wind; the large shapes are round.
    const along = x * 0.83 + z * 0.558, across = z * 0.83 - x * 0.558;
    wild += open * ((rolling(x * 0.021, z * 0.021, 11) - 0.42) * 9 + (rolling(x * 0.055, z * 0.055, 12) - 0.5) * 3.2) + smooth(edge, edge + 9, far) * ((rolling(along * 0.05, across * 0.19, 13) - 0.35) * 1.5 + (rolling(x * 0.31, z * 0.31, 14) - 0.5) * 0.3);
    let own = trailAt(s);
    if (far < edge + 30) {
      const turn = bend[Math.round((s / LENGTH) * N) % N]!;
      // Bends lean inwards: the outside is higher.
      own += Math.max(-1, Math.min(1, -turn * side * way * 14)) * Math.min(off, 14) * 0.12;
      for (const [from, to, count, high] of plan.rollers) { const a = from * LENGTH, long = (to - from) * LENGTH, d = between(a, s); if (d > 0 && d < long) own += high * 0.5 * (1 - Math.cos((d / long) * count * Math.PI * 2)); }
      // Loose snow at the sides, and the walls that the plough has thrown up.
      own += smooth(LANE - 0.8, LANE + 1, off) * 0.16 + (rolling(x * 0.42, z * 0.42, 15) - 0.5) * 0.1 * smooth(LANE - 2, LANE + 2, off) + smooth(edge - 0.9, edge + 1.7, off) * (1.25 + (rolling(s * 0.12, way * 9, 16) - 0.4) * 1.5) * (1 - smooth(edge + 2.4, edge + 9, off));
    }
    let y = own + (wild - own) * smooth(edge + 1.8, edge + 24, far);
    y += (0.4 - y) * lake(x, z);
    // Kickers are shovelled up on snow and on ice alike.
    if (far < edge) y += shovelled(s, side);
    // The land goes down to the frozen sea all around.
    const rim = Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.h - z) + (rolling(x * 0.03, z * 0.03, 17) - 0.5) * 22;
    return Math.max(0.12, y) * smooth(2, 34, rim);
  }

  let grid: Float32Array | null = null;
  /** Worked out when it is first needed, as not everyone drives here. */
  const points = () => { if (!grid) { grid = new Float32Array(W * H); for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++) grid[n++] = made(LAND.x + i * CELL, LAND.z + j * CELL); } return grid; };
  function at(x: number, z: number): Slope {
    const data = points(), u = (x - LAND.x) / CELL, v = (z - LAND.z) / CELL, i = Math.max(1, Math.min(W - 2, Math.round(u))), j = Math.max(1, Math.min(H - 2, Math.round(v))), a = Math.max(-0.5, Math.min(0.5, u - i)), b = Math.max(-0.5, Math.min(0.5, v - j));
    // A quadratic B-spline: nine points, and a slope without steps.
    const p0 = 0.5 * (0.5 - a) ** 2, p1 = 0.75 - a * a, p2 = 0.5 * (0.5 + a) ** 2, q0 = 0.5 * (0.5 - b) ** 2, q1 = 0.75 - b * b, q2 = 0.5 * (0.5 + b) ** 2, n = j * W + i;
    const r0 = data[n - W - 1]! * p0 + data[n - W]! * p1 + data[n - W + 1]! * p2, r1 = data[n - 1]! * p0 + data[n]! * p1 + data[n + 1]! * p2, r2 = data[n + W - 1]! * p0 + data[n + W]! * p1 + data[n + W + 1]! * p2;
    const d0 = a - 0.5, d1 = -2 * a, d2 = a + 0.5, s0 = data[n - W - 1]! * d0 + data[n - W]! * d1 + data[n - W + 1]! * d2, s1 = data[n - 1]! * d0 + data[n]! * d1 + data[n + 1]! * d2, s2 = data[n + W - 1]! * d0 + data[n + W]! * d1 + data[n + W + 1]! * d2;
    return { y: r0 * q0 + r1 * q1 + r2 * q2, dx: (s0 * q0 + s1 * q1 + s2 * q2) / CELL, dz: (r0 * (b - 0.5) - r1 * 2 * b + r2 * (b + 0.5)) / CELL };
  }
  const snow: Snow = { get grid() { return { data: points(), width: W, height: H }; }, at, height: (x, z) => at(x, z).y, ice, onLap };
  // What stops a scooter does so up to its own top, which lies higher on a hill. Asked for later, as the ground takes a moment.
  let stones: Course['OBSTACLES'] | null = null;
  return { ...base, get OBSTACLES() { return stones ??= base.OBSTACLES.map((o) => {
      // Behind a stone that lies too near the wall there is no way through; it counts as part of the wall, so nobody gets caught there.
      const p = pointAt(o.s), way = Math.sign(o.side) || 1, gap = bank(o.s, way).edge - Math.abs(o.side); return { ...o, high: o.high + at(o.x, o.z).y, shut: gap - o.radius < 3.4, gap, ox: -p.tz * way, oz: p.tx * way };
    }); }, FISH: plan.fish.flatMap((part, n) => [-plan.apart, plan.apart].map((side) => { const p = pointAt(part * LENGTH, side); return { s: part * LENGTH, side, a: p, b: p, shift: n }; })), snow, rules };
}
export { flowing };
