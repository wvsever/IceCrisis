import { describe, expect, test } from 'vitest';
import { discPlaces } from '../../../../arctic-engine/gpu/shadow-filter.ts';
import { EDGE, edgeShare, SOFT_SHADOW, sunDepthMetres, sunShadowFilter } from '../../../../arctic-engine/light/sun-shadow-filter.ts';
import { createDaylightSun } from '../src/rendering/webgpu-lighting';
import { SUN_FILTER_METRES } from '../../../../arctic-engine/light/stable-sun-shadow.ts';
import { QUALITY } from '../src/rendering/quality';

describe('edge of the shadows on the ice', () => {
  test('is tight where something stands and widens with the distance, within bounds', () => {
    expect(edgeShare(0)).toBe(EDGE.least);
    expect(edgeShare(1)).toBeGreaterThan(edgeShare(0.4));
    expect(edgeShare(50)).toBe(EDGE.most);
    expect(edgeShare(0) * SUN_FILTER_METRES).toBeLessThan(0.012);
    expect(edgeShare(50) * SUN_FILTER_METRES).toBeLessThan(0.12);
  });

  test('uses the same even places for every pixel, close to each other seen along any edge', () => {
    const places = discPlaces(16), texels = (EDGE.most * SUN_FILTER_METRES * QUALITY.high.shadowSize) / 32;
    expect(discPlaces(16)).toEqual(places);
    expect(places.every(([x, y]) => Math.hypot(x, y) <= 1)).toBe(true);
    // Seen along any edge, even the widest, no two neighbours lie far apart, so that the edge does not fall into steps.
    for (let a = 0; a < Math.PI; a += 0.1) {
      const line = places.map(([x, y]) => x * Math.cos(a) + y * Math.sin(a)).sort((p, q) => p - q);
      const inner = line.slice(1).map((v, i) => v - line[i]!).slice(2, -2);
      expect(Math.max(...inner) * texels).toBeLessThan(5);
    }
  });

  test('is the filter of the sun of every quality', () => {
    expect(SOFT_SHADOW).toBeTruthy();
    for (const quality of Object.values(QUALITY)) {
      const sun = createDaylightSun(quality);
      expect((sun.shadow as { filterNode?: unknown }).filterNode).toBeTypeOf(typeof sunShadowFilter(10));
      expect(sunDepthMetres(sun.shadow)).toBe(69);
      sun.shadow.dispose();
    }
  });
});
