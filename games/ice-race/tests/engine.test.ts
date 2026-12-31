import { expect, it } from 'vitest';
import * as film from '../../../arctic-engine/picture/film.ts';
import * as picture from '../../../arctic-engine/picture/picture.ts';
import * as light from '../../../arctic-engine/sky/light.ts';
import * as noise from '../../../arctic-engine/tsl/noise.ts';
import { FILM } from '../src/view/film.ts';
import { NOW } from '../src/view/light.ts';
import { NOISE } from '../src/view/noise.ts';
import { PICTURE } from '../src/view/picture.ts';

// Two copies would each keep their own state: a black picture, or a landscape in the wrong light. See issue #941.
it('has one of each thing that the engine shares, whichever path leads to it', () => {
  expect(FILM).toBe(film.FILM); expect(NOW).toBe(light.NOW); expect(NOISE).toBe(noise.NOISE); expect(PICTURE).toBe(picture.PICTURE);
});
