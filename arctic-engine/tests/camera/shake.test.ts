import { expect, it } from 'vitest';
import { Shake } from '../../camera/shake.ts';

it('fades, keeps the strongest jolt, and stands still after it', () => {
  const shake = new Shake({ most: 1, fade: 2, reach: 0.1, pace: [1, 2] }), up = () => shake.step(0.1, Math.PI / 4)[1]; expect(up()).toBe(0);
  shake.add(5); expect(up()).toBeCloseTo(0.08); shake.add(0.2); expect(up()).toBeCloseTo(0.06); for (let n = 0; n < 9; n++) up(); expect(up()).toBe(0); shake.add(1); shake.stop(); expect(up()).toBe(0);
});
