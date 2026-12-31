import { attribute, mix, positionGeometry, smoothstep, storage, uint, uniform, vec3 } from 'three/tsl';
import type { NativeFurGuides } from './fur-motion-compute';
import { strandPositionNode } from './strand-ribbons';
import type { createNativeStrandSkin } from './strand-skin-compute';

type StrandSkin = ReturnType<typeof createNativeStrandSkin>;

/** Native consumer of AR-02's stable roots and AR-03's computed guides.
 * With a prepared skin frame, apply secondary motion in the posed mesh-local
 * frame after skeletal attachment. Without one, use the rest-space witness.
 * Guide forcing must already be expressed in that mesh's local horizontal axes.
 * Both storage views belong to the same admitted renderer session. */
export function dynamicStrandPosition(guides: NativeFurGuides, skin?: StrandSkin) {
  const values = storage(guides.attribute, 'vec4').toReadOnly();
  const alpha = uniform(1), strength = uniform(1), wetness = uniform(0), waterline = uniform(0), snow = uniform(0);
  const restRoot = attribute('strandRoot', 'vec3'), restNormal = attribute('strandNormal', 'vec3').normalize();
  const restGroom = attribute('strandGroom', 'vec3');
  const frame = skin?.frameNode();
  const normal = frame ? frame.normal : restNormal, groom = frame ? frame.groom : restGroom;
  const t = positionGeometry.y;
  const length = groom.length(), standing = groom.dot(normal).max(0);
  // Stable regional classification and waterline coverage remain tied to
  // authored rest-space identity, not to animation-dependent height.
  const restStanding = restGroom.dot(restNormal).max(0);
  const short = mix(values.element(uint(2)).xy, values.element(uint(0)).xy, alpha);
  const long = mix(values.element(uint(3)).xy, values.element(uint(1)).xy, alpha);
  const regional = mix(short, long, smoothstep(0.006, 0.025, restStanding));
  const displacement = vec3(regional.x, 0, regional.y);
  const tangent = displacement.sub(normal.mul(displacement.dot(normal)));
  // Roots stay attached; tangential motion cannot push directly into the
  // local tangent plane. This does not resolve collision with curved or
  // neighbouring body surfaces. Wet loft is reduced only above the root.
  const wet = wetness.mul(smoothstep(waterline.sub(0.04), waterline.add(0.05), restRoot.y).oneMinus());
  const burden = wet.mul(0.45).oneMinus().mul(snow.mul(0.2).oneMinus());
  const tip = t.mul(t);
  const sway = tangent.mul(length).mul(burden).mul(strength).mul(tip);
  const base = skin ? skin.positionNode() : strandPositionNode();
  // Compress only the outward height already authored, including the
  // original bow. The approximate local height remains nonnegative.
  const outward = standing.mul(t).add(length.mul(0.5).mul(t).mul(t.oneMinus()));
  const compression = normal.mul(outward).mul(wet).mul(0.35);
  return {
    position: base.add(sway).sub(compression),
    setFrame(input: { alpha: number; strength: number; wetness: number; waterline: number; snow: number }) {
      if (![input.alpha, input.strength, input.wetness, input.snow].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
          !Number.isFinite(input.waterline)) throw new RangeError('Invalid strand presentation input');
      alpha.value = input.alpha;
      strength.value = input.strength;
      wetness.value = input.wetness;
      waterline.value = input.waterline;
      snow.value = input.snow;
    },
  };
}
