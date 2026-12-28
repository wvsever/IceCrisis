import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { cameraPosition, float, modelPosition, modelWorldMatrix, positionGeometry, positionWorld, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SWELL_COMPONENTS, SWELL_FADE } from './water-surface';
import { RIPPLE_BANDS, RIPPLE_COUNTS } from './ocean-ripples';
import { DAYLIGHT, type LightProfile } from './light';
import { daylightRadianceNode } from './webgpu-lighting';
import type { QualityName } from './quality';

/**
 * GPU-04 analytical water vertical slice. The caller owns the material and
 * advances the clock from presentation time, never from renderer wall time.
 * Requires the same translation-only horizontal mesh as the legacy Ocean.
 * No collision changes, render targets, textures or compute allocations.
 * Not yet integrated into the playable scene or a qualified renderer.
 */
export function createOceanWaveMaterial(quality: QualityName = 'medium', light: LightProfile = DAYLIGHT) {
  const time = uniform(0);
  const spectrum = (p: typeof positionWorld.xz) => {
    const waves = SWELL_COMPONENTS.map(({ kx, kz, omega, amplitude }) => {
      const phase = p.dot(vec2(kx, kz)).sub(time.mul(omega)).toVar();
      const gradient = phase.cos().mul(amplitude).toVar();
      return {
        height: phase.sin().mul(amplitude),
        sx: gradient.mul(kx),
        sz: gradient.mul(kz),
      };
    });
    // The shared spectrum is nonempty. Reduce expression nodes directly,
    // rather than assigning expressions to narrowly typed constant nodes.
    return {
      height: waves.map(w => w.height).reduce((a, b) => a.add(b)),
      slope: vec2(
        waves.map(w => w.sx).reduce((a, b) => a.add(b)),
        waves.map(w => w.sz).reduce((a, b) => a.add(b)),
      ),
    };
  };

  const material = new MeshBasicNodeMaterial();
  const base = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
  const vertex = spectrum(base.xz);
  const vertexFade = positionGeometry.xz.length().mul(-SWELL_FADE).exp();
  material.positionNode = positionGeometry.add(vec3(0, vertex.height.mul(vertexFade), 0));

  // Derivative of the actual faded height field, including the radial fade.
  // The tiny denominator floor defines a stable slope at the mesh centre.
  const fragment = spectrum(positionWorld.xz);
  const offset = positionWorld.xz.sub(modelPosition.xz);
  const radius = offset.length();
  const fade = radius.mul(-SWELL_FADE).exp();
  const slope = fragment.slope.sub(offset.div(radius.max(0.0001)).mul(fragment.height.mul(SWELL_FADE))).mul(fade).toVar();
  const toEye = cameraPosition.sub(positionWorld);
  const distance = toEye.length();
  // Static quality variants: distant fine bands fade continuously; no texture
  // or compute allocations, and no cosmetic ripple affects support height.
  const bands = RIPPLE_BANDS.slice(0, RIPPLE_COUNTS[quality]);
  let rx: Node<'float'> = float(0), rz: Node<'float'> = float(0);
  for (const w of bands) {
    const phase = positionWorld.xz.dot(vec2(w.kx, w.kz)).sub(time.mul(w.omega)).add(w.phase);
    const gradient = phase.cos().mul(w.amplitude)
      .mul(smoothstep(w.reach * 0.45, w.reach, distance).oneMinus());
    rx = rx.add(gradient.mul(w.kx));
    rz = rz.add(gradient.mul(w.kz));
  }
  const normal = vec3(slope.x.add(rx).negate(), 1, slope.y.add(rz).negate()).normalize().toVar();
  const view = toEye.normalize().toVar();
  const facing = normal.dot(view).clamp(0, 1);
  // Schlick Fresnel for air/water (~0.02 normal-incidence reflectance).
  const fresnel = float(0.02).add(float(1).sub(facing).pow(5).mul(0.98));
  const reflected = view.negate().reflect(normal);
  // Shared linear-radiance sky, without its solar disc: direct sun glitter
  // is evaluated separately. Local geometry reflection/refraction are absent.
  const bounce = vec3(reflected.x, reflected.y.mul(reflected.y).add(0.025).sqrt(), reflected.z).normalize().toVar();
  const sky = daylightRadianceNode(bounce, light, quality === 'high' ? 2 : 0, false);
  const sun = vec3(light.sun.direction.x, light.sun.direction.y, light.sun.direction.z);
  const sunColor = vec3(light.sun.color.r, light.sun.color.g, light.sun.color.b);
  const body = normal.dot(sun).clamp(0, 1)
    .mix(vec3(0.006, 0.035, 0.07), vec3(0.025, 0.12, 0.18));
  // Distance-broadened, bounded GGX-like glitter. No physical GPU timing claim.
  const halfway = view.add(sun).normalize().toVar();
  const nh = normal.dot(halfway).clamp(0, 1);
  const a2 = distance.mul(-0.03).exp().oneMinus().mix(0.0025, 0.025);
  const spread = nh.mul(nh).mul(a2.sub(1)).add(1).toVar();
  const highlight = a2.div(spread.mul(spread).mul(Math.PI)).min(30)
    .mul(float(0.02).add(view.dot(halfway).clamp(0, 1).oneMinus().pow(5).mul(0.98)))
    .mul(normal.dot(sun).max(0)).mul(light.sun.intensity / 5.2);
  material.colorNode = fresnel.mix(body, sky).add(sunColor.mul(highlight));

  return { material, setTime(seconds: number) { time.value = seconds; } };
}
