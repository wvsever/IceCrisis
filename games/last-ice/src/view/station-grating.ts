import { CanvasTexture, Color, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, RGBADepthPacking, type Texture } from 'three';
import type { Kit } from './station-steel';

/** Steel grating that one can really see through: bars on edge along Z, thin rods across. The shader follows the line of sight down between the bars. From afar it turns into an even veil instead of flicker. */
export function gratingMaterial(noise: Texture, snowy = 0.5, edges: [number, number] = [-1e3, 1e3]): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0x8b959b, roughness: 0.55, metalness: 0.35, transparent: true });
  m.customProgramCacheKey = () => 'grating';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: { value: noise }, uSnowy: { value: snowy }, uEdges: { value: edges }, uIce: { value: new Color(0.72, 0.78, 0.845) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\n vW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D uNoise; uniform float uSnowy; uniform vec2 uEdges; uniform vec3 uIce; float gSide, gLies, gWay;
      // How much of this point a row of bars covers. p: across the bars; go: how far the sight moves across while it sinks through the bar; x: covered, y: seen from its side.
      vec2 bars(float p, float go, float every, float half_, float w) { float c = p - every * floor(p / every + .5), lo = min(0., go), hi = max(0., go), top = 1. - smoothstep(half_, half_ + w, abs(c)); float b0 = ceil((p + lo) / every) * every, side = 1. - smoothstep(-w, w, b0 - (p + hi)); if (hi - lo > every) side = 1.;
        float far = smoothstep(.22, .6, w / every), all = min(1., (2. * half_ + abs(go)) / every); vec2 r = vec2(max(top, side), side * (1. - top)); return mix(r, vec2(all, all * abs(go) / (2. * half_ + abs(go) + 1e-4)), far); }`)
      .replace('#include <map_fragment>', `
      vec3 sight = normalize(vW - cameraPosition); vec2 slide = sight.xz / max(.04, abs(sight.y)); vec2 w = fwidth(vW.xz);
      vec2 a = bars(vW.x, slide.x * .042, .055, .0042, w.x), b = bars(vW.z, slide.y * .009, .11, .0045, w.y); float cover = max(a.x, b.x);
      float n1 = texture2D(uNoise, vW.xz * .23).r, n2 = texture2D(uNoise, vW.xz * 1.3).r, n3 = texture2D(uNoise, vW.xz * 5.1).r, edge = exp(-min(vW.x - uEdges.x, uEdges.y - vW.x) / .28);
      // Snow that has packed into the mesh, mostly along the kick plates.
      float packed_ = smoothstep(.56, .8, n1 * .5 + n2 * .22 + n3 * .2 + edge * .42 - .05 + (uSnowy - .5) * .3); gLies = max(packed_, smoothstep(.4, .75, n2 * .6 + n3 * .4) * .55 * (1. - a.y)); cover = max(cover, packed_ * (.8 + .2 * n3)); gSide = a.y * (1. - packed_);
      diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .62 * gSide) * (.7 + .5 * n2), uIce * (.9 + .12 * n3), gLies); diffuseColor.a = cover; if (cover < .02) discard;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .95, gLies);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1. - gLies);')
      .replace('#include <normal_fragment_maps>', '{ float k = texture2D(uNoise, vW.xz * 1.3 + .008).r - texture2D(uNoise, vW.xz * 1.3).r, l = texture2D(uNoise, vW.xz * 1.3 + vec2(0., .012)).r - texture2D(uNoise, vW.xz * 1.3).r; normal = normalize(normal + (viewMatrix * vec4(-sign(sight.x) * gSide * .9 - k * 3. * gLies, 0., -l * 3. * gLies, 0.)).xyz); }');
  };
  return m;
}
let holes: Texture | undefined;
/** Lays grating at height `y`, with a shadow of stripes. */
export function grating(kit: Kit, material: MeshStandardMaterial, x0: number, x1: number, z0: number, z1: number, y: number) {
  const g = new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), deck = new Mesh(g, material), uv = g.attributes.uv!; deck.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); deck.receiveShadow = true; deck.renderOrder = -1;
  if (!holes) { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!; x.fillStyle = '#000'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#fff'; x.fillRect(0, 0, 13, 32); x.fillRect(0, 0, 32, 7); holes = new CanvasTexture(c); holes.wrapS = holes.wrapT = RepeatWrapping; holes.generateMipmaps = false; }
  // The picture of the holes only cuts the shadow, coarser than the bars so that the shadow map can hold it.
  for (let n = 0; n < uv.count; n++) uv.setXY(n, uv.getX(n) * (x1 - x0) / 0.22, uv.getY(n) * (z1 - z0) / 0.44);
  const veil = new Mesh(g, new MeshBasicMaterial({ colorWrite: false, depthWrite: false })); veil.position.copy(deck.position); veil.castShadow = true; veil.customDepthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, alphaMap: holes, alphaTest: 0.5 });
  kit.stage.scene.add(deck, veil);
}
