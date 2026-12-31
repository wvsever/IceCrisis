import type { Wash } from './wake.ts';
import type { Boat, Bump, Race } from './race.ts';
import type { Sea } from '../../../../arctic-engine/sim/sea.ts';

/** What a course is made of. All distances are in metres; boats race in the direction of the line. */
export interface Plan {
  id: string; name: string;
  /** The middle of the channel as a closed line of many points; the first is not repeated at the end. */ line: readonly (readonly [number, number])[];
  /** The banks begin at most `shore` metres from the middle; headlands come closer. Beyond `lane` lies slush. */ lane: number; shore: number;
  /** Where the channel is wider than usual the clear water is wider too. */ opens?: boolean;
  /** Tongues that reach into the channel: place on the lap (0 to 1), side (1 is right), reach and half length in metres. */ headlands: readonly (readonly [number, number, number, number])[];
  /** Lumps of clear old ice that ride low in the water: place on the lap, metres to the right of the middle, radius. */ growlers: readonly (readonly [number, number, number])[];
  /** Things that stop a boat: place on the lap, metres to the right, half length, radius, turn against the course (0 lies along it) and height. */ blocks?: readonly Block[];
  /** Things that move by the clock of the race: ice that drifts, a ship under way. */ movers?: readonly Mover[];
  /** Ramps: place on the lap and metres to the right. */ ramps: readonly (readonly [number, number])[];
  /** Places on the lap with two fish each, `apart` metres to the left and the right of the middle. */ fish: readonly number[]; apart: number;
  /** Ice falls off the glacier and the cliffs here. */ calves: boolean;
  /** Waves that never stop. */ sea?: Sea;
  /** The course lies between banks: those waves are lower along the ice, behind ramps and in sharp bends. */ sheltered?: boolean;
}
export interface Block { kind: string; part: number; side: number; half: number; radius: number; turn?: number; high: number }
/** A block whose place follows from the time in the race alone, so the server and all browsers agree on it without a word. */
export interface Mover extends Block {
  /** It swings this many metres to both sides across the channel, and along it, once in `seconds`; `phase` is where it begins, 0 to 1. */ across?: number; along?: number; seconds?: number; phase?: number;
  /** It sails on at `pace` metres a second from the start of the race, `travel` metres at most. */ pace?: number; travel?: number;
  /** The waves behind it. */ wash?: Wash;
  /** Part of a larger thing that the computer bears already steer around. */ quiet?: boolean;
}
export const SAMPLES = 512;
/** Ticks from one leap of a fish to the next. */
export const PERIOD = 112;

export interface Sample { x: number; z: number; /** Direction of the race here. */ tx: number; tz: number }
export interface Place { /** Distance along the lap. */ s: number; /** Metres to the right of the middle. */ side: number; tx: number; tz: number }
export interface Growler { x: number; z: number; s: number; side: number; radius: number; turn: number }
export interface Ramp extends Sample { s: number; side: number }
/** Everything in the water that stops a boat: a line of `half` metres to both sides of its middle, along (ax, az), with a radius around it. */
export interface Obstacle { kind: string; x: number; z: number; s: number; side: number; radius: number; half: number; ax: number; az: number; /** Boats fly over what is lower. */ high: number; /** Half of what it takes up across the channel, and along it without the radius. */ wide: number; deep: number; /** There is no way for a boat between it and the bank, which lies in the direction (ox, oz). */ shut: boolean; ox: number; oz: number; /** Metres from its middle to the bank. */ gap: number; /** The computer bears take no notice of it. */ quiet?: boolean }
export interface FishSpot { s: number; side: number; a: Sample; b: Sample; shift: number }

/** A flowing line through a few points. */
export function flowing(points: readonly (readonly [number, number])[]) {
  const n = points.length, fine: [number, number][] = [];
  for (let k = 0; k < 200 * n; k++) {
    const t = (k / (200 * n)) * n, i = Math.floor(t), u = t - i, p = [-1, 0, 1, 2].map((k) => points[(i + k + n) % n]!);
    fine.push([0, 1].map((a) => {
      const [p0, p1, p2, p3] = p.map((q) => q[a as 0 | 1]) as [number, number, number, number];
      return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
    }) as [number, number]);
  }
  return fine;
}
/** Straights with round corners: x, z and radius of each corner. The line begins `from` metres past the first one. */
export function cornered(corners: readonly (readonly [number, number, number])[], from = 0) {
  const n = corners.length, fine: [number, number][] = [];
  const add = (x: number, z: number) => { const l = fine.at(-1); if (!l || Math.hypot(l[0] - x, l[1] - z) > 1e-6) fine.push([x, z]); };
  const bends = corners.map(([x, z, r], i) => {
    const a = corners[(i + n - 1) % n]!, b = corners[(i + 1) % n]!, la = Math.hypot(a[0] - x, a[1] - z), lb = Math.hypot(b[0] - x, b[1] - z), ux = (a[0] - x) / la, uz = (a[1] - z) / la, vx = (b[0] - x) / lb, vz = (b[1] - z) / lb;
    const half = Math.acos(ux * vx + uz * vz) / 2, cut = r / Math.tan(half), l = Math.hypot(ux + vx, uz + vz), out = r / Math.sin(half), mx = x + ((ux + vx) / l) * out, mz = z + ((uz + vz) / l) * out;
    const a0 = Math.atan2(z + uz * cut - mz, x + ux * cut - mx), a1 = Math.atan2(z + vz * cut - mz, x + vx * cut - mx);
    return { mx, mz, r, a0, sweep: Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), end: [x + vx * cut, z + vz * cut] as const, begin: [x + ux * cut, z + uz * cut] as const };
  });
  const first = bends[0]!.end, second = bends[1 % n]!.begin, l = Math.hypot(second[0] - first[0], second[1] - first[1]), at = [first[0] + ((second[0] - first[0]) * from) / l, first[1] + ((second[1] - first[1]) * from) / l] as const;
  const straight = (p: readonly [number, number], q: readonly [number, number]) => { const k = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.25)); for (let i = 0; i < k; i++) add(p[0] + ((q[0] - p[0]) * i) / k, p[1] + ((q[1] - p[1]) * i) / k); };
  straight(at, second);
  for (let i = 1; i <= n; i++) {
    const b = bends[i % n]!, k = Math.max(2, Math.ceil(Math.abs(b.sweep * b.r) / 0.25)); for (let j = 0; j < k; j++) { const a = b.a0 + (b.sweep * j) / k; add(b.mx + Math.cos(a) * b.r, b.mz + Math.sin(a) * b.r); }
    if (i < n) straight(b.end, bends[(i + 1) % n]!.begin);
  }
  straight(first, at);
  return fine;
}

/** Half the length, half the width and the height of a floe that was pushed up on one side: a ramp. */
export const RAMP = { half: 3.6, wide: 2.5, high: 1.15 };
/** A place as seen from a ramp: metres along it and to the right of its middle. */
export const onRamp = (r: { x: number; z: number; tx: number; tz: number }, x: number, z: number) => ({ along: (x - r.x) * r.tx + (z - r.z) * r.tz, across: (z - r.z) * r.tx - (x - r.x) * r.tz });
export const rampHeight = (along: number) => (RAMP.high * (Math.max(-RAMP.half, Math.min(RAMP.half, along)) + RAMP.half)) / (2 * RAMP.half);
/** The nearest place on the line inside an obstacle. What lies between a moored ship and the quay counts as ship, so no boat gets caught there. */
export function heart(o: Obstacle, x: number, z: number) { const k = Math.max(-o.half, Math.min(o.half, (x - o.x) * o.ax + (z - o.z) * o.az)), at = { x: o.x + o.ax * k, z: o.z + o.az * k }, out = o.shut ? Math.max(0, Math.min(o.gap, (x - at.x) * o.ox + (z - at.z) * o.oz)) : 0; return { x: at.x + o.ox * out, z: at.z + o.oz * out }; }

/** A course as the rules and the drawing use it. */
export type Course = ReturnType<typeof makeCourse> & { /** Only for courses that are not raced in boats. */ readonly rules?: Rules };
/** How another vehicle moves. Without these a course is raced in boats, by the rules in race.ts. */
export interface Rules { step(race: Race, controls: readonly number[]): Bump[]; /** Whether it is in the air. */ flying(course: Course, b: Boat): boolean; /** Puts one on the ground at the start. */ place(course: Course, b: Boat): void }
export function makeCourse(plan: Plan) {
  const { lane: LANE, shore: SHORE } = plan, fine = [...plan.line, plan.line[0]!], steps = fine.length - 1, along = [0];
  for (let n = 1; n <= steps; n++) along.push(along[n - 1]! + Math.hypot(fine[n]![0] - fine[n - 1]![0], fine[n]![1] - fine[n - 1]![1]));
  const LENGTH = along[steps]!, at: [number, number][] = [];
  for (let n = 0, k = 0; n < SAMPLES; n++) {
    const want = (n / SAMPLES) * LENGTH;
    while (along[k + 1]! < want) k++;
    const u = (want - along[k]!) / (along[k + 1]! - along[k]!);
    at.push([fine[k]![0] + (fine[k + 1]![0] - fine[k]![0]) * u, fine[k]![1] + (fine[k + 1]![1] - fine[k]![1]) * u]);
  }
  const LINE: readonly Sample[] = at.map(([x, z], n) => {
    const a = at[(n + SAMPLES - 1) % SAMPLES]!, b = at[(n + 1) % SAMPLES]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { x, z, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l };
  });
  const wrap = (s: number) => ((s % LENGTH) + LENGTH) % LENGTH;

  /** The point at a distance along the lap and to the right of the middle. */
  function pointAt(s: number, side = 0) {
    const f = (wrap(s) / LENGTH) * SAMPLES, i = Math.floor(f) % SAMPLES, u = f - Math.floor(f), a = LINE[i]!, b = LINE[(i + 1) % SAMPLES]!;
    const tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u, l = Math.hypot(tx, tz);
    return { x: a.x + (b.x - a.x) * u - (tz / l) * side, z: a.z + (b.z - a.z) * u + (tx / l) * side, tx: tx / l, tz: tz / l };
  }

  /** Finds a boat on the track, looking only near where it was, so no part of a lap can be skipped. */
  function locate(x: number, z: number, near: number): Place {
    const from = Math.round((wrap(near) / LENGTH) * SAMPLES);
    let best = 0, least = Infinity;
    for (let k = -10; k <= 10; k++) {
      const i = (from + k + SAMPLES) % SAMPLES, p = LINE[i]!, d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < least) { least = d; best = i; }
    }
    const p = LINE[best]!, dx = x - p.x, dz = z - p.z, step = LENGTH / SAMPLES;
    const ahead = Math.max(-step, Math.min(step, dx * p.tx + dz * p.tz));
    return { s: wrap(best * step + ahead), side: dz * p.tx - dx * p.tz, tx: p.tx, tz: p.tz };
  }

  const HEADLANDS = plan.headlands.map(([part, side, reach, half]) => ({ s: part * LENGTH, side, reach, half }));
  /** From one place on the lap to another, the short way round. */
  const between = (from: number, to: number) => wrap(to - from + LENGTH / 2) - LENGTH / 2;

  /** Metres from the middle to the ice on one side (1 is right, -1 left), and how much that grows per metre along the lap. */
  function bank(s: number, side: number) {
    let edge = SHORE, slope = 0;
    for (const h of HEADLANDS) {
      if (h.side !== side) continue;
      const d = between(h.s, s);
      if (Math.abs(d) < h.half) { const a = (Math.PI * d) / h.half; edge -= h.reach * (0.5 + 0.5 * Math.cos(a)); slope += (h.reach * 0.5 * Math.PI * Math.sin(a)) / h.half; }
    }
    return { edge, slope };
  }
  /** Where the slush begins. */
  const slushFrom = (edge: number) => Math.min(LANE + (plan.opens ? Math.max(0, edge - SHORE) : 0), edge - 1.5);

  /** The nearest place on the lap for any point in the world. */
  function nearest(x: number, z: number) {
    let least = Infinity, best = 0;
    const look = (n: number) => { const p = LINE[n]!, d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < least) { least = d; best = n; } };
    // First every eighth point, then those around the best one.
    for (let n = 0; n < SAMPLES; n += 8) look(n);
    for (let k = -7, from = best; k <= 7; k++) look((from + k + SAMPLES) % SAMPLES);
    const p = LINE[best]!;
    return { s: (best / SAMPLES) * LENGTH, far: Math.sqrt(least), side: (z - p.z) * p.tx - (x - p.x) * p.tz < 0 ? -1 : 1 };
  }
  /** Distance from any point in the world to the middle of the channel. */
  const distanceToLine = (x: number, z: number) => nearest(x, z).far;

  const GROWLERS: readonly Growler[] = plan.growlers.map(([part, side, radius], n) => { const { x, z } = pointAt(part * LENGTH, side); return { x, z, s: part * LENGTH, side, radius, turn: n * 2.3 }; });
  const RAMPS: readonly Ramp[] = plan.ramps.map(([part, side]) => ({ ...pointAt(part * LENGTH, side), s: part * LENGTH, side }));
  const OBSTACLES: readonly Obstacle[] = [
    ...GROWLERS.map(({ x, z, s, side, radius }) => ({ kind: 'growler', x, z, s, side, radius, half: 0, ax: 1, az: 0, high: radius * 0.8, wide: radius, deep: 0, shut: false, ox: 0, oz: 0, gap: 0 })),
    ...(plan.blocks ?? []).map(({ kind, part, side, half, radius, turn = 0, high }) => {
      const s = part * LENGTH, p = pointAt(s, side), wide = radius + Math.abs(half * Math.sin(turn)), gap = bank(s, side < 0 ? -1 : 1).edge - Math.abs(side), c = Math.cos(turn), i = Math.sin(turn);
      return { kind, x: p.x, z: p.z, s, side, radius, half, ax: p.tx * c - p.tz * i, az: p.tz * c + p.tx * i, high, wide, deep: Math.abs(half * c), shut: kind !== 'buoy' && gap - wide < 12, gap, ox: -p.tz * Math.sign(side), oz: p.tx * Math.sign(side) };
    }),
  ];
  const MOVERS: readonly Mover[] = plan.movers ?? [], still: readonly Obstacle[] = [];
  let seen = NaN, there = still;
  /** Everything that moves by the clock, where it is at a tick. Nothing sails before the start. */
  function movingAt(tick: number): readonly Obstacle[] {
    if (!MOVERS.length || tick === seen) return there;
    const t = tick / 60; seen = tick;
    return there = MOVERS.map(({ kind, part, side, half, radius, turn = 0, high, across = 0, along = 0, seconds = 1, phase = 0, pace = 0, travel = 0, quiet = false }) => {
      const a = (t / seconds + phase) * Math.PI * 2, s = wrap(part * LENGTH + Math.min(travel, Math.max(0, t) * pace) + Math.cos(a) * along), out = side + Math.sin(a) * across, p = pointAt(s, out), c = Math.cos(turn), i = Math.sin(turn);
      return { kind, x: p.x, z: p.z, s, side: out, radius, half, ax: p.tx * c - p.tz * i, az: p.tz * c + p.tx * i, high, wide: radius + Math.abs(half * i), deep: Math.abs(half * c), shut: false, ox: 0, oz: 0, gap: 0, quiet };
    });
  }
  /** Two fish at each place, one left and one right of the middle. While one of the two is under water, the other one is in the air. */
  const FISH: readonly FishSpot[] = plan.fish.flatMap((part, n) => [-plan.apart, plan.apart].map((side, k) => { const s = part * LENGTH; return { s, side, a: pointAt(s - 1.5, side - 2.6), b: pointAt(s + 1.5, side + 2.6), shift: n * 47 + k * (PERIOD / 2) }; }));
  /** How open the water is at a place, 0 to 1: that much of the waves is left there. Measured once, when it is first asked for, and the same for the rules and the drawing. */
  let map: Float32Array | null = null;
  const CELL = 1.5, EDGE = SHORE + 4, x0 = Math.min(...LINE.map((p) => p.x)) - EDGE, z0 = Math.min(...LINE.map((p) => p.z)) - EDGE, W = Math.ceil((Math.max(...LINE.map((p) => p.x)) + EDGE - x0) / CELL) + 1, H = Math.ceil((Math.max(...LINE.map((p) => p.z)) + EDGE - z0) / CELL) + 1;
  function measure() {
    const soft = (a: number, b: number, v: number) => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); }, step = LENGTH / SAMPLES, at = (n: number) => LINE[(n + SAMPLES) % SAMPLES]!;
    // Steering needs the boat on the water, so the waves are low in a sharp bend and for a while before it.
    const wide = LINE.map((_, n) => { const a = at(n - 6), b = at(n + 6), bend = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz)); return 0.2 + 0.8 * soft(26, 50, (12 * step) / Math.max(bend, 1e-6)); });
    const over = (n: number, from: number, to: number, with_: (list: number[]) => number, list: number[]) => with_(Array.from({ length: to - from + 1 }, (_, k) => list[(n + from + k + SAMPLES) % SAMPLES]!));
    const before = wide.map((_, n) => over(n, 0, Math.round(12 / step), (l) => Math.min(...l), wide)), r = Math.round(7 / step), calm = before.map((_, n) => over(n, -r, r, (l) => l.reduce((a, b) => a + b) / l.length, before));
    const grid = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL, p = nearest(x, z); let v = soft(3.5, 8, bank(p.s, p.side).edge - p.far) * calm[Math.round((p.s / LENGTH) * SAMPLES) % SAMPLES]!;
      if (v) for (const ramp of RAMPS) { const { along, across } = onRamp(ramp, x, z); v *= soft(1, 8, Math.hypot(Math.max(0, Math.abs(along) - RAMP.half), Math.max(0, Math.abs(across) - RAMP.wide))); }
      grid[j * W + i] = v;
    }
    return grid;
  }
  const open = plan.sheltered ? (x: number, z: number) => {
    const m = (map ??= measure()), u = (x - x0) / CELL, v = (z - z0) / CELL, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    if (!(i >= 0 && j >= 0 && i < W - 1 && j < H - 1)) return 0;
    const n = j * W + i; return (m[n]! * (1 - a) + m[n + 1]! * a) * (1 - b) + (m[n + W]! * (1 - a) + m[n + W + 1]! * a) * b;
  } : undefined;
  return { open, id: plan.id, name: plan.name, calves: plan.calves, sea: plan.sea, LENGTH, LANE, SHORE, LINE, HEADLANDS, GROWLERS, RAMPS, OBSTACLES, MOVERS, movingAt, FISH, wrap, between, pointAt, locate, bank, slushFrom, nearest, distanceToLine };
}
