import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { joined } from '../../built/kit.ts';
import { NOISE } from '../../tsl/noise.ts';
import { compact, rooted, setSurfaceWeather, weathered, type Wear } from '../../built/weathered.ts';

const row = (g: BufferGeometry, name: string, n: number) => { const a = g.attributes[name]!; return Array.from({ length: a.itemSize }, (_, k) => a.array[n * a.itemSize + k]!); };
const near = (a: number[], b: number[]) => a.forEach((v, k) => expect(v).toBeCloseTo(b[k]!, 4));

describe('rooted', () => {
  it('keeps the place in the part, also after the part was turned and moved', () => {
    const g = rooted(new BoxGeometry(2, 1, 0.5).translate(0, 0.5, 0)), before = Array.from(g.attributes.position!.array);
    g.rotateY(1).translate(9, 4, -7);
    near(Array.from(g.attributes.spot!.array), before);
  });
  it('knows the pieces of a part, their size and which way they are longest', () => {
    const plank = new BoxGeometry(0.2, 0.1, 3).translate(0, 1, 0), post = new BoxGeometry(0.3, 2, 0.4).translate(1, 1, 0), g = rooted(mergeGeometries([plank, post])!);
    near(row(g, 'span', 0), [1.5, 0.1, 0.05, 1.05]); near(row(g, 'span', 24), [1, 0.2, 0.15, 2]);
    // The corner of a box lies half of its size from the middle, along each side.
    for (const n of [0, 30]) near(row(g, 'piece', n).slice(0, 3).map(Math.abs), row(g, 'span', n).slice(0, 3));
    expect(row(g, 'piece', 0)[3]).not.toBe(row(g, 'piece', 24)[3]);
    expect(Number.isInteger(row(g, 'piece', 0)[3])).toBe(true);
  });
  it('gives the same with and without an index', () => {
    const g = new BoxGeometry(4, 3, 2), a = rooted(g.clone().toNonIndexed()), b = rooted(g).toNonIndexed();
    for (const name of ['spot', 'piece', 'span']) near(Array.from(a.attributes[name]!.array), Array.from(b.attributes[name]!.array));
  });
  it('follows a slanting beam', () => {
    const g = rooted(new CylinderGeometry(0.1, 0.1, 4, 8).rotateZ(0.7).translate(3, 2, 1)), [half, across] = row(g, 'span', 0) as [number, number];
    expect(half).toBeCloseTo(2, 3); expect(across).toBeCloseTo(0.1, 2);
  });
});

describe('compact', () => {
  it('keeps the marks in half the room, to less than a millimetre', () => {
    const make = () => rooted(new BoxGeometry(0.2, 0.1, 9).translate(0, 1, 0)), a = make(), b = compact(make()), reach = 256, piece = b.attributes.piece!, span = b.attributes.span!;
    expect(piece.array).toBeInstanceOf(Int16Array); expect(span.array).toBeInstanceOf(Int16Array); expect(b.attributes.normal!.array).toBeInstanceOf(Int16Array);
    for (let n = 0; n < 24; n++) {
      const size = [span.getX(n), span.getY(n), span.getZ(n)].map((k) => k * k * reach), old = row(a, 'span', n), at = row(a, 'piece', n);
      size.forEach((k, i) => { expect(Math.abs(k - old[i]!)).toBeLessThan(0.001); }); expect(span.getW(n) * 128).toBeCloseTo(old[3]!, 2);
      [piece.getX(n), piece.getY(n), piece.getZ(n)].forEach((k, i) => { expect(Math.abs(k * size[i]! - at[i]!)).toBeLessThan(0.001); }); expect(Math.round(piece.getW(n) * 32767 / 16)).toBe(at[3]);
    }
  });
});

describe('joined', () => {
  it('puts small things of one material together where they stand', () => {
    const wood = new MeshStandardMaterial(), glass = new MeshStandardMaterial(), root = new Group(), at = [[3, 0], [-40, 7]] as const;
    for (const [x, z] of at) for (const m of [wood, glass]) { const o = new Mesh(new BoxGeometry(), m); o.position.set(x, 0, z); o.castShadow = m === wood; root.add(o); }
    const all = joined(root).children as Mesh[]; expect(all).toHaveLength(2); expect(all.map((o) => o.castShadow)).toEqual([true, false]);
    for (const { geometry: g } of all) { g.computeBoundingBox(); expect(g.boundingBox!.min.x).toBeCloseTo(-40.5); expect(g.boundingBox!.max.x).toBeCloseTo(3.5); }
  });
});

describe('weathered', () => {
  it.each<Wear>(['painted-wood', 'timber', 'painted-steel', 'steel', 'concrete', 'masonry', 'roof'])('makes %s, and shares its program between looks', (wear) => {
    const a = weathered(NOISE, wear), b = weathered(NOISE, wear, { age: 1, snow: 0 }), wet = weathered(NOISE, wear, { tidal: true });
    expect(a.name).toBe(`weathered ${wear}`); expect(b.userData.weathered).toEqual({ age: 1, snow: 0, wetness: 0, frost: 0 });
    expect(b.colorNode).toBe(a.colorNode); expect(wet.colorNode).not.toBe(a.colorNode);
    for (const node of [a.colorNode, a.normalNode, a.roughnessNode, a.metalnessNode]) expect(node).toBeTruthy();
  });
});

describe('surface weather', () => {
  it('updates independent materials without rebuilding shared nodes', () => {
    const a = weathered(NOISE, 'timber'), b = weathered(NOISE, 'timber', { wetness: 0.3, frost: 0.1 });
    const color = a.colorNode, roughness = a.roughnessNode, state = a.userData.weathered;
    setSurfaceWeather(a, { wetness: 0.8 });
    setSurfaceWeather(a, { frost: 0.4 });
    expect(a.userData.weathered).toBe(state);
    expect(state).toEqual({ age: 0.5, snow: 0.5, wetness: 0.8, frost: 0.4 });
    expect(b.userData.weathered).toEqual({ age: 0.5, snow: 0.5, wetness: 0.3, frost: 0.1 });
    expect(a.colorNode).toBe(color);
    expect(a.roughnessNode).toBe(roughness);
    expect(b.colorNode).toBe(color);
    a.dispose(); b.dispose();
  });
  it('rejects invalid coverage atomically', () => {
    const a = weathered(NOISE, 'steel');
    for (const value of [-0.1, 1.1, NaN, Infinity]) {
      expect(() => setSurfaceWeather(a, { wetness: 0.8, frost: value })).toThrow(RangeError);
      expect(() => weathered(NOISE, 'steel', { wetness: value })).toThrow(RangeError);
      expect(a.userData.weathered).toEqual({ age: 0.5, snow: 0.5, wetness: 0, frost: 0 });
    }
    setSurfaceWeather(a, { wetness: 1, frost: 0 });
    expect(a.userData.weathered.wetness).toBe(1);
    a.dispose();
  });
});
