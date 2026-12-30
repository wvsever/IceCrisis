/** The channel through the pack ice. All distances are in metres; boats race in the direction of the points. */
const POINTS: readonly (readonly [number, number])[] = [
  [-124, -5], [-116, -52], [-72, -84], [-15, -64], [38, -88], [90, -76], [116, -32], [98, 12], [56, 19], [14, 2], [-20, 22], [-52, 68], [-98, 74], [-123, 38],
];
/** Buoys mark the fast water. Slush lies between them and the ice. */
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

/** Distance from any point in the world to the middle of the channel. */
export function distanceToLine(x: number, z: number) {
  let least = Infinity;
  for (const p of LINE) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < least) least = d; }
  return Math.sqrt(least);
}

/** Loose floes to steer around. */
export const FLOES = ([[0.17, 4], [0.29, -5], [0.41, 5.5], [0.56, -4], [0.69, 5], [0.83, -5.5]] as const).map(([part, side], n) => {
  const p = pointAt(part * LENGTH, side);
  return { x: p.x, z: p.z, radius: 2.5, turn: n * 1.9 };
});
