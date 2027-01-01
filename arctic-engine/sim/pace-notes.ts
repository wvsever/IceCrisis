/** Pace notes: what a co-driver reads out, worked out from the road itself. Words and voices are the game's. */
import type { Road } from './road.ts';

export interface Bend { kind: 'bend'; /** Where it begins and ends, in metres from the start. */ from: number; to: number; way: 'left' | 'right'; /** 1 is the slowest, 6 nearly flat out. 0 is a hairpin. */ grade: number; /** Metres, at the sharpest place. */ radius: number; long: boolean; /** It gets sharper, or wider, towards its end. */ tightens: boolean; opens: boolean }
export interface Crest { kind: 'crest'; from: number; to: number; /** At racing speed the car leaves the ground. */ jump: boolean }
export type Note = Bend | Crest;
/** The largest radius of each grade, in metres, from a hairpin on. A wider bend is not called. */
export const GRADES = [13, 22, 34, 50, 75, 110, 170] as const;

export interface NoteSettings { /** Height of the road along its middle. */ height?(s: number): number; /** Metres a second at which a crest is judged. */ speed?: number }
/** All notes of a road in the order in which they come. */
export function notesOf(road: Road, { height, speed = 30 }: NoteSettings = {}): Note[] {
  const { length, bend } = road, D = 2, N = Math.floor(length / D), notes: Note[] = [], slight = 1 / GRADES.at(-1)!;
  // A short average, so that one point of the line decides nothing.
  const sharp = Array.from({ length: N + 1 }, (_, n) => [-4, -2, 0, 2, 4].reduce((sum, d) => sum + bend(n * D + d), 0) / 5);
  for (let n = 0; n <= N; n++) {
    const way = Math.sign(sharp[n]!); if (Math.abs(sharp[n]!) < slight) continue;
    let end = n, most = n; while (end < N && Math.sign(sharp[end + 1]!) === way && Math.abs(sharp[end + 1]!) >= slight) { end++; if (Math.abs(sharp[end]!) > Math.abs(sharp[most]!)) most = end; }
    const from = n * D, to = end * D, radius = 1 / Math.abs(sharp[most]!), mean = (a: number, b: number) => { let sum = 0, count = 0; for (let k = a; k <= b; k++) { sum += Math.abs(sharp[k]!); count++; } return sum / Math.max(1, count); };
    const third = Math.max(1, Math.floor((end - n) / 3)), first = mean(n, n + third), late = mean(end - third, end), turned = mean(n, end) * (to - from);
    if (turned > 0.14) notes.push({ kind: 'bend', from, to, way: way > 0 ? 'right' : 'left', grade: Math.max(0, GRADES.findIndex((r) => radius <= r)), radius, long: turned > 1.25 && to - from > 60, tightens: late > first * 1.6, opens: first > late * 1.6 });
    n = end;
  }
  // How fast the slope falls away: more than gravity can follow, and the car flies.
  const rise = (a: number, b: number) => (height!(b) - height!(a)) / (b - a), falling = (s: number) => ((rise(s - 10, s - 2) - rise(s + 2, s + 10)) / 12) * speed * speed;
  if (height) for (let s = 12, free = 0; s < length - 12; s += D) {
    if (s < free) continue;
    if (falling(s) < 0.55 * 9.81) continue;
    // Judged where it is sharpest, not where it begins.
    let most = 0; for (let d = 0; d <= 12 && falling(s + d) >= 0.55 * 9.81; d += D) most = Math.max(most, falling(s + d));
    notes.push({ kind: 'crest', from: s - 4, to: s + 8, jump: most > 1.1 * 9.81 }); free = s + 40;
  }
  return notes.sort((a, b) => a.from - b.from);
}
/** The notes to read out now: those that begin within `ahead` metres and have not ended. */
export const upcoming = (notes: readonly Note[], s: number, ahead: number) => notes.filter((n) => n.to > s && n.from < s + ahead);
