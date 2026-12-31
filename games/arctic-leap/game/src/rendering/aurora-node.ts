import type { Node } from 'three/webgpu';
import { exp, float, Fn, If, Loop, mix, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { AURORA_STEPS } from './aurora';
import { skyNoise2D as skyNoise } from '../../../../../arctic-engine/tsl/value-noise.ts';

type Float = Node<'float'>;
type Vec2 = Node<'vec2'>;
type Vec3 = Node<'vec3'>;

/** Steps up through the curtains at this much cloud detail, the same as WebGL takes at that graphics level. The light on
 * the ice needs no more than the fewest. Never unbounded, whatever is asked. */
export function auroraSteps(detail: number, display: boolean): number {
  if (!display || !Number.isFinite(detail) || detail < 5) return AURORA_STEPS.low;
  return detail < 6 ? AURORA_STEPS.medium : AURORA_STEPS.high;
}

/** Less light than this in one step cannot be seen, so the rest of the step is left out. */
const UNSEEN = 1e-4;

/** `AURORA_GLSL` of aurora.ts as nodes: change the two together. The game draws the same curtains in the same place with
 * both renderers; `time` is in seconds of the game. In x how much light, in y how far along the curtain. */
const curtain = Fn(([at, soft, t]: [Vec2, Float, Float]) => {
  const p = at.toVar();
  p.y.addAssign(skyNoise(vec2(p.x.mul(0.28).add(t.mul(0.010)), 3.7)).sub(0.5).mul(3.3));
  p.addAssign(vec2(skyNoise(p.mul(0.9).add(vec2(t.mul(0.021), 1))).sub(0.5), skyNoise(p.mul(0.9).add(vec2(7, t.mul(0.017)))).sub(0.5)).mul(0.84));
  p.y.addAssign(sin(p.x.mul(5).add(t.mul(0.12)).add(skyNoise(p.mul(0.6)).mul(3))).mul(0.10));
  const row = p.y.div(1.9).toVar(), id = row.floor().toVar(), across = row.sub(id).sub(0.5).mul(1.9).toVar();
  const sheet = exp(across.abs().negate().mul(across.lessThan(0).select(mix(float(17), float(4), soft), mix(float(8), float(3), soft))));
  const light = sheet.toVar();
  If(light.greaterThan(UNSEEN), () => {
    light.mulAssign(smoothstep(0.30, 0.75, skyNoise(vec2(p.x.mul(0.38).sub(t.mul(0.016)).add(id.mul(13.7)), id.mul(5.1).add(t.mul(0.006))))));
  });
  return vec2(light, p.x.add(id.mul(31)));
});

const tint = (up: Float) => mix(vec3(0.10, 1.00, 0.42), vec3(0.46, 0.20, 0.72), smoothstep(0.30, 0.95, up));

/** The curtains as the sky shows them, for a direction of length 1; `light` is their brightness in the profile. */
export const auroraNode = (direction: Vec3, time: Float, light: number, steps: number) => Fn(() => {
  const d = direction.toVar(), sum = vec3(0).toVar();
  If(d.y.greaterThan(0.02), () => {
    const slant = d.xz.div(d.y.add(0.10)).toVar();
    // Belongs to the direction and not to the pixel, so that the curtains hold still when the camera turns.
    const jitter = skyNoise(d.xz.mul(16).add(d.y.mul(11))).mul(0.30).add(0.35).toVar();
    Loop(steps, ({ i }) => {
      const up = float(i).add(jitter).div(steps).toVar(), fade = smoothstep(0, 0.05, up).mul(exp(up.mul(-3.3)));
      const c = curtain(slant.mul(up.mul(0.85).add(1)), float(0), time).toVar();
      const seen = c.x.mul(fade).toVar();
      If(seen.greaterThan(UNSEEN), () => {
        const ray = smoothstep(0.25, 0.85, skyNoise(vec2(c.y.mul(9), time.mul(0.05))).mul(0.6).add(skyNoise(vec2(c.y.mul(27), time.mul(0.09))).mul(0.4))).mul(0.65).add(0.35);
        sum.addAssign(tint(up).mul(seen.mul(mix(float(1), ray, smoothstep(0, 0.3, up)))));
      });
    });
    sum.mulAssign(smoothstep(0.02, 0.09, d.y).mul(4.2 * light / steps));
  });
  return sum;
})();

/** One wide, even step without rays, as rough water shows them. */
export const auroraSoftNode = (direction: Vec3, time: Float, light: number) => Fn(() => {
  const d = direction.toVar();
  return vec3(0.12, 0.95, 0.45).mul(curtain(d.xz.div(d.y.add(0.10)).mul(1.15), float(1), time).x).mul(smoothstep(0.02, 0.09, d.y)).mul(0.32 * light);
})();
