// Analytic sky, height haze and sky-derived image-based lighting, all from one set of uniforms.
import { Color, PMREMGenerator, Scene, Vector3 } from 'three/webgpu';
import { Fn, cameraPosition, exp, float, max, mix, normalWorldGeometry, normalize, output, positionWorld, pow, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { HAZE_SUNWARD, HORIZON_DECAY, exposureFromEv100, skyIlluminance, sunDirection } from './lighting.js';

import { reflectedGroundRadiance } from './ground-light.js';
import { cloudCoverageEdges } from './cloud-coverage.js';

export function createAtmosphere(noiseTexture) {
  const u = {
    sun: uniform(new Vector3(0, 1, 0)), sunLight: uniform(new Color()),
    zenith: uniform(new Color()), horizon: uniform(new Color()), sunward: uniform(new Color()),
    cloud: uniform(new Color()), cloudCover: uniform(0), cloudEdgeLow: uniform(1), cloudEdgeHigh: uniform(1.18), glow: uniform(0),
    extinction: uniform(0), scaleHeight: uniform(900), ambient: uniform(new Color()), ground: uniform(new Color()), hazeTint: uniform(new Color(1, 1, 1)),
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
  const skyRadiance = Fn(([dir]) => {
    const base = clearSky(dir).add(glow(dir)).toVar();
    // Clouds on a flat layer, foreshortened towards the horizon where they merge into haze.
    const p = dir.xz.div(max(dir.y, 0).add(0.16));
    const a = texture(noiseTexture, p.mul(0.085)).r, b = texture(noiseTexture, p.mul(vec2(0.21, 0.13)).add(0.37)).g;
    const density = a.mul(0.65).add(b.mul(0.35));
    // Coverage endpoints are exact away from the intentional horizon transition.
    const cover = smoothstep(u.cloudEdgeLow, u.cloudEdgeHigh, density).mul(smoothstep(0.015, 0.22, dir.y));
    const lit = vec3(u.cloud).mul(mix(0.78, 1.08, b)).add(glow(dir).mul(0.6));
    return mix(base, lit, cover);
  });

  const background = Fn(() => {
    const dir = normalize(normalWorldGeometry).toVar();
    const disc = smoothstep(0.99994, 0.99998, dir.dot(u.sun)).mul(u.glow).mul(60);
    return vec4(skyRadiance(dir).add(vec3(u.sunLight).mul(disc)), 1);
  })();

  // Single scattering along the view ray through an exponential atmosphere, extinction slightly stronger in blue.
  const haze = Fn(() => {
    const ray = positionWorld.sub(cameraPosition).toVar(), distance = ray.length().toVar(), dir = ray.div(distance).toVar();
    const y0 = max(cameraPosition.y.abs(), 0), dy = positionWorld.y.max(0).sub(y0);
    const slope = dy.div(u.scaleHeight).toVar();
    const safe = slope.abs().max(1e-4).mul(slope.lessThan(0).select(-1, 1));
    const column = exp(y0.div(u.scaleHeight).negate()).mul(float(1).sub(exp(safe.negate())).div(safe));
    const tau = u.extinction.mul(distance).mul(column);
    const transmission = exp(vec3(0.82, 0.98, 1.22).mul(tau).negate());
    const lifted = normalize(vec3(dir.x, dir.y.abs().mul(0.5).add(0.02), dir.z));
    // Most of the ray towards a low sun lies in mountain shadow, so little of the forward glow is added.
    const inscatter = hazeSky(lifted).mul(vec3(u.hazeTint)).add(glow(dir).mul(0.2));
    return vec4(mix(inscatter, output.rgb, transmission), output.a);
  })();

  const envScene = new Scene();
  // Lower hemisphere: light returned by water, snow and ice around the viewer.
  envScene.backgroundNode = Fn(() => {
    const dir = normalize(normalWorldGeometry);
    return vec4(mix(vec3(u.ground), skyRadiance(dir), smoothstep(-0.06, 0.02, dir.y)), 1);
  })();

  let pmrem = null, target = null;
  return {
    uniforms: u, skyRadiance, clearSky, background, haze,
    /** Applies a normalised profile and returns the values the sun light and receipt need. */
    apply(p) {
      const e = exposureFromEv100(p.exposureEv100);
      const set = (node, v, k = e) => node.value.setRGB(v[0] * k, v[1] * k, v[2] * k);
      const dir = sunDirection(p.sun.azimuthDegrees, p.sun.elevationDegrees);
      u.sun.value.set(...dir);
      const lux = p.sun.illuminanceLux * (dir[1] > 0 ? 1 : 0);
      set(u.sunLight, p.sun.color.map(c => c * lux));
      set(u.zenith, p.sky.zenith); set(u.horizon, p.sky.horizon); set(u.sunward, p.sky.sunward);
      set(u.cloud, p.sky.horizon.map((h, i) => (h * 0.4 + p.sky.sunward[i] * 0.6) * p.sky.cloudLuminance / Math.max(1, (p.sky.horizon[1] * 0.4 + p.sky.sunward[1] * 0.6))));
      set(u.hazeTint, p.haze.tint, 1);
      u.cloudCover.value = p.sky.cloudCover; u.glow.value = p.sky.glow;
      const [edgeLow, edgeHigh] = cloudCoverageEdges(p.sky.cloudCover);
      u.cloudEdgeLow.value = edgeLow; u.cloudEdgeHigh.value = edgeHigh;
      u.extinction.value = p.haze.extinctionPerMetre; u.scaleHeight.value = p.haze.scaleHeightMetres;
      const sky = skyIlluminance(p);
      set(u.ambient, sky);
      const total = sky.map((s, i) => s + p.sun.color[i] * lux * Math.max(0, dir[1]));
      // Lambertian first-bounce approximation of the scene's surrounding ground.
      set(u.ground, reflectedGroundRadiance(total, p.sky.groundAlbedo));
      return { exposure: e, direction: dir, sunLux: lux, skyHorizontalLux: sky, horizontalLux: total };
    },
    /** Rebuilds the prefiltered environment from the current sky. */
    environment(renderer) {
      pmrem ??= new PMREMGenerator(renderer);
      target = pmrem.fromScene(envScene, 0, 0.1, 100, { size: 256, renderTarget: target });
      return target.texture;
    },
    dispose() { target?.dispose(); pmrem?.dispose(); target = pmrem = null; },
  };
}
