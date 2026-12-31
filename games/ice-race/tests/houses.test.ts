import { describe, expect, it } from 'vitest';
import { SIZES } from '../src/view/harbour-plan.ts';
import { isHouse, marked, measured } from '../../../arctic-engine/built/houses.ts';
import { rooted } from '../../../arctic-engine/built/weathered.ts';

const kinds = Object.keys(SIZES).filter(isHouse);
/** Level ground, and the slope of the village. */
const lands = [['level', () => 0], ['slope', (_: number, z: number) => -z * 0.22]] as const;

describe.each(lands)('houses on a %s', (_, land) => {
  it.each(kinds)('%s stays inside the place it has in the plan', (kind) => {
    const [half, front, back] = SIZES[kind];
    for (let n = 0; n < 6; n++) {
      const { corners, triangles } = measured(kind, n, land), x = Math.max(...corners.map((p) => Math.abs(p.x))), z = corners.map((p) => p.z), name = `${kind} ${n}`;
      expect(corners.every((p) => Number.isFinite(p.x + p.y + p.z)), name).toBe(true);
      // Snow drifts may lie a little further out.
      expect(x, name).toBeLessThan(half + 0.1); expect(Math.max(...z), name).toBeLessThan(front + 0.1); expect(-Math.min(...z), name).toBeLessThan(back + 0.1);
      expect(triangles, name).toBeLessThan(17_000);
    }
  });
});

it('marks the pieces of a house as `rooted` would find them', () => {
  const own = marked(), found = rooted(own.clone().deleteAttribute('spot').deleteAttribute('piece').deleteAttribute('span'));
  expect(Object.keys(found.attributes).sort()).toEqual(Object.keys(own.attributes).sort());
  const { spot, piece, span } = own.attributes, turn = (n: number, k: number) => Math.abs(piece!.getComponent(n, k));
  for (let n = 0; n < spot!.count; n++) for (let k = 0; k < 4; k++) {
    if (k < 3) { expect(spot!.getComponent(n, k)).toBeCloseTo(found.attributes.spot!.getComponent(n, k), 4); expect(turn(n, k)).toBeCloseTo(Math.abs(found.attributes.piece!.getComponent(n, k)), 2); }
    expect(span!.getComponent(n, k)).toBeCloseTo(found.attributes.span!.getComponent(n, k), 2);
  }
});
