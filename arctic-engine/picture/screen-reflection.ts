/** Screen-space reflection visibility in standard (non-reversed) WebGPU clip space.
 * No targets, history, scene draws or implicit material eligibility. The caller
 * supplies a resolved opaque depth field and the actual submitted projection.
 */
import type { Node } from 'three/webgpu';
import { Break, float, If, Loop, min, smoothstep, vec2, vec4 } from 'three/tsl';

type Float = Node<'float'>;
type Vec2 = Node<'vec2'>;
type Vec3 = Node<'vec3'>;
type Matrix = Node<'mat4'>;

export interface ScreenReflectionSettings {
  /** View-space metres measured along a unit reflected ray. */
  readonly distance: number;
  /** Start beyond the receiver; the caller must also offset the origin along its normal. */
  readonly bias: number;
  /** Maximum accepted depth separation in metres. */
  readonly thickness: number;
  readonly steps: number;
}

export function validateScreenReflection(s: ScreenReflectionSettings) {
  if (![s.distance, s.bias, s.thickness].every(Number.isFinite) ||
      s.bias <= 0 || s.distance <= s.bias || s.thickness <= 0 ||
      s.thickness > s.distance || !Number.isInteger(s.steps) || s.steps < 2 || s.steps > 64)
    throw new RangeError('Invalid screen reflection settings');
}

/** Returns (hit UV, travel metres, confidence). All zeros on a miss.
 * origin and unit direction are view-space; projection is the exact current
 * native projection, including any jitter. readDepth must return positive
 * view-space distance (-viewZ) for opaque geometry, zero for clear/invalid
 * pixels, sampled at the provided top-left UV with explicit LOD or texel load.
 * A front-to-back crossing is required; starting behind a surface is not a hit.
 * Fixed bounded work, early exit, four binary refinement steps. Confidence
 * fades at image borders, at the range limit, and for rough receivers.
 * This is a geometric query, not a complete specular lighting contribution.
 */
export function screenReflection(
  origin: Vec3, direction: Vec3, roughness: Float, projection: Matrix,
  readDepth: (uv: Vec2) => Float, settings: ScreenReflectionSettings,
) {
  validateScreenReflection(settings);
  const { distance, bias, thickness, steps } = settings;
  const stride = (distance - bias) / steps;
  const result = vec4(0).toVar(), lo = float(bias).toVar(), hi = float(bias).toVar();
  const armed = float(0).toVar(), bracketed = float(0).toVar();
  const project = (travel: Float) => {
    const p = origin.add(direction.mul(travel)).toVar();
    const clip = projection.mul(vec4(p, 1)).toVar(), ndc = clip.xyz.div(clip.w.max(1e-6)).toVar();
    const uv = vec2(ndc.x.mul(0.5).add(0.5), float(0.5).sub(ndc.y.mul(0.5))).toVar();
    const valid = clip.w.greaterThan(1e-6).and(ndc.z.greaterThanEqual(0)).and(ndc.z.lessThan(1))
      .and(uv.x.greaterThanEqual(0)).and(uv.x.lessThan(1))
      .and(uv.y.greaterThanEqual(0)).and(uv.y.lessThan(1));
    return { uv, z: p.z.negate(), valid };
  };
  If(roughness.lessThan(0.8), () => {
    Loop({ start: 0, end: steps + 1, type: 'int', condition: '<' }, ({ i }: { i: Node<'int'> }) => {
      const t = float(i).mul(stride).add(bias).toVar(), p = project(t);
      If(p.valid.not(), () => { Break(); });
      const d = readDepth(p.uv).toVar(), gap = d.sub(p.z).toVar();
      If(d.lessThanEqual(0), () => { armed.assign(0); }).ElseIf(gap.greaterThan(0), () => {
        lo.assign(t); armed.assign(1);
      }).Else(() => {
        If(armed.greaterThan(0), () => {
          hi.assign(t);
          bracketed.assign(1);
          // Do not look through the first opaque crossing for another hit.
          Break();
        });
        armed.assign(0);
      });
    });
    // Keep refinement outside the coarse loop. A single bounded shader loop
    // avoids duplicating the projection and depth-query graph four times.
    If(bracketed.greaterThan(0), () => {
      const okay = float(1).toVar();
      Loop({ start: 0, end: 4, type: 'int', condition: '<' }, () => {
        const mid = lo.add(hi).mul(0.5).toVar(), q = project(mid);
        If(q.valid, () => {
          const depth = readDepth(q.uv).toVar();
          If(depth.lessThanEqual(0), () => { okay.assign(0); Break(); })
            .ElseIf(depth.greaterThan(q.z), () => { lo.assign(mid); })
            .Else(() => { hi.assign(mid); });
        }).Else(() => { okay.assign(0); Break(); });
      });
      const q = project(hi);
      If(q.valid.and(okay.greaterThan(0)), () => {
        const depth = readDepth(q.uv).toVar(), separation = q.z.sub(depth).toVar();
        If(depth.greaterThan(0).and(separation.greaterThanEqual(0)).and(separation.lessThanEqual(thickness)), () => {
          const edge = min(min(q.uv.x, q.uv.x.oneMinus()), min(q.uv.y, q.uv.y.oneMinus()));
          const confidence = smoothstep(0, 0.05, edge)
            .mul(smoothstep(distance * 0.75, distance, hi).oneMinus())
            .mul(smoothstep(0.35, 0.8, roughness).oneMinus());
          result.assign(vec4(q.uv, hi, confidence));
        });
      });
    });
  });
  return result;
}
