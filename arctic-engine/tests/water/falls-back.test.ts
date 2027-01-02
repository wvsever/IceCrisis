import { expect, it } from 'vitest';
import { FallsBack } from '../../water/falls-back.ts';

it('lets every handful of a splash come down once, around it, and sooner for a small one', () => {
  const fallen = (size: number) => { const seen: [number, number, number][] = []; let now = 0; const back = new FallsBack((x, z) => seen.push([x - 5, z + 3, now])); back.from(5, -3, size); back.update(0); expect(seen).toHaveLength(0); for (let n = 0; n < 180; n++) { now += 1 / 60; back.update(1 / 60); } return seen; };
  const cub = fallen(0.6), bear = fallen(1.3), last = (all: [number, number, number][]) => Math.max(...all.map(([, , t]) => t)), far = (all: [number, number, number][]) => Math.max(...all.map(([x, z]) => Math.hypot(x, z)));
  expect(cub).toHaveLength(16); expect(bear).toHaveLength(16); expect(far(bear)).toBeLessThan(1.7); expect(Math.min(...bear.map(([x, z]) => Math.hypot(x, z)))).toBeGreaterThan(0.6); expect(Math.min(...bear.map(([, , t]) => t))).toBeGreaterThan(0.4);
  expect(last(cub)).toBeLessThan(0.75); expect(far(cub)).toBeLessThan(1.2);
});
