import { MeshBasicNodeMaterial } from 'three/webgpu';
import { cameraPosition, float, modelPosition, modelWorldMatrix, positionGeometry, positionWorld, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SWELL_COMPONENTS, SWELL_FADE } from './water-surface';

/**
 * GPU-04 analytical water vertical slice. The caller owns the material and
 * advances the clock from presentation time, never from renderer wall time.
 * Requires the same translation-only horizontal mesh as the legacy Ocean.
 * No collision changes, render targets, textures or compute allocations.
 * Not yet integrated into the playable scene or a qualified renderer.
 */
export function createOceanWaveMaterial() {
  const time = uniform(0);
  const spectrum = (p: typeof positionWorld.xz) => {
    const waves = SWELL_COMPONENTS.map(({ kx, kz, omega, amplitude }) => {
      const phase = p.dot(vec2(kx, kz)).sub(time.mul(omega));
      const gradient = phase.cos().mul(amplitude);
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
  const slope = fragment.slope.sub(offset.div(radius.max(0.0001)).mul(fragment.height.mul(SWELL_FADE))).mul(fade);
  const normal = vec3(slope.x.negate(), 1, slope.y.negate()).normalize();
  const view = cameraPosition.sub(positionWorld).normalize();
  const facing = normal.dot(view).clamp(0, 1);
  // Schlick Fresnel for air/water (~0.02 normal-incidence reflectance).
  const fresnel = float(0.02).add(float(1).sub(facing).pow(5).mul(0.98));
  const reflected = view.negate().reflect(normal);
  // Analytic sky gradient is deliberately a placeholder for GPU-06 lighting,
  // not a scene reflection or a refraction pass.
  const sky = reflected.y.clamp(0, 1).mix(vec3(0.42, 0.62, 0.76), vec3(0.11, 0.29, 0.54));
  const body = normal.dot(vec3(0.35, 0.85, 0.4).normalize()).clamp(0, 1)
    .mix(vec3(0.006, 0.035, 0.07), vec3(0.025, 0.12, 0.18));
  material.colorNode = fresnel.mix(body, sky);

  return { material, setTime(seconds: number) { time.value = seconds; } };
}
