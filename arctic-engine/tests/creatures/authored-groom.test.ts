import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { readAuthoredGroom, groomTriangleWeight, groomFaceAt, blendGroomDirection } from '../../creatures/authored-groom.ts';

function geometry() {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0,0,0, 1,0,0, 0,0,1, 1,0,1]), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0,1,0, 0,1,0, 0,1,0, 0,1,0]), 3));
  g.setAttribute('uv1', new BufferAttribute(new Float32Array([0.03,0.01, 0.03,0.02, 0.03,0.03, 0,0]), 2));
  g.setAttribute('uv2', new BufferAttribute(new Float32Array([0,0.2, 0,0.5, 0,0.8, 0,0]), 2));
  return g;
}

describe('PRG-08 authored coat root selection', () => {
  it('uses the existing metre-valued vectors, standing height and clumping without editing attributes', () => {
    const g = geometry(), before = Array.from(g.getAttribute('uv1').array);
    const groom = readAuthoredGroom(g)!;
    expect(groom.standing[1]).toBeCloseTo(0.02);
    expect(groom.clumping[2]).toBeCloseTo(0.8);
    expect(groom.vectors[0]!.x).toBeCloseTo(0.03);
    expect(Array.from(g.getAttribute('uv1').array)).toEqual(before);
    expect(groomTriangleWeight(groom, 0, 1, 2, 1)).toBeGreaterThan(0);
    expect(groomTriangleWeight(groom, 2, 0, 1, 1)).toBeCloseTo(groomTriangleWeight(groom, 0, 1, 2, 1));
    expect(groomTriangleWeight(groom, 0, 1, 3, 1)).toBe(0);
    g.dispose();
  });
  it('samples the authored direction rather than a bone-name flow', () => {
    const g = geometry(), groom = readAuthoredGroom(g)!, direction = new Vector3();
    const len = blendGroomDirection(groom, [0,1,2], [0.25,0.5,0.25], new Vector3(0,1,0), direction);
    expect(direction.x / direction.y).toBeCloseTo(1.5);
    expect(direction.length()).toBeCloseTo(1);
    expect(len).toBeGreaterThan(0.03);
    g.dispose();
  });
  it('skips leading and interior zero-weight faces, including exact boundaries', () => {
    const sums = Float64Array.of(0, 2, 2, 4, 4);
    expect(groomFaceAt(sums, 0)).toBe(1);
    expect(groomFaceAt(sums, 2)).toBe(3);
    expect(groomFaceAt(sums, 3.99)).toBe(3);
    expect(() => groomFaceAt(sums, 4)).toThrow();
    expect(() => groomFaceAt(Float64Array.of(0), 0)).toThrow();
  });
  it('distinguishes absent from malformed authored channels', () => {
    const g = geometry();
    g.deleteAttribute('uv1');
    expect(() => readAuthoredGroom(g)).toThrow();
    g.deleteAttribute('uv2');
    expect(readAuthoredGroom(g)).toBeNull();
    g.dispose();
  });
});
