import { Mesh, Object3D, type BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { dressFloes, RIM_HIGHEST, rimIce } from '../src/rendering/rim-ice';
import { edgeInfo, FLOE_MODELS, FLOE_SHAPES, type FloeModel } from '../src/simulation/shapes';

/** Flat snow that reaches a little past where the rules end, as the models do. */
const level = (model: FloeModel) => ({ at: (x: number, z: number) => (edgeInfo(FLOE_SHAPES[model].outline, x, z).inset > -0.15 ? FLOE_SHAPES[model].top : null) });

it('lays low blocks along the rim, in the snow, and leaves the middle free', () => {
  for (const model of FLOE_MODELS) {
    const { outline, top } = FLOE_SHAPES[model], g = rimIce(model, level(model)), at = g.attributes.position!;
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y, model).toBeLessThanOrEqual(top + RIM_HIGHEST + 1e-6);
    expect(g.boundingBox!.max.y, model).toBeGreaterThan(top + 0.05);
    expect(g.index!.count / 3, model).toBeLessThan(8000);
    // Most floes are far away, and a course has ten.
    expect(rimIce(model, level(model), true).index!.count / 3, model).toBeLessThan(2000);
    for (let i = 0; i < at.count; i++) {
      const { inset } = edgeInfo(outline, at.getX(i), at.getZ(i));
      expect(inset, model).toBeGreaterThan(-0.35); expect(inset, model).toBeLessThan(0.75);
    }
    for (const a of Object.values(g.attributes)) expect(Array.from(a.array).every(Number.isFinite)).toBe(true);
  }
});

it('is always the same, and is shared by floes of one model', () => {
  const model = 'ice-floe-a' as const, roots = [new Object3D(), new Object3D()], of = (o: Object3D): BufferGeometry => (o.children[0]!.children[0] as Mesh).geometry;
  dressFloes(roots.map((root) => ({ model, root })), new Map([[model, level(model)]]));
  expect(of(roots[0]!)).toBe(of(roots[1]!));
  expect(Array.from(rimIce(model, level(model)).attributes.position!.array)).toEqual(Array.from(of(roots[0]!).attributes.position!.array));
});
