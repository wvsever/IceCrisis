import { BoxGeometry, Group, Mesh, PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { createPlaceholder } from '../src/assets/placeholders';
import { pawAbove, SnowLevel, snowUnder, weightOnIce } from '../src/rendering/snow-level';
import { DT, RECOVERY } from '../src/simulation/constants';
import { FLOE_SHAPES } from '../src/simulation/shapes';

/** A sloping top, 2 m wide, that rises 0.05 m for every metre along x and is 0.3 m high in the middle. */
function slope() {
  const top = new PlaneGeometry(2, 2, 4, 4).rotateX(-Math.PI / 2);
  for (let i = 0; i < top.attributes.position!.count; i++) top.attributes.position!.setY(i, 0.3 + 0.05 * top.attributes.position!.getX(i));
  return new Mesh(top);
}

it('the ice takes over the weight of a climbing bear bit by bit, and has all of it before the climb ends', () => {
  const at = (time: number) => weightOnIce({ mode: 'climb', climb: { time, from: { x: 0, z: 0 }, to: { x: 0, z: 0 } } });
  expect([at(0), at(0.6)]).toEqual([0, 0]);
  for (let t = 0; t < RECOVERY.climbTime; t += DT) { expect(at(t + DT)).toBeGreaterThanOrEqual(at(t)); expect(at(t + DT) - at(t)).toBeLessThan(0.1); }
  expect(at(RECOVERY.climbTime - 0.1)).toBe(1);
  expect(['swim', 'air', 'ice'].map((mode) => weightOnIce({ mode: mode as 'ice', climb: { time: 0, from: { x: 0, z: 0 }, to: { x: 0, z: 0 } } }))).toEqual([0, 0, 1]);
});

describe('height of the visible snow', () => {
  it('follows a slope and knows nothing beside the floe', () => {
    const level = new SnowLevel(slope());
    for (const [x, z] of [[0, 0], [0.5, -0.3], [-0.71, 0.62]] as const) expect(level.at(x, z)).toBeCloseTo(0.3 + 0.05 * x, 5);
    expect(level.at(1.5, 0)).toBeNull();
    expect(level.at(40, 0)).toBeNull();
  });

  it('carries a paw over a crack, and leaves it on a slope', () => {
    const cracked = new Group();
    for (const side of [-1, 1]) { const half = new Mesh(new BoxGeometry(1, 0.3, 2)); half.position.set(0.04 + side * 0.54, 0.15, 0); cracked.add(half); }
    const bottom = new Mesh(new BoxGeometry(2, 0.1, 2));
    bottom.position.y = 0.15;
    cracked.add(bottom);
    const level = new SnowLevel(cracked);
    expect(level.at(0.04, 0)! - 0.3).toBeLessThan(-0.09);
    expect(pawAbove(level, 0.04, 0, 0.3)).toBeGreaterThan(-0.04);
    expect(pawAbove(level, 0.6, 0, 0.3)).toBeCloseTo(0, 5);
    const sloping = new SnowLevel(slope());
    for (const x of [-0.5, 0, 0.6]) expect(pawAbove(sloping, x, 0.1, 0.3)).toBeCloseTo(0.05 * x, 5);
  });

  it('takes the highest surface and is not misled by where the floe drifts', () => {
    const floe = new Group(), box = new Mesh(new BoxGeometry(2, 0.5, 2));
    box.position.y = 0.1;
    floe.add(box);
    floe.position.set(30, 0, -12);
    floe.rotation.y = 0.8;
    expect(new SnowLevel(floe).at(0.2, 0.4)).toBeCloseTo(0.35, 5);
  });

  it('gives the mean under the paws, turned with the bear, and ignores cracks and rims', () => {
    const level = new SnowLevel(slope());
    // Heading along z the paws lie evenly around the middle; along x the hind paws reach further back.
    expect(snowUnder(level, 0.2, 0, 0, 0.3)).toBeCloseTo(0.01, 4);
    expect(snowUnder(level, 0.2, 0, Math.PI / 2, 0.3)).toBeCloseTo(0.05 * (0.2 - 0.03), 4);
    expect(snowUnder(level, 5, 5, 0, 0.3)).toBe(0);
    expect(snowUnder(level, 0, 0, 0, 1)).toBeCloseTo(-0.06, 5);
  });

  it('leaves the temporary floes alone, which are as flat as the rules', () => {
    for (const model of ['ice-floe-a', 'ice-floe-b'] as const) {
      expect(snowUnder(new SnowLevel(createPlaceholder(model)), 0.3, -0.2, 1, FLOE_SHAPES[model].top)).toBeCloseTo(0, 5);
    }
  });
});
