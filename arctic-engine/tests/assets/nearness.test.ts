import { Group, LOD, Mesh, MeshStandardMaterial, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { FORMS, nearness, simpler } from '../../assets/nearness.ts';

const triangles = (g: BufferGeometry) => g.index!.count / 3;
const ball = () => { const g = new Group(), m = new Mesh(new SphereGeometry(0.5, 96, 64), new MeshStandardMaterial({ roughness: 0.9 })); m.position.set(1, 0, 0); g.add(m); return g; };

describe('Simpler shapes of a hard thing', () => {
  beforeAll(() => MeshoptSimplifier.ready);
  it('keeps to the shape within the distance that is asked for', () => {
    const whole = new SphereGeometry(0.5, 96, 64), less = simpler(whole, 0.005), p = less.attributes.position!, mid = new Vector3(), v = new Vector3();
    expect(triangles(less)).toBeLessThan(triangles(whole) / 2);
    for (let i = 0; i < less.index!.count; i += 3) { mid.set(0, 0, 0); for (let k = 0; k < 3; k++) mid.add(v.fromBufferAttribute(p as never, less.index!.getX(i + k))); expect(Math.abs(mid.divideScalar(3).length() - 0.5)).toBeLessThan(0.02); }
  });
  it('has fewer triangles for what is further away, and shares them between copies', () => {
    const source = ball(), dress = (m: Mesh) => { m.castShadow = true; }, a = nearness(source, dress), b = nearness(source, dress), shapes = (l: LOD) => l.levels.map(({ object }) => (object.children[0] as Mesh).geometry);
    expect(a.levels.map((l) => l.distance)).toEqual(FORMS.map((f) => f.from));
    const counts = shapes(a).map(triangles); expect(counts[0]).toBeGreaterThan(counts[1]!); expect(counts[1]).toBeGreaterThan(counts[2]!); expect(shapes(b)).toEqual(shapes(a)); expect(shapes(b)[0]).toBe(shapes(a)[0]);
  });
  it('preserves the exact source at close range and isolates different cached profiles', () => {
    const source = ball(), original = (source.children[0] as Mesh).geometry;
    const dress = (m: Mesh) => { m.castShadow = true; };
    const close = [{ from: 0, off: 0 }, { from: 6, off: 0.002 }, ...FORMS.slice(1)];
    const normal = nearness(source, dress), exact = nearness(source, dress, close);
    const shapes = (l: LOD) => l.levels.map(({ object }) => (object.children[0] as Mesh).geometry);
    expect(simpler(original, 0)).toBe(original);
    expect(shapes(exact)[0]).toBe(original);
    expect(triangles(shapes(exact)[1]!)).toBeLessThan(triangles(original));
    expect(shapes(normal)[0]).not.toBe(original);
    expect(exact.levels.map((l) => l.distance)).toEqual([0, 6, 13, 40]);
    expect(shapes(nearness(source, dress, close))).toEqual(shapes(exact));
    expect(shapes(nearness(source, dress))).toEqual(shapes(normal));
  });
  it('throws one plain shadow from where the part is', () => {
    const lod = nearness(ball(), (m) => { m.castShadow = true; }), s = lod.getObjectByName('shadow') as Mesh; s.geometry.computeBoundingBox(); const middle = s.geometry.boundingBox!.getCenter(new Vector3());
    expect(middle.x).toBeCloseTo(1, 2); const casting: Mesh[] = []; lod.traverse((o) => { if (o instanceof Mesh && o.castShadow) casting.push(o); }); expect(casting).toEqual([s]);
  });
});
