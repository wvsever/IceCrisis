import { expect, it } from 'vitest';
import { glacier } from '../src/sim/glacier';
import { surface, type Spot } from '../src/view/terrain';

it('no icicle hangs loose from the ice as it is drawn, also along the open edge at the top', () => {
  const lips: Spot[] = [], eaves: Spot[] = [], { mass } = glacier(), drawn = new Map<string, number[][]>(), cell = (p: readonly number[], a = 0, b = 0, c = 0) => `${Math.floor(p[0]!) + a},${Math.floor(p[1]!) + b},${Math.floor(p[2]!) + c}`;
  for (const g of surface(mass, { x: [-40, 60], y: [-6, 17], z: [-30, 84], fine: 0.6, lips, eaves })) { const q = g.attributes.position!; for (let n = 0; n < q.count; n++) { const p = [q.getX(n), q.getY(n), q.getZ(n)], k = cell(p), list = drawn.get(k); if (list) list.push(p); else drawn.set(k, [p]); } }
  const loose = ({ at }: Spot) => { for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) if (drawn.get(cell(at, a, b, c))?.some((p) => Math.hypot(p[0]! - at[0], p[1]! - at[1], p[2]! - at[2]) <= 0.51)) return false; return true; };
  expect(lips.length).toBeGreaterThan(500); expect(eaves.length).toBeGreaterThan(500);
  expect([...lips, ...eaves].filter(loose)).toHaveLength(0);
}}, 30_000);
