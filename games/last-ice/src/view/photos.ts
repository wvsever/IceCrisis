import { Color, DoubleSide, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';

/** Photographed surfaces, free of rights (CC0). See public/CREDITS.md. */
export const PHOTOS = ['snow', 'snow-crust', 'ice', 'sea-ice', 'paint', 'panel', 'plates', 'peeling', 'rust', 'tread', 'grate', 'container', 'corrugated', 'diamond'] as const;
export type Photo = (typeof PHOTOS)[number];
/** How bright each picture is on average, so that `paint` gives the tint's own brightness. */
const MEAN: Record<Photo, number> = { 'snow': 0.858, 'snow-crust': 0.383, 'ice': 0.099, 'sea-ice': 0.278, 'paint': 0.053, 'panel': 0.049, 'plates': 0.068, 'peeling': 0.079, 'rust': 0.063, 'tread': 0.032, 'grate': 0.117, 'container': 0.146, 'corrugated': 0.128, 'diamond': 0.157 };
export interface Maps { mean: number; color: Texture; normal: Texture; /** R shade in crevices, G roughness, B metal. */ arm: Texture }

const loader = new TextureLoader();
/** Fetches a picture like the models and shows it through <img>, which also works in a sandboxed frame; asks for it directly if that fails. */
export async function loadPicture(url: string): Promise<Texture> {
  try {
    const answer = await fetch(url); if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    const local = URL.createObjectURL(new Blob([await answer.arrayBuffer()], { type: 'image/webp' }));
    try { return await loader.loadAsync(local); } finally { URL.revokeObjectURL(local); }
  } catch { return loader.loadAsync(url); }
}

export async function loadPhotos(step: () => void): Promise<Record<Photo, Maps>> {
  const one = async (name: string, color: boolean) => { const t = await loadPicture(`photos/${name}.webp`); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4; if (color) t.colorSpace = SRGBColorSpace; step(); return t; };
  return Object.fromEntries(await Promise.all(PHOTOS.map(async (p) => { const [color, normal, arm] = await Promise.all([one(`${p}-color`, true), one(`${p}-normal`, false), one(`${p}-arm`, false)]); return [p, { mean: MEAN[p], color, normal, arm }] as const; }))) as Record<Photo, Maps>;
}

export interface Look {
  /** Metres that one picture covers. */
  size?: number;
  /** Multiplies the picture's colour. */
  tint?: number;
  /** 0 to 1: replaces the picture's own hue by the tint and keeps its light and dark, as if painted. */
  paint?: number;
  /** Multiplies the photographed roughness and metal. */
  rough?: number; metal?: number;
  /** Depth of the relief. */
  relief?: number;
  /** 0 to 1: snow on what faces up. Only for things in the open. */
  snow?: number;
  /** Things that move or are drawn many times keep the picture fixed to themselves. Default: fixed to the world. */
  own?: boolean;
  /** Mixes the three directions, for round and rough shapes. The default picks one, which is three times cheaper and right for flat faces. */
  round?: boolean;
  /** GLSL that runs after the picture is read. It may change `vec3 albedo; float rough, metal, shade; vec3 glow;` and read `vec3 P` (position the picture is fixed to), `vec3 W` (position in the world), `vec3 N` (normal in P's space) and `float grain` (0 to 1, slow noise). */
  extra?: string;
}

/** A physically based material from photographs. It needs no texture coordinates: it is projected along the axes. */
export function photo(maps: Maps, noise: Texture, look: Look = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.shadowSide = DoubleSide;
  const uniforms = {
    pColor: { value: maps.color }, pNormal: { value: maps.normal }, pArm: { value: maps.arm }, pNoise: { value: noise },
    pTint: { value: new Color(look.tint ?? 0xffffff) }, pLook: { value: [1 / (look.size ?? 2), look.paint ?? 0, look.relief ?? 1, look.snow ?? 0] }, pMul: { value: [look.rough ?? 1, look.metal ?? 1, 1 / maps.mean] },
  };
  m.userData.uniforms = uniforms;
  const { own = false, round = false, extra = '' } = look;
  m.customProgramCacheKey = () => `photo ${own} ${round} ${extra}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vN0, vW;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 q = vec4(transformed, 1.0); vec3 nn = objectNormal;
        #ifdef USE_INSTANCING
          q = instanceMatrix * q; nn = mat3(instanceMatrix) * nn;
        #endif
        vW = (modelMatrix * q).xyz;
        ${own ? 'vP = transformed; vN0 = objectNormal;' : 'vP = vW; vN0 = mat3(modelMatrix) * nn;'} }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vP, vN0, vW; ${own ? 'uniform mat3 normalMatrix;' : ''} uniform sampler2D pColor, pNormal, pArm, pNoise; uniform vec3 pTint; uniform vec4 pLook; uniform vec3 pMul;
      vec3 pLean, pGlow; float pRough, pMetal, pShade;
      vec3 leanOf(vec2 t, int axis) { return axis == 0 ? vec3(0.0, t.y, t.x) : axis == 1 ? vec3(t.x, 0.0, t.y) : vec3(t.x, t.y, 0.0); }`)
      .replace('#include <map_fragment>', `
      vec3 P = vP, W = vW, N = normalize(vN0), aN = abs(N); vec3 q3 = P * pLook.x; vec3 albedo, arm; vec3 glow = vec3(0.0);
      vec3 qx = dFdx(q3), qy = dFdy(q3);
      ${round ? `vec3 bw = pow(aN, vec3(5.0)); bw /= bw.x + bw.y + bw.z;
      albedo = texture2D(pColor, q3.zy).rgb * bw.x + texture2D(pColor, q3.xz).rgb * bw.y + texture2D(pColor, q3.xy).rgb * bw.z;
      arm = texture2D(pArm, q3.zy).rgb * bw.x + texture2D(pArm, q3.xz).rgb * bw.y + texture2D(pArm, q3.xy).rgb * bw.z;
      pLean = leanOf(texture2D(pNormal, q3.zy).xy * 2.0 - 1.0, 0) * bw.x + leanOf(texture2D(pNormal, q3.xz).xy * 2.0 - 1.0, 1) * bw.y + leanOf(texture2D(pNormal, q3.xy).xy * 2.0 - 1.0, 2) * bw.z;`
    : `int ax = aN.y > 0.6 ? 1 : aN.x > aN.z ? 0 : 2;
      vec2 u2 = ax == 0 ? q3.zy : ax == 1 ? q3.xz : q3.xy, ux = ax == 0 ? qx.zy : ax == 1 ? qx.xz : qx.xy, uy = ax == 0 ? qy.zy : ax == 1 ? qy.xz : qy.xy;
      albedo = textureGrad(pColor, u2, ux, uy).rgb; arm = textureGrad(pArm, u2, ux, uy).rgb;
      pLean = leanOf(textureGrad(pNormal, u2, ux, uy).xy * 2.0 - 1.0, ax);`}
      albedo = mix(albedo * pTint, pTint * dot(albedo, vec3(0.3333)) * pMul.z, pLook.y);
      float shade = arm.r, rough = arm.g * pMul.x, metal = arm.b * pMul.y;
      float grain = texture2D(pNoise, (aN.y > 0.6 ? P.xz : aN.x > aN.z ? P.zy : P.xy) * 0.07).r;
      ${extra}
      if (pLook.w > 0.0) { float up = normalize(vN0).y, lies = pLook.w * smoothstep(0.55, 0.85, up) * smoothstep(0.36, 0.56, grain * 0.75 + texture2D(pNoise, W.xz * 0.31).r * 0.25 + up * 0.1);
        albedo = mix(albedo, vec3(0.72, 0.78, 0.85), lies); rough = mix(rough, 0.95, lies); metal *= 1.0 - lies; pLean *= 1.0 - lies * 0.7; shade = mix(shade, 1.0, lies); }
      pRough = clamp(rough, 0.05, 1.0); pMetal = clamp(metal, 0.0, 1.0); pShade = shade; pGlow = glow; diffuseColor.rgb *= albedo * mix(0.55, 1.0, shade);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * pRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * pMetal;')
      .replace('#include <normal_fragment_maps>', `{ vec3 g = pLean * pLook.z * (gl_FrontFacing ? 1.0 : -1.0); ${own ? 'vec3 v = normalMatrix * g;' : 'vec3 v = (viewMatrix * vec4(g, 0.0)).xyz;'} normal = normalize(normal + v - dot(v, normal) * normal); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += pGlow;');
  };
  return m;
}
