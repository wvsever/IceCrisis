import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { AURORA, DAYLIGHT, GOLDEN_HOUR, OVERCAST, VPT_NEUTRAL } from '../src/rendering/light';
import { SOLAR_EXTINCTION, solarAirMass, solarDiscTransmission } from '../src/rendering/solar-transmittance';

describe('AR-07.2 differential solar extinction', () => {
  it('uses a bounded spherical shell path rather than a singular secant at the horizon', () => {
    const { radius: r, effectiveHeight: h } = SOLAR_EXTINCTION;
    expect(solarAirMass(1)).toBeCloseTo(1, 13);
    expect(solarAirMass(0)).toBeCloseTo(Math.sqrt(h * (2 * r + h)) / h, 12);
    expect(solarAirMass(-1)).toBe(solarAirMass(0));
    expect(solarAirMass(2)).toBe(solarAirMass(1));
    for (let i = 0; i < 100; i++) expect(solarAirMass(i / 100)).toBeGreaterThan(solarAirMass((i + 1) / 100));
  });

  it('matches the independent geometric ray-shell intersection', () => {
    const { radius: r, effectiveHeight: h } = SOLAR_EXTINCTION;
    for (const mu of [0, 0.02, 0.14, 0.5, 0.9, 1]) {
      const expected = (Math.sqrt(r * r * mu * mu + h * (2 * r + h)) - r * mu) / h;
      expect(solarAirMass(mu)).toBeCloseTo(expected, 10);
    }
  });

  it('preferentially attenuates shorter wavelengths without boosting authored radiance', () => {
    const [red, green, blue] = solarDiscTransmission(GOLDEN_HOUR);
    expect(red).toBeLessThan(1);
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
    expect(blue).toBeGreaterThan(0);
    const at = (y: number) => solarDiscTransmission({
      ...GOLDEN_HOUR, sun: { ...GOLDEN_HOUR.sun, direction: new Vector3(Math.sqrt(1 - y * y), y, 0) },
    });
    expect(at(0)[2]).toBeLessThan(blue);
    expect(at(DAYLIGHT.sun.direction.y)).toEqual([1, 1, 1]);
    expect(at(1)).toEqual([1, 1, 1]);
  });

  it('preserves daylight, overcast, lunar and neutral inspection palettes', () => {
    for (const profile of [DAYLIGHT, OVERCAST, AURORA, VPT_NEUTRAL])
      expect(solarDiscTransmission(profile)).toEqual([1, 1, 1]);
  });
});
