// Analytic sky, height haze and sky-derived image-based lighting, all from one set of uniforms.
import { Color, PMREMGenerator, Scene, Vector3 } from 'three/webgpu';
import { Fn, cameraPosition, exp, float, max, mix, normalWorldGeometry, normalize, output, positionWorld, pow, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { HAZE_SUNWARD, HORIZON_DECAY, exposureFromEv100, skyIlluminance, sunDirection, directSunLux, cloudRadiance } from './lighting.js';

import { reflectedGroundRadiance } from './ground-light.js';
import { cloudCoverageEdges } from './cloud-coverage.js';
import { airBetween } from '../../../arctic-engine/tsl/haze.ts';
import { marchCloud } from '../../../arctic-engine/sky/volume-cloud.ts';
import { createAurora } from '../../../arctic-engine/sky/aurora.ts';

export function createAtmosphere(noiseTexture, { cloudModel = 'projected', auroraModel = 'off', renderer } = {}) {
  // Frozen north-facing curtains; provisional linear radiance in cd/m², not a measured aurora.
  const veil = auroraModel === 'curtain' ? createAurora(renderer, new Vector3(0, 0, 1), {
    body: [0.2, 1, 0.42], hem: [1.1, 0.25, 0.75], crown: [0.42, 0.1, 0.5], strength: 0.1,
  }) : null;
  const u = {
    sun: uniform(new Vector3(0, 1, 0)), sunLight: uniform(new Color()), cloudOrigin: uniform(new Vector3()), auroraExposure: uniform(0),
    zenith: uniform(new Color()), horizon: uniform(new Color()), sunward: uniform(new Color()),
    cloud: uniform(new Color()), cloudCover: uniform(0), cloudEdgeLow: uniform(1), cloudEdgeHigh: uniform(1.18), glow: uniform(0),
    extinction: uniform(0), extinctionRgb: uniform(new Vector3(0.82, 0.98, 1.22)), scaleHeight: uniform(900), ambient: uniform(new Color()), ground: uniform(new Color()), hazeTint: uniform(new Color(1, 1, 1)),
  };

  // Cloud-free sky towards a direction; kept in step with skyLuminance() in lighting.js.
  const clearSkyWith = sunwardShare => Fn(([dir]) => {
    const y = max(dir.y, 0);
    const flat = normalize(dir.xz.add(vec2(1e-5, 0))), sunFlat = normalize(u.sun.xz.add(vec2(1e-5, 0)));
    const facing = pow(max(flat.dot(sunFlat), 0), 3).mul(sunwardShare);
    return mix(vec3(u.zenith), mix(vec3(u.horizon), vec3(u.sunward), facing), exp(y.mul(-HORIZON_DECAY)));
  });
  const clearSky = clearSkyWith(1), hazeSky = clearSkyWith(HAZE_SUNWARD);
  // Forward scattering around the sun: a wide and a tight lobe, no visible disc in lighting or haze.
  const glow = Fn(([dir]) => {
    const c = max(dir.dot(u.sun), 0);
    return vec3(u.sunLight).mul(u.glow).mul(pow(c, 6).mul(0.10).add(pow(c, 48).mul(0.35)).add(pow(c, 700).mul(3)));
  });
  const celestial = Fn(([dir]) => {
    const base = clearSky(dir).add(glow(dir));
    return veil ? base.add(veil.of(dir).mul(u.auroraExposure)) : base;
  });
  const skyRadiance = Fn(([dir]) => {
    const base = celestial(dir).toVar();
    // Clouds on a flat layer, foreshortened towards the horizon where they merge into haze.
    const p = dir.xz.div(max(dir.y, 0).add(0.16));
    const a = texture(noiseTexture, p.mul(0.085)).r, b = texture(noiseTexture, p.mul(vec2(0.21, 0.13)).add(0.37)).g;
    const density = a.mul(0.65).add(b.mul(0.35));
    // Coverage endpoints are exact away from the intentional horizon transition.
    const cover = smoothstep(u.cloudEdgeLow, u.cloudEdgeHigh, density).mul(smoothstep(0.015, 0.22, dir.y));
    const lit = vec3(u.cloud).mul(mix(0.78, 1.08, b)).add(glow(dir).mul(0.6));
    return mix(base, lit, cover);
  });

  // DEV volume: frozen world-space density, with the same authored pre-exposed cloud colours.
  // Environment capture must use the selected scene camera, not PMREM's internal cube camera.
  const volumeSky = Fn(([dir, origin, base]) => {
    const slab = marchCloud(origin, dir, u.sun, vec2(0), u.cloudCover,
      vec3(u.cloud).mul(0.65), vec3(u.cloud)).toVar();
    // The engine candidate's cover threshold alone does not guarantee a clear sky at zero.
    const enabled = smoothstep(0, 0.02, u.cloudCover);
    return base.mul(slab.a.mul(enabled).oneMinus()).add(slab.rgb.mul(enabled));
  });

  const background = Fn(() => {
    const dir = normalize(normalWorldGeometry).toVar();
    const disc = smoothstep(0.99994, 0.99998, dir.dot(u.sun)).mul(u.glow).mul(60);
    const solarDisc = vec3(u.sunLight).mul(disc);
    // Composite the solar disc behind the volume, rather than shining through opaque clouds.
    const radiance = cloudModel === 'volume'
      ? volumeSky(dir, cameraPosition, celestial(dir).add(solarDisc))
      : skyRadiance(dir).add(solarDisc);
    return vec4(radiance, 1);
  })();

  // Single scattering through exponential air; snowstorms use neutral extinction.
  const haze = Fn(() => {
    const ray = positionWorld.sub(cameraPosition).toVar(), distance = ray.length().toVar(), dir = ray.div(distance.max(1e-6)).toVar();
    // Shared engine integral: actual segment, symmetric across sea level, stable near horizontal.
    const column = airBetween(cameraPosition.y, positionWorld.y, u.scaleHeight);
    const tau = u.extinction.mul(distance).mul(column);
    const transmission = exp(u.extinctionRgb.mul(tau).negate());
    const lifted = normalize(vec3(dir.x, dir.y.abs().mul(0.5).add(0.02), dir.z));
    // Most of the ray towards a low sun lies in mountain shadow, so little of the forward glow is added.
    const inscatter = hazeSky(lifted).mul(vec3(u.hazeTint)).add(glow(dir).mul(0.2));
    return vec4(mix(inscatter, output.rgb, transmission), output.a);
  })();

  const envScene = new Scene();
  // Lower hemisphere: light returned by water, snow and ice around the viewer.
  envScene.backgroundNode = Fn(() => {
    const dir = normalize(normalWorldGeometry);
    const radiance = cloudModel === 'volume'
      ? volumeSky(dir, u.cloudOrigin, celestial(dir)) : skyRadiance(dir);
    return vec4(mix(vec3(u.ground), radiance, smoothstep(-0.06, 0.02, dir.y)), 1);
  })();

  let pmrem = null, target = null;
  return {
    uniforms: u, skyRadiance, clearSky, background, haze,
    setCloudOrigin(position) { u.cloudOrigin.value.copy(position); },
    /** Applies a normalised profile and returns the values the sun light and receipt need. */
    apply(p) {
      const e = exposureFromEv100(p.exposureEv100);
      u.auroraExposure.value = e;
      const set = (node, v, k = e) => node.value.setRGB(v[0] * k, v[1] * k, v[2] * k);
      const dir = sunDirection(p.sun.azimuthDegrees, p.sun.elevationDegrees);
      u.sun.value.set(...dir);
      const lux = directSunLux(p);
      set(u.sunLight, p.sun.color.map(c => c * lux));
      set(u.zenith, p.sky.zenith); set(u.horizon, p.sky.horizon); set(u.sunward, p.sky.sunward);
      set(u.cloud, cloudRadiance(p));
      set(u.hazeTint, p.haze.tint, 1);
      u.cloudCover.value = p.sky.cloudCover; u.glow.value = p.sky.glow;
      const [edgeLow, edgeHigh] = cloudCoverageEdges(p.sky.cloudCover);
      u.cloudEdgeLow.value = edgeLow; u.cloudEdgeHigh.value = edgeHigh;
      u.extinction.value = p.haze.extinctionPerMetre; u.extinctionRgb.value.set(...p.haze.extinctionRgb); u.scaleHeight.value = p.haze.scaleHeightMetres;
      const sky = skyIlluminance(p);
      set(u.ambient, sky);
      const total = sky.map((s, i) => s + p.sun.color[i] * lux * Math.max(0, dir[1]));
      // Lambertian first-bounce approximation of the scene's surrounding ground.
      set(u.ground, reflectedGroundRadiance(total, p.sky.groundAlbedo));
      return { exposure: e, direction: dir, sunLux: lux, skyHorizontalLux: sky, horizontalLux: total };
    },
    /** Rebuilds the prefiltered environment from the current sky. */
    environment(renderer) {
      // First call draws the complete curtain map; identical time is a no-op on subsequent captures.
      veil?.update(renderer, 0);
      pmrem ??= new PMREMGenerator(renderer);
      target = pmrem.fromScene(envScene, 0, 0.1, 100, { size: 256, renderTarget: target });
      return target.texture;
    },
    dispose() { target?.dispose(); pmrem?.dispose(); veil?.dispose(); target = pmrem = null; },
  };
}
