/// <reference path="../../../../arctic-engine/creatures/meshopt.d.ts" />
import type { BufferGeometry } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

// Also runs beside the page, so it may not use three.js itself.

/** How far the simpler shapes may be off, in metres. */
export const OFF = [0.003, 0.01, 0.03, 0.09];
/** Has to be over before anything is made simpler. */
export const simplifier = MeshoptSimplifier.ready;
/** What the points of a shape have besides their place, such as a normal: `size` numbers for each. `place`: a place in a picture. `dear`: how near it stays to what it was: 10 is a tenth off at most. */
export interface Marks { size: number; list: Float32Array; place: boolean; dear: number }
/** A simpler shape: how many metres it is off at most, and three points for each triangle. */
export interface Shape { off: number; corners: Uint32Array }
/** One thing to make simpler. `pieces`: where each stretch of `corners` begins and how long it is. */
export interface Job { marks: Marks[]; spots: Float32Array; corners: Uint32Array; pieces: [number, number][] }

const AIR = 100, NORMAL = 20;
export const marksOf = ({ attributes }: BufferGeometry): Marks[] => Object.entries(attributes).filter(([name]) => name !== 'position').map(([name, a]) => {
  let list = a.array as Float32Array; if (!(list instanceof Float32Array) || list.length !== a.count * a.itemSize) { list = new Float32Array(a.count * a.itemSize); for (let n = 0; n < a.count; n++) for (let c = 0; c < a.itemSize; c++) list[n * a.itemSize + c] = a.getComponent(n, c); }
  return { size: a.itemSize, list, place: name.startsWith('uv'), dear: name === 'air' ? AIR : NORMAL };
});
export const work = ({ marks, spots, corners, pieces }: Job): Shape[][] => pieces.map(([start, count]) => simpler(marks, corners.subarray(start, start + count), spots));

/** Of each point: one more than its number in the stretch. */
let place = new Int32Array(0);
/** Simpler shapes of a stretch of triangles, out of its own points. Its edge stays where it is, so that there are no gaps to what lies next to it. `corners`: three points for each triangle. `spots`: where the points are, in metres. */
export function simpler(others: readonly Marks[], corners: ArrayLike<number>, spots: ArrayLike<number>): Shape[] {
  const count = spots.length / 3; if (place.length < count) place = new Int32Array(count);
  let index = new Uint32Array(corners.length); const used: number[] = []; for (let n = 0; n < corners.length; n++) { const p = corners[n]!; if (!place[p]) place[p] = used.push(p); index[n] = place[p]! - 1; } for (const p of used) place[p] = 0;
  const points = new Float32Array(used.length * 3); used.forEach((p, k) => { for (let c = 0; c < 3; c++) points[k * 3 + c] = spots[p * 3 + c]!; });
  const size = others.reduce((n, a) => n + a.size, 0), marks = new Float32Array(used.length * size), metres: number[] = []; let to = 0;
  for (const a of others) {
    used.forEach((p, k) => { for (let c = 0; c < a.size; c++) marks[k * size + to + c] = a.list[p * a.size + c]!; });
    // How many metres of its surface one unit of a picture covers; 0 where these are no places in a picture but numbers that are the same for a whole part.
    let wide = -a.dear; if (a.place) { let big = 0, flat = 0; for (let t = 0; t < index.length; t += 3) { const [i, j, k] = [index[t]!, index[t + 1]!, index[t + 2]!], d = (n: number, c: number) => points[n * 3 + c]! - points[i * 3 + c]!, u = (n: number, c: number) => marks[n * size + to + c]! - marks[i * size + to + c]!; big += Math.hypot(d(j, 1) * d(k, 2) - d(j, 2) * d(k, 1), d(j, 2) * d(k, 0) - d(j, 0) * d(k, 2), d(j, 0) * d(k, 1) - d(j, 1) * d(k, 0)); flat += Math.abs(u(j, 0) * u(k, 1) - u(j, 1) * u(k, 0)); } wide = flat > 0 ? Math.sqrt(big / flat) : 0; }
    for (let c = 0; c < a.size; c++) metres.push(wide); to += a.size;
  }
  const ways: Shape[] = []; let sum = 0;
  // Each shape comes from the last one, which is quick, and their faults add up. A normal or a colour may be half off where the shape is as far off as it may be.
  for (const off of OFF) {
    const more = off - sum, [less] = MeshoptSimplifier.simplifyWithAttributes(index, points, 3, marks, size, metres.map((m) => (m < 0 ? off * -m : m)), null, 0, more, off > 0.005 ? ['LockBorder', 'ErrorAbsolute', 'Permissive'] : ['LockBorder', 'ErrorAbsolute']);
    if (less.length > index.length * 0.7 || !less.length) continue; index = less as typeof index; sum = off; ways.push({ off, corners: index.map((k) => used[k]!) });
  }
  return ways;
}
