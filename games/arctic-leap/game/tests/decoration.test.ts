import { describe, expect, test } from 'vitest';
import { SCENERY } from '../src/rendering/scenery';
import { fishPose, floePose } from '../src/simulation/course';
import { createRandom, headingOf, wrapAngle } from '../src/simulation/math';
import { edgeInfo, FLOE_SHAPES, ICE_EDGE, type FloeModel } from '../src/simulation/shapes';
import { CALM, CLEARANCE, decorate, ICE_TOP, icePose, iceTop, placeHorizon, routeDistance, spare } from '../src/world/decoration';
import { DEFAULT_SEED, LAUNCH_SEED, generateCourse } from '../src/world/generate';

const courses = [1, 3, 7, DEFAULT_SEED, LAUNCH_SEED].map((seed) => generateCourse(seed));
// A and B are both measured with the wider of the two.
const edge = (model: FloeModel) => Math.max(...ICE_EDGE[model], ...(model === 'ice-floe-a' ? ICE_EDGE['ice-floe-b'] : []));

describe.each(courses.map((course) => [course.seed, course] as const))('scenery of seed %i', (_, course) => {
  // The part shown now, and the whole course.
  describe.each([['the first floes', undefined], ['the whole course', Infinity]])('drifting ice around %s', (_name, floes) => {
    const { ice } = decorate(course, floes);

    test('is small, low and tilted, so it never looks like a place to land', () => {
      expect(ice.length).toBeGreaterThan(80);
      for (const p of ice) {
        expect(p.size).toBeGreaterThanOrEqual(0.09);
        expect(p.size).toBeLessThanOrEqual(0.9);
        expect(iceTop(p)).toBeLessThanOrEqual(ICE_TOP);
        expect(p.height).toBeGreaterThan(0.02);
        expect(p.tilt).toBeGreaterThan(0.03);
        if (routeDistance(course, p.x, p.z) < CLEARANCE.small) expect(p.size).toBeLessThan(CLEARANCE.smallSize);
      }
    });

    test('keeps clear of floes, jumps and fish through four minutes of drift', () => {
      let floe = Infinity, fish = Infinity, hop = Infinity;
      for (let t = 0; t <= 240; t += 1.5) {
        const poses = course.floes.map((f) => ({ ...floePose(f, t), edge: edge(f.model) })), swimmers = course.fish.map((f) => fishPose(f, t));
        for (const piece of ice) {
          const p = icePose(piece, t), radius = piece.size / 2;
          for (const f of poses) floe = Math.min(floe, Math.hypot(p.x - f.x, p.z - f.z) - f.edge - radius);
          for (const s of swimmers) fish = Math.min(fish, Math.hypot(p.x - s.x, p.z - s.z) - radius);
          for (let i = 0; i + 1 < poses.length; i++) {
            const a = poses[i]!, b = poses[i + 1]!, u = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)));
            hop = Math.min(hop, Math.hypot(p.x - a.x - (b.x - a.x) * u, p.z - a.z - (b.z - a.z) * u) - radius);
          }
        }
      }
      expect(floe).toBeGreaterThanOrEqual(CLEARANCE.floe);
      expect(fish).toBeGreaterThanOrEqual(CLEARANCE.fish);
      expect(hop).toBeGreaterThanOrEqual(3.4);
      for (const p of ice) expect(spare(course, p.x, p.z, p.sway + p.size / 2)).toBeGreaterThanOrEqual(0);
    });
  });

  test('icebergs stay off the route and leave the view behind the finish open', () => {
    const { nearBergs, farBergs } = decorate(course), end = course.floes.at(-1)!.anchor, before = course.floes.at(-2)!.anchor;
    const arrival = headingOf(end.x - before.x, end.z - before.z);
    expect(nearBergs).toHaveLength(4);
    expect(farBergs.length).toBeGreaterThanOrEqual(10);
    for (const b of nearBergs) expect(routeDistance(course, b.x, b.z) - b.radius).toBeGreaterThanOrEqual(CLEARANCE.berg);
    for (const b of farBergs) expect(routeDistance(course, b.x, b.z)).toBeGreaterThan(100);
    for (const b of [...nearBergs, ...farBergs]) expect(Math.abs(wrapAngle(headingOf(b.x - end.x, b.z - end.z) - arrival))).toBeGreaterThan(0.2);
    expect(new Set(farBergs.map((b) => b.kind)).size).toBe(4);
  });

  test('the flag stands on the last floe, away from its middle', () => {
    const { flag } = decorate(course), { outline } = FLOE_SHAPES[course.floes.at(-1)!.model];
    expect(edgeInfo(outline, flag.x, flag.z).inset).toBeGreaterThan(0.2);
    expect(Math.hypot(flag.x, flag.z)).toBeGreaterThan(0.95);
  });
});

test('the same seed gives the same scenery, and other seeds give other scenery', () => {
  expect(decorate(courses[0]!)).toEqual(decorate(generateCourse(1)));
  expect(decorate(courses[0]!).ice).not.toEqual(decorate(courses[1]!).ice);
});

test('decorating leaves the course untouched', () => {
  const course = generateCourse(7), plain = JSON.stringify(course);
  decorate(course, Infinity);
  expect(JSON.stringify(course)).toBe(plain);
  expect(JSON.stringify(generateCourse(7))).toBe(plain);
});

test('showing ice around more floes does not move the rest of the scenery', () => {
  const { ice: _few, ...some } = decorate(courses[0]!, 3), { ice: _many, ...all } = decorate(courses[0]!, Infinity);
  expect(all).toEqual(some);
});

test('lower graphics levels show fewer of the same pieces', () => {
  expect(SCENERY.low.ice).toBeLessThan(SCENERY.medium.ice);
  expect(SCENERY.medium.ice).toBeLessThan(SCENERY.high.ice);
  expect(SCENERY.low.farBergs).toBeLessThan(SCENERY.medium.farBergs);
  expect(SCENERY.medium.farBergs).toBeLessThan(SCENERY.high.farBergs);
});

test('horizon layout selection yields distinct glacier and headland compositions at fixed cost', () => {
  // Select each layout explicitly, including the extreme jitter/scale values.
  const layouts = [0.1, 0.5, 0.9].map((pick) => placeHorizon(0, () => pick));
  expect(new Set(layouts.map((h) => JSON.stringify(h.glaciers))).size).toBe(3);
  expect(new Set(layouts.map((h) => JSON.stringify(h.headlands))).size).toBe(3);
  expect(layouts[0]!.glaciers[0]!.bearing).toBeLessThan(0);
  expect(layouts[1]!.glaciers[0]!.bearing).toBeGreaterThan(0);
  for (const pick of [0.1, 0.5, 0.9]) for (const extreme of [0, 0.999999]) {
    let calls = 0;
    const h = placeHorizon(2.8, () => ++calls === 2 ? pick : extreme);
    expect(h.glaciers).toHaveLength(3);
    expect(h.headlands).toHaveLength(4);
    // Include the panorama painter's soft edges and maximum ragged-edge jitter.
    for (const a of h.glaciers) expect(Math.abs(wrapAngle(a.bearing - h.calm)) - a.half).toBeGreaterThan(CALM + 0.105);
    for (const a of h.headlands) expect(Math.abs(wrapAngle(a.bearing - h.calm)) - a.half).toBeGreaterThan(CALM + 0.175);
  }
});

test('horizon landmarks are deterministic and rotate with the course bearing', () => {
  for (const seed of [1, 7, 17, 91]) {
    const a = placeHorizon(0, createRandom(seed)), b = placeHorizon(2.9, createRandom(seed));
    expect(a).toEqual(placeHorizon(0, createRandom(seed)));
    expect(a.seed).toBe(b.seed);
    const aa = [...a.glaciers, ...a.headlands], bb = [...b.glaciers, ...b.headlands];
    for (let i = 0; i < aa.length; i++) {
      expect(aa[i]!.half).toBe(bb[i]!.half);
      expect(wrapAngle(bb[i]!.bearing - aa[i]!.bearing)).toBeCloseTo(2.9, 10);
    }
  }
});
