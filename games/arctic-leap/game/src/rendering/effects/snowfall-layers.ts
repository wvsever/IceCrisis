import { float, instanceIndex, mix, step, uint, vec3 } from 'three/tsl';

/** The snow falls in three depths: a fine flurry far away, flakes around the bear, and a few close to the eye.
 * Every flake moves through a box of this size, in metres, that is centred so far ahead of the eye. */
export const LAYERS = {
  near: { box: [5, 4.4, 5], ahead: 1.9, below: 0 },
  middle: { box: [17, 7, 17], ahead: 6, below: 0.5 },
  far: { box: [54, 18, 54], ahead: 23, below: -3 },
} as const;
/** Of every 64 flakes this many are near and at a middle distance, so that any number of flakes has the same mixture. */
export const NEAR = 1, MIDDLE = 22;

/** The numbers of the depth to which this flake belongs. */
export function snowLayer() {
  const place = float(instanceIndex.mod(uint(64))), near = float(1).sub(step(NEAR - 0.5, place)), far = step(NEAR + MIDDLE - 0.5, place);
  const { near: n, middle: m, far: f } = LAYERS;
  return {
    near, far,
    box: mix(mix(vec3(...m.box), vec3(...n.box), near), vec3(...f.box), far),
    ahead: mix(mix(float(m.ahead), float(n.ahead), near), float(f.ahead), far),
    below: mix(mix(float(m.below), float(n.below), near), float(f.below), far),
  };
}
