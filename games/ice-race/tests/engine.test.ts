import { expect, it } from 'vitest';
import * as light from '../../../arctic-engine/sky/light.ts';
import * as noise from '../../../arctic-engine/tsl/noise.ts';
import { NOW } from '../../../arctic-engine/sky/light.ts';
import { NOISE } from '../../../arctic-engine/tsl/noise.ts';

// Two copies would each keep their own state: a landscape in the wrong light. See issue #941.
it('has one of each thing that the engine shares, whichever path leads to it', () => {
  expect(NOW).toBe(light.NOW); expect(NOISE).toBe(noise.NOISE);
});
