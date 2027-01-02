import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { cameraPosition, float, fwidth, modelPosition, modelWorldMatrix, positionGeometry, positionWorld, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { oceanFadedSwellNode, oceanSurfaceHeightNode } from './ocean-surface-node';
import { SWELL_FADE } from './water-surface';
import type { TslSpectralOcean } from '../../../../../arctic-engine/water/ocean-tsl-fft.ts';
import { createSubmergedIceOptics, type SubmergedIceSection } from './ocean-optics';
import { fresnelSchlick } from '../../../../../arctic-engine/tsl/optics.ts';
import type { OceanReflection } from './ocean-reflection';
import { createOceanIceEdges, type OceanIceEdge } from './ocean-ice-edge';
import { RIPPLE_BANDS, RIPPLE_COUNTS, RIPPLE_FILTER_START, RIPPLE_FILTER_END } from './ocean-ripples';
import { DAYLIGHT, type LightProfile } from './light';
import { daylightRadianceNode } from './webgpu-lighting';
import type { QualityName } from './quality';

/**
 * GPU-04 analytical water vertical slice. The caller owns the material and
 * advances the clock from presentation time, never from renderer wall time.
 * Requires the same translation-only horizontal mesh as the legacy Ocean.
 * No collision changes or compute allocations. An optional reflection owner
 * is borrowed, not disposed by the material.
 * Not yet integrated into the playable scene or a qualified renderer.
 */
export function createOceanWaveMaterial(quality: QualityName = 'medium', light: LightProfile = DAYLIGHT,
  options: { submergedIce?: boolean; reflection?: OceanReflection; iceEdges?: boolean; spectral?: TslSpectralOcean } = {}) {
  const time = uniform(0);
  const optics = options.submergedIce ? createSubmergedIceOptics() : null;

  const iceEdges = options.iceEdges ? createOceanIceEdges(quality, light) : null;
  const material = new MeshBasicNodeMaterial();
  if (iceEdges) material.addEventListener('dispose', () => iceEdges.dispose());
  const base = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
  // Experimental storage consumer: replace, never add to, the macro swell.
  // Keep the existing radial envelope and derive its product-rule slope.
  // Vertex sampling avoids requiring fragment storage bindings; interpolated
  // slopes are combined with the existing fragment-only directional ripples.
  const sample = options.spectral?.sample(base.xz);
  const offset = base.xz.sub(modelPosition.xz);
  const radius = offset.length();
  const fade = radius.mul(-SWELL_FADE).exp();
  const height = sample ? sample.w.mul(fade) : oceanSurfaceHeightNode(base.xz, time, modelPosition.xz);
  material.positionNode = positionGeometry.add(vec3(0, height, 0));

  const slope = (sample
    ? varying(sample.xz.negate().div(sample.y.max(0.0001))
        .sub(offset.div(radius.max(0.0001)).mul(sample.w.mul(SWELL_FADE))).mul(fade))
    : oceanFadedSwellNode(positionWorld.xz, time, modelPosition.xz).slope).toVar();
  const toEye = cameraPosition.sub(positionWorld);
  const distance = toEye.length();
  // Static quality variants: distance and projected phase footprint both
  // fade fine bands continuously. No new resource or support-height change.
  const bands = RIPPLE_BANDS.slice(0, RIPPLE_COUNTS[quality]);
  let rx: Node<'float'> = float(0), rz: Node<'float'> = float(0);
  for (const w of bands) {
    const spatialPhase = positionWorld.xz.dot(vec2(w.kx, w.kz)).toVar();
    const phase = spatialPhase.sub(time.mul(w.omega)).add(w.phase);
    // Evaluate derivatives before the time offset: presentation time is
    // uniform, but large time values must not erase the spatial footprint.
    // Fragment derivatives also respond to foreshortening and render scale.
    const resolved = smoothstep(RIPPLE_FILTER_START, RIPPLE_FILTER_END, fwidth(spatialPhase)).oneMinus();
    const gradient = phase.cos().mul(w.amplitude)
      .mul(smoothstep(w.reach * 0.45, w.reach, distance).oneMinus()).mul(resolved);
    rx = rx.add(gradient.mul(w.kx));
    rz = rz.add(gradient.mul(w.kz));
  }
  const normal = vec3(slope.x.add(rx).negate(), 1, slope.y.add(rz).negate()).normalize().toVar();
  const view = toEye.normalize().toVar();
  const facing = normal.dot(view).clamp(0, 1);
  // Schlick Fresnel for air/water (~0.02 normal-incidence reflectance).
  const fresnel = fresnelSchlick(facing, float(0.02));
  const reflected = view.negate().reflect(normal);
  // Shared linear-radiance sky, without its solar disc: direct sun glitter
  // is evaluated separately. Optional local reflections use a caller-owned
  // planar proxy scene; actual scene-depth refraction is still absent.
  const bounce = vec3(reflected.x, reflected.y.mul(reflected.y).add(0.025).sqrt(), reflected.z).normalize().toVar();
  const sky = daylightRadianceNode(bounce, light, quality === 'high' ? 2 : 0, false);
  const reflectedRadiance = options.reflection && quality !== 'low'
    ? options.reflection.shade(positionWorld, normal, sky) : sky;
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
    .mul(fresnelSchlick(view.dot(halfway), float(0.02)))
    .mul(normal.dot(sun).max(0)).mul(light.sun.intensity / 5.2);
  const transmitted = optics ? optics.shade(positionWorld, view, normal, body) : body;
  const water = fresnel.mix(transmitted, reflectedRadiance).add(sunColor.mul(highlight));
  material.colorNode = iceEdges ? iceEdges.shade(positionWorld, time, distance, water) : water;

  return {
    material,
    setTime(seconds: number) { time.value = seconds; },
    setIceEdges(edges: readonly OceanIceEdge[]) {
      if (!iceEdges && edges.length) throw new Error('Ocean ice-edge shading not enabled');
      iceEdges?.setEdges(edges);
    },
    setSubmergedIce(section: SubmergedIceSection | null) {
      if (!optics && section) throw new Error('Submerged ice optics not enabled');
      optics?.setSection(section);
    },
  };
}
