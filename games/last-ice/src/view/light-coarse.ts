/// <reference path="../../../../arctic-engine/creatures/meshopt.d.ts" />
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** A simpler shape for something far away: where its points begin, how many there are, and how many metres it is off at most. */
export interface Coarse { start: number; count: number; off: number }
/** How far the simpler shapes may be off, in metres. */
const OFF = [0.003, 0.01, 0.03, 0.09];
/** Has to be over before `coarsen` is called. */
export const simplifier = MeshoptSimplifier.ready;

/** Adds simpler shapes of something behind its own points. Its own shape stays as it is. `size`: how large its copies are, along each of its sides. */
export function coarsen(from: BufferGeometry, size = new Vector3(1, 1, 1)): { geometry: BufferGeometry; ways: Coarse[] } {
  const ways: Coarse[] = [], { position, normal } = from.attributes; if (!position || !normal) return { geometry: from, ways };
  if (from.index) {
    const spots = new Float32Array(position.count * 3), own = Uint32Array.from(from.index.array), all: Uint32Array[] = [own]; for (let n = 0; n < position.count; n++) { spots[n * 3] = position.getX(n) * size.x; spots[n * 3 + 1] = position.getY(n) * size.y; spots[n * 3 + 2] = position.getZ(n) * size.z; }
    let end = own.length; for (const { off, corners } of simpler(from, own, spots)) { ways.push({ start: end, count: corners.length, off }); all.push(corners); end += corners.length; } if (!ways.length) return { geometry: from, ways };
    const geometry = new BufferGeometry(), index = new Uint32Array(end); end = 0; for (const c of all) { index.set(c, end); end += c.length; } for (const [name, a] of Object.entries(from.attributes)) geometry.setAttribute(name, a); geometry.setIndex(new BufferAttribute(index, 1)); return { geometry, ways };
  }
  // Points in the same place are one point, or nothing could be left out without a gap.
  const places = new Map<string, number>(), at: number[] = [], source: number[] = [], index = new Uint32Array(position.count), order = Array.from(index, (_, n) => n);
  for (let n = 0; n < position.count; n++) { const key = `${Math.round(position.getX(n) * 1e4)},${Math.round(position.getY(n) * 1e4)},${Math.round(position.getZ(n) * 1e4)}`; let k = places.get(key); if (k === undefined) { places.set(key, k = source.length); source.push(n); at.push(position.getX(n) * size.x, position.getY(n) * size.y, position.getZ(n) * size.z); } index[n] = k; }
  let left = position.count; const points = Float32Array.from(at), starts: [number, number][] = [];
  for (const off of OFF) {
    const [less] = MeshoptSimplifier.simplifyWithAttributes(index, points, 3, points, 3, [0, 0, 0], null, 0, off, ['ErrorAbsolute']); if (!less.length || less.length > left * 0.7) continue;
    starts.push([order.length, less.length]); ways.push({ start: order.length, count: less.length, off }); for (const k of less) order.push(source[k]!); left = less.length;
  }
  if (!ways.length) return { geometry: from, ways };
  const geometry = new BufferGeometry(), a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const [name, old] of Object.entries(from.attributes)) { const wide = old.itemSize, out = new Float32Array(order.length * wide); order.forEach((n, k) => { for (let q = 0; q < wide; q++) out[k * wide + q] = old.getComponent(n, q); }); geometry.setAttribute(name, new BufferAttribute(out, wide)); }
  const p = geometry.attributes.position!, flat = geometry.attributes.normal!;
  for (const [start, count] of starts) for (let n = start; n < start + count; n += 3) { a.fromBufferAttribute(p, n); b.fromBufferAttribute(p, n + 1).sub(a); c.fromBufferAttribute(p, n + 2).sub(a); b.cross(c).normalize(); for (let k = 0; k < 3; k++) flat.setXYZ(n + k, b.x, b.y, b.z); }
  return { geometry, ways };
}

/** Of each point: one more than its number in the stretch. */
let place = new Int32Array(0);
/** Simpler shapes of a stretch of triangles, out of its own points. Its edge stays where it is, so that there are no gaps to what lies next to it. `corners`: three points for each triangle. `spots`: where the points are, in metres. */
export function simpler({ attributes }: BufferGeometry, corners: ArrayLike<number>, spots: ArrayLike<number>, offs: readonly number[] = OFF): { off: number; corners: Uint32Array }[] {
  const count = attributes.position!.count; if (place.length < count) place = new Int32Array(count);
  let index = new Uint32Array(corners.length); const used: number[] = []; for (let n = 0; n < corners.length; n++) { const p = corners[n]!; if (!place[p]) place[p] = used.push(p); index[n] = place[p]! - 1; } for (const p of used) place[p] = 0;
  const points = new Float32Array(used.length * 3); used.forEach((p, k) => { for (let c = 0; c < 3; c++) points[k * 3 + c] = spots[p * 3 + c]!; });
  const others = Object.entries(attributes).filter(([name]) => name !== 'position'), size = others.reduce((n, [, a]) => n + a.itemSize, 0), marks = new Float32Array(used.length * size), metres: number[] = []; let to = 0;
  for (const [name, a] of others) {
    used.forEach((p, k) => { for (let c = 0; c < a.itemSize; c++) marks[k * size + to + c] = a.getComponent(p, c); });
    // How many metres of its surface one unit of a picture covers; 0 where these are no places in a picture but numbers that are the same for a whole part.
    let wide = -1; if (name.startsWith('uv')) { let big = 0, flat = 0; for (let t = 0; t < index.length; t += 3) { const [i, j, k] = [index[t]!, index[t + 1]!, index[t + 2]!], d = (n: number, c: number) => points[n * 3 + c]! - points[i * 3 + c]!, u = (n: number, c: number) => marks[n * size + to + c]! - marks[i * size + to + c]!; big += Math.hypot(d(j, 1) * d(k, 2) - d(j, 2) * d(k, 1), d(j, 2) * d(k, 0) - d(j, 0) * d(k, 2), d(j, 0) * d(k, 1) - d(j, 1) * d(k, 0)); flat += Math.abs(u(j, 0) * u(k, 1) - u(j, 1) * u(k, 0)); } wide = flat > 0 ? Math.sqrt(big / flat) : 0; }
    for (let c = 0; c < a.itemSize; c++) metres.push(wide); to += a.itemSize;
  }
  const ways: { off: number; corners: Uint32Array }[] = []; let sum = 0;
  // Each shape comes from the last one, which is quick, and their faults add up. A normal or a colour may be half off where the shape is as far off as it may be.
  for (const off of offs) {
    const more = off - sum, [less] = MeshoptSimplifier.simplifyWithAttributes(index, points, 3, marks, size, metres.map((m) => (m < 0 ? off * 10 : m)), null, 0, more, off > 0.005 ? ['LockBorder', 'ErrorAbsolute', 'Permissive'] : ['LockBorder', 'ErrorAbsolute']);
    if (less.length > index.length * 0.7 || !less.length) continue; index = less as typeof index; sum = off; ways.push({ off, corners: index.map((k) => used[k]!) });
  }
  return ways;
}
