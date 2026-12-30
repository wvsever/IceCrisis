/** The channel through the pack ice. All distances are in metres; boats race in the direction of the points. */
const POINTS: readonly (readonly [number, number])[] = [
  [-124, -5], [-116, -52], [-72, -84], [-15, -64], [38, -88], [90, -76], [116, -32], [98, 12], [56, 19], [14, 2], [-20, 22], [-52, 68], [-98, 74], [-123, 38],
];
/** The ice begins at most SHORE metres from the middle; headlands come closer. Beyond LANE lies slush. */
export const LANE = 12, SHORE = 17;
export const SAMPLES = 512;

export interface Sample { x: number; z: number; /** Direction of the race here. */ tx: number; tz: number }
export interface Place { /** Distance along the lap. */ s: number; /** Metres to the right of the middle. */ side: number; tx: number; tz: number }

const spline = (t: number): [number, number] => {
  const n = POINTS.length, i = Math.floor(t), u = t - i, p = [-1, 0, 1, 2].map((k) => POINTS[(i + k + n) % n]!);
  return [0, 1].map((a) => {
    const [p0, p1, p2, p3] = p.map((q) => q[a as 0 | 1]) as [number, number, number, number];
    return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
  }) as [number, number];
};

function build() {
  const fine: [number, number][] = [], steps = 200 * POINTS.length;
  for (let n = 0; n <= steps; n++) fine.push(spline((n / steps) * POINTS.length));
  const along = [0];
  for (let n = 1; n <= steps; n++) along.push(along[n - 1]! + Math.hypot(fine[n]![0] - fine[n - 1]![0], fine[n]![1] - fine[n - 1]![1]));
  const length = along[steps]!, at: [number, number][] = [];
  for (let n = 0, k = 0; n < SAMPLES; n++) {
    const want = (n / SAMPLES) * length;
    while (along[k + 1]! < want) k++;
    const u = (want - along[k]!) / (along[k + 1]! - along[k]!);
    at.push([fine[k]![0] + (fine[k + 1]![0] - fine[k]![0]) * u, fine[k]![1] + (fine[k + 1]![1] - fine[k]![1]) * u]);
  }
  const samples: Sample[] = at.map(([x, z], n) => {
    const a = at[(n + SAMPLES - 1) % SAMPLES]!, b = at[(n + 1) % SAMPLES]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { x, z, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l };
  });
  return { length, samples };
}

const track = build();
export const LENGTH = track.length, LINE: readonly Sample[] = track.samples;
export const wrap = (s: number) => ((s % LENGTH) + LENGTH) % LENGTH;

/** The point at a distance along the lap and to the right of the middle. */
export function pointAt(s: number, side = 0) {
  const f = (wrap(s) / LENGTH) * SAMPLES, i = Math.floor(f) % SAMPLES, u = f - Math.floor(f), a = LINE[i]!, b = LINE[(i + 1) % SAMPLES]!;
  const tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u, l = Math.hypot(tx, tz);
  return { x: a.x + (b.x - a.x) * u - (tz / l) * side, z: a.z + (b.z - a.z) * u + (tx / l) * side, tx: tx / l, tz: tz / l };
}

/** Finds a boat on the track, looking only near where it was, so no part of a lap can be skipped. */
export function locate(x: number, z: number, near: number): Place {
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

/** Tongues of ice that reach into the channel, most of them where a bend is tightest: place on the lap, side (1 is right), reach and half length in metres. */
export const HEADLANDS = ([
  [0.05, -1, 4, 17], [0.095, 1, 4, 16], [0.145, 1, 4.5, 17], [0.228, -1, 5.5, 18], [0.305, 1, 4.5, 17], [0.375, -1, 5, 17], [0.47, 1, 5, 17],
  [0.54, 1, 5, 18], [0.665, -1, 5.5, 19], [0.7, 1, 4, 14], [0.8, 1, 5, 17], [0.835, -1, 4, 14], [0.868, 1, 5, 17], [0.925, -1, 4.5, 16],
] as const).map(([part, side, reach, half]) => ({ s: part * LENGTH, side, reach, half }));
/** From one place on the lap to another, the short way round. */
export const between = (from: number, to: number) => wrap(to - from + LENGTH / 2) - LENGTH / 2;

/** Metres from the middle to the ice on one side (1 is right, -1 left), and how much that grows per metre along the lap. */
export function bank(s: number, side: number) {
  let edge = SHORE, slope = 0;
  for (const h of HEADLANDS) {
    if (h.side !== side) continue;
    const d = between(h.s, s);
    if (Math.abs(d) < h.half) { const a = (Math.PI * d) / h.half; edge -= h.reach * (0.5 + 0.5 * Math.cos(a)); slope += (h.reach * 0.5 * Math.PI * Math.sin(a)) / h.half; }
  }
  return { edge, slope };
}
/** Where the slush begins. */
export const slushFrom = (edge: number) => Math.min(LANE, edge - 1.5);

/** The nearest place on the lap for any point in the world. */
export function nearest(x: number, z: number) {
  let least = Infinity, best = 0;
  const look = (n: number) => { const p = LINE[n]!, d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < least) { least = d; best = n; } };
  // First every eighth point, then those around the best one.
  for (let n = 0; n < SAMPLES; n += 8) look(n);
  for (let k = -7, from = best; k <= 7; k++) look((from + k + SAMPLES) % SAMPLES);
  const p = LINE[best]!;
  return { s: (best / SAMPLES) * LENGTH, far: Math.sqrt(least), side: (z - p.z) * p.tx - (x - p.x) * p.tz < 0 ? -1 : 1 };
}
/** Distance from any point in the world to the middle of the channel. */
export const distanceToLine = (x: number, z: number) => nearest(x, z).far;

/** Lumps of clear old ice that ride low in the water, along the sides: the middle is free. */
export const GROWLERS = ([[0.12, -10, 1.4], [0.127, -11.8, 1], [0.35, 10.3, 1.4], [0.505, -10.2, 1.5], [0.512, -12, 1], [0.705, -10.5, 1.3], [0.9, 10.5, 1.3]] as const)
  .map(([part, side, radius], n) => { const { x, z } = pointAt(part * LENGTH, side); return { x, z, s: part * LENGTH, side, radius, turn: n * 2.3 }; });

/** Half the length, half the width and the height of a floe that was pushed up on one side: a ramp. */
export const RAMP = { half: 3.6, wide: 2.5, high: 1.15 };
/** Where they lie. The bends carry a boat to the outside while it is in the air, so most lie on the inside. */
export const RAMPS = ([[0.07, 3], [0.165, 2.5], [0.265, 3], [0.415, 3.5], [0.6, 4], [0.74, 2.5], [0.91, 3]] as const)
  .map(([part, side]) => ({ ...pointAt(part * LENGTH, side), s: part * LENGTH, side }));
/** A place as seen from a ramp: metres along it and to the right of its middle. */
export const onRamp = (r: { x: number; z: number; tx: number; tz: number }, x: number, z: number) => ({ along: (x - r.x) * r.tx + (z - r.z) * r.tz, across: (z - r.z) * r.tx - (x - r.x) * r.tz });
export const rampHeight = (along: number) => (RAMP.high * (Math.max(-RAMP.half, Math.min(RAMP.half, along)) + RAMP.half)) / (2 * RAMP.half);

export interface Obstacle { x: number; z: number; s: number; side: number; radius: number }
/** Everything in the water that stops a boat, as circles. */
export const OBSTACLES: readonly Obstacle[] = GROWLERS;
