import { expect, it } from 'vitest';
import { glacier } from '../src/sim/glacier';
import { blocks, SHORE } from '../src/view/nature-blocks';

it('the broken slabs of the ledges stay inside the ice that the rules know, below its tops', () => {
  const { mass } = glacier(), p = blocks(SHORE).attributes.position!, out: number[][] = [];
  const solid = (v: number[]) => mass.solid(...(v.map((c, a) => { const l = mass.lines[a]!; let n = -1; while (n + 1 < l.length && l[n + 1]! <= c) n++; return n; }) as [number, number, number]));
  for (let n = 0; n < p.count; n++) { const at = [p.getX(n), p.getY(n), p.getZ(n)]; if (!solid(at)) out.push(at); }
  expect(p.count).toBeGreaterThan(5000); expect(p.count / 3).toBeLessThan(9000); expect(out.slice(0, 5)).toEqual([]);
});
