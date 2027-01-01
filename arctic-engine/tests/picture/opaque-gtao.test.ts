import { expect, it } from 'vitest';
import { validateOpaqueGtao } from '../../picture/opaque-gtao.ts';

const settings = { radius: 0.25, thickness: 0.12, samples: 16, strength: 0.55 };

it('admits existing full-resolution review settings and a neutral comparison', () => {
  expect(() => validateOpaqueGtao(settings)).not.toThrow();
  expect(() => validateOpaqueGtao({ ...settings, samples: 32, strength: 0 })).not.toThrow();
});

it('rejects invalid or unbounded settings before allocating a graph', () => {
  for (const invalid of [
    { radius: 0 }, { radius: Infinity }, { thickness: 0 }, { thickness: 0.5 },
    { samples: 0 }, { samples: 1.5 }, { samples: 65 }, { samples: NaN },
    { strength: -0.1 }, { strength: 1.1 }, { strength: NaN },
  ]) expect(() => validateOpaqueGtao({ ...settings, ...invalid })).toThrow(RangeError);
});
