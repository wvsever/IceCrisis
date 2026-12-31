import { BufferAttribute, BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { sampleStrandRoots } from '../src/rendering/strand-roots';
import { strandPrefix, strandRibbons } from '../src/rendering/strand-ribbons';

function skin() {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0,0,0, 1,0,0, 0,0,1, 2,0,0, 3,0,0, 2,0,1]),3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(Array.from({length:6},()=>[0,1,0]).flat()),3));
  g.setAttribute('uv1', new BufferAttribute(new Float32Array([.01,.02,.01,.02,.01,.02,0,0,0,0,0,0]),2));
  g.setAttribute('uv2', new BufferAttribute(new Float32Array(12),2));
  g.setIndex([0,1,2,3,4,5]);
  return g;
}
test('deterministic stable prefixes stay on hairy triangles and preserve authored direction', () => {
  const g = skin(), before = g.getAttribute('uv1').array.slice();
  const all = sampleStrandRoots(g, 1000, 42);
  expect(sampleStrandRoots(g, 80, 42)).toEqual(all.slice(0,80));
  expect(sampleStrandRoots(g, 80, 43)).not.toEqual(all.slice(0,80));
  expect(all.some(r=>r.guard)).toBe(true);
  expect(all.some(r=>!r.guard)).toBe(true);
  for(const r of all) {
    expect(r.vertices).toEqual([0,1,2]);
    expect(r.barycentric.reduce((a,b)=>a+b,0)).toBeCloseTo(1);
    expect(r.root.x+r.root.z).toBeLessThanOrEqual(1);
    expect(r.root.y).toBe(0);
    expect(r.groom.x/r.groom.y).toBeCloseTo(.5);
    expect(r.side.dot(r.normal)).toBeCloseTo(0);
    expect(r.side.dot(r.groom)).toBeCloseTo(0);
  }
  expect(g.getAttribute('uv1').array).toEqual(before);
  g.dispose();
});
test('bounded reusable topology and prefix counts; bare and invalid inputs', () => {
  const g = skin(), roots = sampleStrandRoots(g, 16, 1), r = strandRibbons(roots);
  expect(r.geometry.index!.count).toBe(24);
  expect(r.geometry.getAttribute('position').count).toBe(10);
  expect(r.geometry.getAttribute('strandRoot').count).toBe(16);
  expect(r.logicalBytes).toBe(120+48+16*56);
  const attr = r.geometry.getAttribute('strandRoot');
  strandPrefix(r, 4);
  expect(r.geometry.instanceCount).toBe(4);
  expect(r.geometry.getAttribute('strandRoot')).toBe(attr);
  expect(()=>strandPrefix(r,17)).toThrow();
  expect(()=>sampleStrandRoots(g,-1,1)).toThrow();
  g.getAttribute('uv1').array.fill(0);
  expect(sampleStrandRoots(g,16,1)).toEqual([]);
  g.getAttribute('uv1').setX(0,NaN);
  expect(()=>sampleStrandRoots(g,16,1)).toThrow();
  r.geometry.dispose();g.dispose();
});
