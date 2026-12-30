import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';

/** Shapes that the graphics card works out once at the start, seamless and finer than a photograph. Shared by all ice and snow. */
export const COOKED = {
  /** Wind-packed snow. RG: the way it leans, B: height, A: how much a hollow is hidden. */
  snow: { value: null as Texture | null },
  /** Faces of broken ice, as if split with a chisel. RG: lean, from 0 to 1, B: height, A: crevices. */
  cliff: { value: null as Texture | null },
  /** What one sees inside ice. R: planes of old fractures, G: bubbles, B: milky veils, A: fine lumps and frost. */
  inside: { value: null as Texture | null },
};
/** Metres that the snow covers before it repeats, and how high it is. */
export const SNOW_TILE = 7.5, SNOW_HIGH = 0.075;

const NOISE = `
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 hash2(vec2 p) { return vec2(hash(p + 17.3), hash(p + 91.7)); }
  float value(vec2 p, vec2 per, float s) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 a = mod(i, per) + s, b = mod(i + 1.0, per) + s; return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y); }
  float fbm(vec2 u, vec2 per, float s) { float v = 0.0, a = 0.5; for (int n = 0; n < 5; n++) { v += a * value(u * per, per, s + float(n) * 13.0); per *= 2.0; a *= 0.5; } return v / 0.97; }
  // x: distance to the nearest edge between cells, y: to the middle, z: chance of the cell.
  vec3 cells(vec2 u, vec2 per, float s) { vec2 p = u * per, i = floor(p); float a = 9.0, b = 9.0, id = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y), m = mod(c, per) + s, q = c + 0.1 + 0.8 * hash2(m) - p; float d = dot(q, q); if (d < a) { b = a; a = d; id = hash(m + 5.0); } else if (d < b) b = d; }
    return vec3(sqrt(b) - sqrt(a), sqrt(a), id); }`;

const SNOW = `${NOISE}
  float high(vec2 u) {
    vec2 w = u + (vec2(fbm(u, vec2(4.0), 3.0), fbm(u, vec2(4.0), 9.0)) - 0.5) * vec2(0.09, 0.05);
    // Ridges along the wind: steep on one side, with a long tail.
    float a = value(w * vec2(5.0, 19.0), vec2(5.0, 19.0), 1.0), b = value(w * vec2(9.0, 41.0) + a * 0.8, vec2(9.0, 41.0), 2.0), ridges = pow(1.0 - abs(2.0 * a - 1.0), 2.2) * 0.62 + pow(1.0 - abs(2.0 * b - 1.0), 2.0) * 0.26;
    float where = smoothstep(0.34, 0.62, fbm(u, vec2(3.0), 21.0)), h = 0.24 * fbm(w, vec2(5.0, 9.0), 31.0) + ridges * mix(0.12, 0.62, where);
    // A crust that the wind has broken away in scales.
    float edge = fbm(u, vec2(6.0, 9.0), 41.0) + (fbm(u, vec2(40.0), 43.0) - 0.5) * 0.12; h += smoothstep(0.5, 0.512, edge) * 0.13 + smoothstep(0.6, 0.61, edge) * 0.09;
    // Lumps that rolled and froze on.
    vec3 c = cells(u, vec2(46.0), 51.0), d = cells(u, vec2(120.0), 61.0);
    h += step(0.9, c.z) * sqrt(max(0.0, 1.0 - pow(c.y / (0.16 + 0.24 * fract(c.z * 77.0)), 2.0))) * 0.17 + step(0.82, d.z) * sqrt(max(0.0, 1.0 - pow(d.y / 0.33, 2.0))) * 0.07;
    return h + (fbm(u, vec2(90.0), 71.0) - 0.5) * 0.075 + (value(u * 700.0, vec2(700.0), 81.0) - 0.5) * 0.016;
  }
  void main() { gl_FragColor = vec4(high(u)); }`;
const CLIFF = `${NOISE}
  // The outside of many tilted planes: sharp creases, never a step.
  float facets(vec2 u, vec2 per, float s, float steep) { vec2 p = u * per, i = floor(p); float top = -9.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 c = i + vec2(x, y), m = mod(c, per) + s, q = p - c - hash2(m), t = hash2(m + 31.0) - 0.5; top = max(top, hash(m + 7.0) * 0.55 + dot(q, t) * 1.1 - length(q) * steep); }
    return top; }
  float high(vec2 u) {
    vec2 w = u + (vec2(fbm(u, vec2(6.0), 3.0), fbm(u, vec2(6.0), 9.0)) - 0.5) * 0.025;
    float soft = smoothstep(0.35, 0.65, fbm(u, vec2(3.0), 77.0));
    float h = facets(w, vec2(5.0, 3.0), 1.0, 0.42) * 0.62 + facets(w, vec2(12.0, 8.0), 2.0, 0.5) * 0.3 * (0.35 + soft) + facets(w, vec2(31.0, 23.0), 3.0, 0.55) * 0.11 * soft;
    return h * 0.85 + fbm(u, vec2(5.0, 9.0), 5.0) * 0.14 + (fbm(u, vec2(60.0, 80.0), 6.0) - 0.5) * 0.028 + (fbm(u, vec2(160.0), 7.0) - 0.5) * 0.008;
  }
  void main() { gl_FragColor = vec4(high(u)); }`;
const lean = (tile: number, tall: number, packed: boolean) => `uniform sampler2D from; void main() { vec2 e = vec2(1.0 / SIZE, 0.0); float k = ${(tall / tile / 2).toFixed(6)} * SIZE, h = texture2D(from, u).r, low = 0.0;
    for (int n = 0; n < 24; n++) { float a = float(n) * 2.399, r = (4.0 + float(n) * 1.3) / SIZE; low += max(0.0, texture2D(from, u + vec2(cos(a), sin(a)) * r).r - h); }
    gl_FragColor = vec4((texture2D(from, u - e.xy).r - texture2D(from, u + e.xy).r) * k, (texture2D(from, u - e.yx).r - texture2D(from, u + e.yx).r) * k, h, clamp(1.0 - low / 24.0 * 9.0, 0.0, 1.0));${packed ? ' gl_FragColor.rg = clamp(gl_FragColor.rg, -1.0, 1.0) * 0.5 + 0.502;' : ''} }`;
const INSIDE = `${NOISE}
  float line(float d, float w) { return exp(-d * d / (w * w)); }
  void main() {
    vec2 w = u + (vec2(fbm(u, vec2(3.0), 5.0), fbm(u, vec2(3.0), 6.0)) - 0.5) * 0.16 + (vec2(fbm(u, vec2(22.0), 7.0), fbm(u, vec2(22.0), 8.0)) - 0.5) * 0.02;
    vec3 a = cells(w, vec2(3.0, 2.0), 11.0), b = cells(w + 0.37, vec2(7.0, 5.0), 12.0), c = cells(w * vec2(1.0) + 0.71, vec2(15.0, 17.0), 13.0);
    float m = smoothstep(0.42, 0.6, fbm(u, vec2(4.0), 15.0)), k = smoothstep(0.45, 0.62, fbm(u + 0.4, vec2(5.0), 16.0));
    // Thin lines, some with a feathered plane beside them.
    float cracks = line(a.x, 0.012) * 0.9 + line(b.x, 0.017) * m * 0.8 + line(c.x, 0.03) * m * k * 0.5 + smoothstep(0.2, 0.0, a.x) * k * 0.22 * fbm(u, vec2(30.0, 9.0), 17.0);
    // Bubbles in strings, as air freezes in.
    float bubbles = 0.0; for (int n = 0; n < 4; n++) { float f = float(n); vec2 per = vec2(38.0, 20.0) * (1.0 + f * 0.9); vec3 q = cells(u + f * 0.13, per, 20.0 + f); float r = 0.09 + 0.16 * fract(q.z * 91.0); bubbles += step(0.62, q.z) * (smoothstep(r, r * 0.5, q.y) * 0.45 + line(q.y - r * 0.85, 0.04)) * smoothstep(0.38, 0.62, fbm(u + f * 0.21, vec2(5.0, 3.0), 30.0 + f)); }
    gl_FragColor = vec4(min(cracks, 1.0), min(bubbles, 1.0), smoothstep(0.36, 0.72, fbm(w, vec2(4.0, 6.0), 40.0)) * (0.55 + 0.45 * fbm(u, vec2(9.0, 40.0), 41.0)), fbm(u, vec2(24.0), 50.0));
  }`;

/** Works the pictures out; they stay for the next level. */
export function cook(renderer: WebGLRenderer) {
  if (COOKED.snow.value) return;
  const scene = new Scene(), quad = new Mesh(new PlaneGeometry(2, 2)), camera = new OrthographicCamera(), before = renderer.getRenderTarget(); quad.frustumCulled = false; scene.add(quad);
  const paint = (size: number, fragment: string, type: typeof HalfFloatType | typeof UnsignedByteType, from?: Texture): WebGLRenderTarget => {
    const t = new WebGLRenderTarget(size, size, { type, format: RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 8 });
    const m = new ShaderMaterial({ depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { from: { value: from ?? null } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `#define SIZE ${size.toFixed(1)}\nprecision highp float; varying vec2 u; ${fragment}` });
    quad.material = m; renderer.setRenderTarget(t); renderer.render(scene, camera); m.dispose(); return t;
  };
  const size = 2048, high = paint(size, SNOW, HalfFloatType); COOKED.snow.value = paint(size, lean(SNOW_TILE, SNOW_HIGH, false), HalfFloatType, high.texture).texture; high.dispose();
  const face = paint(1024, CLIFF, HalfFloatType); COOKED.cliff.value = paint(1024, lean(10.9, 2.1, true), HalfFloatType, face.texture).texture; face.dispose();
  COOKED.inside.value = paint(1024, INSIDE, UnsignedByteType).texture;
  renderer.setRenderTarget(before); quad.geometry.dispose();
}
