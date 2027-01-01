/// <reference path="../../../../arctic-engine/creatures/meshopt.d.ts" />
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { marksOf, OFF, simpler } from './light-simpler';

/** A simpler shape for something far away: where its points begin, how many there are, and how many metres it is off at most. */
export interface Coarse { start: number; count: number; off: number }

/** Adds simpler shapes of something behind its own points. Its own shape stays as it is. `size`: how large its copies are, along each of its sides. */
export function coarsen(from: BufferGeometry, size = new Vector3(1, 1, 1)): { geometry: BufferGeometry; ways: Coarse[] } {
  const ways: Coarse[] = [], { position, normal } = from.attributes; if (!position || !normal) return { geometry: from, ways };
  if (from.index) {
    const spots = new Float32Array(position.count * 3), own = Uint32Array.from(from.index.array), all: Uint32Array[] = [own]; for (let n = 0; n < position.count; n++) { spots[n * 3] = position.getX(n) * size.x; spots[n * 3 + 1] = position.getY(n) * size.y; spots[n * 3 + 2] = position.getZ(n) * size.z; }
    let end = own.length; for (const { off, corners } of simpler(marksOf(from), own, spots)) { ways.push({ start: end, count: corners.length, off }); all.push(corners); end += corners.length; } if (!ways.length) return { geometry: from, ways };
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
