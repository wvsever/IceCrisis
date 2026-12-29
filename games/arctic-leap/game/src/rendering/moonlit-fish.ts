import { MeshStandardMaterial, type Mesh, type Object3D, type Vector4 } from 'three';

/** How far from its middle a floe is still surely snow, and where it has surely ended, in metres. */
const SNOW: readonly [inside: number, outside: number] = [2.0, 2.6];
/** Height of the snow above the water. */
const SNOW_HEIGHT = 0.25;
/** Share of its light that a fish keeps in front of snow, where it shows as a dark shape. */
const SILHOUETTE = 0.38;

/** Everything that makes a fish stand out at night. `floes` holds the place of every floe in x and y. */
export const moonlitFishGlsl = (floes: number, strength: number) => ({
  pars: /* glsl */ `
uniform vec4 uFishFloes[${floes}];
/** 1 where the snow of a floe lies behind this spot of the fish, 0 where there is water or sky. */
float snowBehind() {
  vec3 ray = inverseTransformDirection(-normalize(vViewPosition), viewMatrix);
  vec3 at = cameraPosition + ray * length(vViewPosition);
  if (ray.y > -0.001 || at.y < ${SNOW_HEIGHT.toFixed(2)}) return 0.0;
  vec2 hit = at.xz + ray.xz * (at.y - ${SNOW_HEIGHT.toFixed(2)}) / -ray.y;
  float snow = 0.0;
  for (int i = 0; i < ${floes}; i++) snow = max(snow, 1.0 - smoothstep(${SNOW[0].toFixed(1)}, ${SNOW[1].toFixed(1)}, distance(hit, uFishFloes[i].xy)));
  return snow;
}`,
  light: /* glsl */ `
  float fishSnow = snowBehind();
  // Wet scales throw the light of the sky back, most along the edge. Before snow that would only make the fish vanish.
  totalEmissiveRadiance += vec3(0.78, 0.95, 1.0) * ${strength.toFixed(3)} * (0.02 + 0.75 * diffuseColor.rgb + 0.75 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0)) * (1.0 - fishSnow);`,
  shade: /* glsl */ `
  outgoingLight *= mix(1.0, ${SILHOUETTE.toFixed(2)}, fishSnow);`,
});

/** Lets fish shine against dark water and stay dark against snow. All fish share their materials, so one of them is enough. `floes` is kept up to date by the ocean. */
export function moonlitFish(fish: Object3D, floes: readonly Vector4[], strength: number) {
  const { pars, light, shade } = moonlitFishGlsl(floes.length, strength);
  fish.traverse((o) => {
    const { material } = o as Partial<Mesh>;
    if (!(material instanceof MeshStandardMaterial)) return;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFishFloes = { value: floes };
      for (const [find, more] of [['#include <common>', pars], ['#include <emissivemap_fragment>', light]] as const) {
        if (!shader.fragmentShader.includes(find)) throw new Error(`Moonlit fish: the shader has no ${find}`);
        shader.fragmentShader = shader.fragmentShader.replace(find, () => find + more);
      }
      const end = '#include <opaque_fragment>';
      if (!shader.fragmentShader.includes(end)) throw new Error(`Moonlit fish: the shader has no ${end}`);
      shader.fragmentShader = shader.fragmentShader.replace(end, () => shade + '\n' + end);
    };
    material.customProgramCacheKey = () => `moonlit fish ${floes.length}`;
    material.needsUpdate = true;
  });
}
