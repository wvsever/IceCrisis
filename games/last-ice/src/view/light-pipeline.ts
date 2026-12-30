import { BackSide, DepthTexture, DoubleSide, HalfFloatType, LinearFilter, Matrix4, Mesh, MeshNormalMaterial, NearestFilter, ShaderMaterial, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget, type Material, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { LAMPS, SHARE, SUN_TILE } from './light-shade';
import { Step } from './light-screen';
import { AIR } from './light-smoke';

const SOLID = 1, LEVELS = 6;
const GRAIN = 'float grainAt(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';

/** One broken point (not a number, or endless) would otherwise spread over the picture through every blur. */
const SANE = 'float sane1(float v) { return v >= 0.0 && v < 6e4 ? min(v, 60.0) : 0.0; } vec3 sane(vec3 c) { return vec3(sane1(c.r), sane1(c.g), sane1(c.b)); }';

/** What the air is like around her: how much of the light it catches. */
export interface Haze { dust: number; sun: Vector3; /** How far the eye opens in the dark. */ most: number }

/** Draws one picture: how open everything is, the scene, light in the air, glow, the eye getting used to the dark, and the film. */
export class Pipeline {
  private readonly half = { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter } as const;
  private readonly solid = new WebGLRenderTarget(4, 4, { depthTexture: new DepthTexture(4, 4, UnsignedIntType), minFilter: NearestFilter, magFilter: NearestFilter });
  private readonly ao = [0, 1].map(() => new WebGLRenderTarget(4, 4, { ...this.half, minFilter: NearestFilter, magFilter: NearestFilter }));
  private readonly picture: WebGLRenderTarget;
  private readonly beams = [0, 1].map(() => new WebGLRenderTarget(4, 4, this.half));
  private readonly glow = Array.from({ length: LEVELS }, () => new WebGLRenderTarget(4, 4, this.half));
  private readonly glowUp = Array.from({ length: LEVELS - 1 }, () => new WebGLRenderTarget(4, 4, this.half));
  private readonly eye = [0, 1].map(() => new WebGLRenderTarget(1, 1, { ...this.half, minFilter: NearestFilter, magFilter: NearestFilter }));
  private readonly film = new WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  private readonly flat = new MeshNormalMaterial({ side: DoubleSide });
  private seen = 0; private turn = 0; private used = false; private count = 0;
  haze: Haze = { dust: 0.004, sun: new Vector3(), most: 1.62 };

  private readonly openness = new Step({ depth: null, normals: null, size: new Vector2(), lens: new Vector2(), near: 0.1, far: 900 }, /* glsl */`
    uniform sampler2D depth, normals; uniform vec2 size, lens; uniform float near, far; ${GRAIN}
    float away(vec2 uv) { return near * far / (far - textureLod(depth, uv, 0.0).r * (far - near)); }
    vec3 at(vec2 uv) { float z = away(uv); return vec3((uv * 2.0 - 1.0) * lens * z, -z); }
    void main() {
      float z = away(uv_); if (z > 300.0) { gl_FragColor = vec4(1.0, min(z, 900.0), 0.0, 1.0); return; }
      vec3 P = at(uv_) * 0.9985, V = normalize(-P), N = normalize(texture2D(normals, uv_).xyz * 2.0 - 1.0); const float R = 1.5;
      float reach = min(R / (z * lens.y) * 0.5 * size.y, size.y * 0.22), turn = grainAt(gl_FragCoord.xy), jump = grainAt(gl_FragCoord.yx + 17.0), open = 0.0;
      for (int s = 0; s < 3; s++) {
        float a = (float(s) + turn) * 1.0471976; vec2 way = vec2(cos(a), sin(a)); vec3 D = vec3(way, 0.0), side = normalize(cross(D - dot(D, V) * V, V)), flat_ = N - side * dot(N, side); float l = length(flat_);
        float cn = clamp(dot(flat_, V) / max(l, 1e-4), -1.0, 1.0), n = sign(dot(D - dot(D, V) * V, flat_)) * acos(cn), low0 = cos(n + 1.5707963), low1 = cos(n - 1.5707963), h0 = low0, h1 = low1;
        for (int k = 0; k < 7; k++) {
          float t = (float(k) + jump) / 7.0; vec2 o = way * (t * t * reach + 1.4) / size;
          vec3 a0 = at(uv_ + o) - P, a1 = at(uv_ - o) - P; float d0 = length(a0), d1 = length(a1);
          h0 = max(h0, mix(low0, dot(a0 / d0, V), smoothstep(R, R * 0.35, d0))); h1 = max(h1, mix(low1, dot(a1 / d1, V), smoothstep(R, R * 0.35, d1)));
        }
        float b0 = -acos(clamp(h1, -1.0, 1.0)), b1 = acos(clamp(h0, -1.0, 1.0)); b0 = n + max(b0 - n, -1.5707963); b1 = n + min(b1 - n, 1.5707963);
        open += l * 0.25 * ((cn + 2.0 * b0 * sin(n) - cos(2.0 * b0 - n)) + (cn + 2.0 * b1 * sin(n) - cos(2.0 * b1 - n)));
      }
      gl_FragColor = vec4(mix(pow(clamp(open / 3.0, 0.03, 1.0), 1.35), 1.0, smoothstep(60.0, 160.0, z)), z, 0.0, 1.0);
    }`);
  /** Smooths without crossing the edges of things. */
  private readonly smooth = new Step({ from: null, way: new Vector2() }, /* glsl */`uniform sampler2D from; uniform vec2 way;
    void main() { vec4 c = texture2D(from, uv_); float all = 1.0, sum = c.r; for (int n = -4; n <= 4; n++) { if (n == 0) continue; vec2 s = texture2D(from, uv_ + way * float(n)).rg; float w = exp(-float(n * n) * 0.09) * max(0.0, 1.0 - abs(s.g - c.g) / (0.03 + c.g * 0.02)); sum += s.r * w; all += w; } gl_FragColor = vec4(sum / all, c.g, 0.0, 1.0); }`);
  /** Light that the cold air catches: the sun where its shadow leaves a way through, and the glow around lamps. */
  private readonly air = new Step({ ao: null, size: new Vector2(), lens: new Vector2(), world: new Matrix4(), eyeAt: new Vector3(), sunMap: null, sunTone: new Vector3(), dust: 0, lightShare: SHARE, lampAt: AIR.lampAt.value, lampTone: AIR.lampTone.value, clock: 0 }, /* glsl */`
    ${SANE} struct LightShare { mat4 cascade[3]; vec3 toSun; }; uniform LightShare lightShare; uniform sampler2D ao, sunMap; uniform vec2 size, lens; uniform mat4 world; uniform vec3 eyeAt, sunTone, lampAt[${LAMPS}], lampTone[${LAMPS}]; uniform float dust, clock; ${GRAIN} ${SUN_TILE}
    float lit(vec3 p) { vec3 a = (lightShare.cascade[0] * vec4(p, 1.0)).xyz; if (any(greaterThan(abs(a.xy - 0.5), vec2(0.49)))) return 1.0; vec3 b = (lightShare.cascade[1] * vec4(p, 1.0)).xyz; bool close = all(lessThan(abs(b.xy - 0.5), vec2(0.48))); return step((close ? b.z : a.z) - 0.0002, textureLod(sunMap, sunTile(close ? 1 : 0, close ? b.xy : a.xy), 0.0).r); }
    void main() {
      float z = texture2D(ao, uv_).g; vec3 ray = vec3((uv_ * 2.0 - 1.0) * lens, -1.0); float stretch = length(ray); vec3 d = mat3(world) * (ray / stretch); float l = min(z * stretch, 46.0);
      float jump = grainAt(gl_FragCoord.xy), sum = 0.0; const int COUNT = 40;
      for (int n = 0; n < COUNT; n++) { float t = (float(n) + jump) / float(COUNT); t *= t; float w = 2.0 * (float(n) + jump) / float(COUNT) / float(COUNT); vec3 p = eyeAt + d * t * l;
        float drift = 0.75 + 0.25 * sin(p.x * 0.9 + clock * 0.21 + sin(p.z * 0.7 - clock * 0.13) * 1.6) * sin(p.y * 0.8 - clock * 0.17 + p.z * 0.5); sum += lit(p) * w * drift; }
      float c = dot(d, lightShare.toSun), phase = 0.35 + 0.65 * pow(0.5 + 0.5 * c, 4.0) * 1.6; vec3 color = sunTone * sum * l * dust * phase;
      for (int n = 0; n < ${LAMPS}; n++) { vec3 o = lampAt[n] - eyeAt; float b = dot(o, d), h = sqrt(max(dot(o, o) - b * b, 0.02) + 0.05), far = min(z * stretch, 60.0); if (h > 9.0) continue; color += lampTone[n] * (atan((far - b) / h) - atan(-b / h)) / h * 0.0016 * smoothstep(9.0, 3.0, h); }
      gl_FragColor = vec4(sane(color), z);
    }`);
  private readonly airSmooth = new Step({ from: null, way: new Vector2() }, /* glsl */`uniform sampler2D from; uniform vec2 way;
    void main() { vec4 c = texture2D(from, uv_); vec3 sum = c.rgb; float all = 1.0; for (int n = -4; n <= 4; n++) { if (n == 0) continue; vec4 s = texture2D(from, uv_ + way * float(n)); float w = exp(-float(n * n) * 0.1) * max(0.05, 1.0 - abs(s.a - c.a) / (0.3 + c.a * 0.15)); sum += s.rgb * w; all += w; } gl_FragColor = vec4(sum / all, c.a); }`);
  private readonly shrink = new Step({ from: null, step_: new Vector2(), first: 0 }, /* glsl */`${SANE} uniform sampler2D from; uniform vec2 step_; uniform float first;
    vec3 s(vec2 o) { return sane(texture2D(from, uv_ + o * step_).rgb); } float tame(vec3 c) { return first > 0.5 ? 1.0 / (1.0 + max(c.r, max(c.g, c.b))) : 1.0; }
    void main() { vec3 a = s(vec2(-1, -1)), b = s(vec2(1, -1)), c = s(vec2(-1, 1)), d = s(vec2(1, 1)), m = s(vec2(0)), e = s(vec2(-2, 0)), f = s(vec2(2, 0)), g = s(vec2(0, -2)), h = s(vec2(0, 2)), i = s(vec2(-2, -2)), j = s(vec2(2, -2)), k = s(vec2(-2, 2)), l = s(vec2(2, 2));
      vec3 g0 = (a + b + c + d) * 0.25, g1 = (i + e + g + m) * 0.25, g2 = (g + j + m + f) * 0.25, g3 = (e + m + k + h) * 0.25, g4 = (m + f + h + l) * 0.25; float w0 = 0.5 * tame(g0), w1 = 0.125 * tame(g1), w2 = 0.125 * tame(g2), w3 = 0.125 * tame(g3), w4 = 0.125 * tame(g4);
      vec3 r = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4); gl_FragColor = vec4(any(isnan(r)) ? vec3(0.0) : r, 1.0); }`);
  private readonly spread = new Step({ from: null, over: null, step_: new Vector2(), wide: 0.7 }, /* glsl */`uniform sampler2D from, over; uniform vec2 step_; uniform float wide; vec3 s(vec2 o) { return texture2D(from, uv_ + o * step_).rgb; }
    void main() { vec3 c = s(vec2(0)) * 4.0 + (s(vec2(-1, 0)) + s(vec2(1, 0)) + s(vec2(0, -1)) + s(vec2(0, 1))) * 2.0 + s(vec2(-1)) + s(vec2(1)) + s(vec2(-1, 1)) + s(vec2(1, -1)); gl_FragColor = vec4(mix(texture2D(over, uv_).rgb, c / 16.0, wide), 1.0); }`);
  /** The eye: how bright the picture is, mostly in its middle, and slowly used to it. */
  private readonly meter = new Step({ from: null, before: null, quick: 1 }, /* glsl */`uniform sampler2D from, before; uniform float quick;
    void main() { float sum = 0.0, all = 0.0; for (int y = 0; y < 12; y++) for (int x = 0; x < 16; x++) { vec2 p = (vec2(x, y) + 0.5) / vec2(16.0, 12.0), q = (p - vec2(0.5, 0.42)) * vec2(1.3, 1.5); float w = exp(-dot(q, q) * 3.0); sum += w * log(clamp(dot(texture2D(from, p).rgb, vec3(0.2126, 0.7152, 0.0722)), 0.004, 4.0)); all += w; }
      gl_FragColor = vec4(mix(texture2D(before, vec2(0.5)).r, sum / all, quick), 0.0, 0.0, 1.0); }`);
  private readonly develop = new Step({ from: null, glow: null, air: null, eye: null, glowing: 0, base: 1, most: 1.62, clock: 0, size: new Vector2() }, /* glsl */`${SANE} uniform sampler2D from, glow, air, eye; uniform float glowing, base, most, clock; uniform vec2 size;
    vec3 fit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 film(vec3 c) { const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); return clamp(o * fit(i * (c / 0.6)), 0.0, 1.0); }
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec3 c = sane(texture2D(from, uv_).rgb); if (glowing > 0.5) { c += texture2D(air, uv_).rgb; c = mix(c, texture2D(glow, uv_).rgb, 0.05); }
      // Half way to what the eye would do: dark rooms stay dark, open snow stays bright.
      float seen = exp(texture2D(eye, vec2(0.5)).r); c *= base * clamp(pow(0.72 / seen, 0.4), 1.0, most);
      vec2 q = uv_ - 0.5; c *= 1.0 - dot(q, q) * 0.34;
      c = film(c); c = mix(c, c * c * (3.0 - 2.0 * c), 0.16); // A little more contrast in the middle, as film has.
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float l = dot(c, vec3(0.299, 0.587, 0.114)), g = hash(gl_FragCoord.xy + fract(clock * 7.13) * 611.0) + hash(gl_FragCoord.yx + fract(clock * 3.71) * 317.0) - 1.0; c += g * mix(0.017, 0.007, l);
      gl_FragColor = vec4(c, l);
    }`);
  /** Smooths the stairs that are left on bright edges, along the edge. */
  private readonly edges = new Step({ from: null, size: new Vector2() }, /* glsl */`uniform sampler2D from; uniform vec2 size; float l(vec2 p) { return texture2D(from, p).a; }
    void main() {
      vec2 e = 1.0 / size; vec4 c = texture2D(from, uv_); float m = c.a, n = l(uv_ + vec2(0, e.y)), s = l(uv_ - vec2(0, e.y)), w = l(uv_ - vec2(e.x, 0)), o = l(uv_ + vec2(e.x, 0)), hi = max(m, max(max(n, s), max(w, o))), lo = min(m, min(min(n, s), min(w, o))), range = hi - lo;
      if (range < max(0.05, hi * 0.13)) { gl_FragColor = vec4(c.rgb, 1.0); return; }
      float nw = l(uv_ + vec2(-e.x, e.y)), ne = l(uv_ + e), sw = l(uv_ - e), se = l(uv_ + vec2(e.x, -e.y)); vec2 d = vec2((nw + ne) - (sw + se), (nw + sw) - (ne + se)); float cut = max((nw + ne + sw + se) * 0.03, 1.0 / 128.0), k = 1.0 / (min(abs(d.x), abs(d.y)) + cut); d = clamp(d * k, vec2(-8.0), vec2(8.0)) * e;
      vec3 a = 0.5 * (texture2D(from, uv_ + d * (1.0 / 3.0 - 0.5)).rgb + texture2D(from, uv_ + d * (2.0 / 3.0 - 0.5)).rgb), b = a * 0.5 + 0.25 * (texture2D(from, uv_ - d * 0.5).rgb + texture2D(from, uv_ + d * 0.5).rgb); float lb = dot(b, vec3(0.299, 0.587, 0.114));
      gl_FragColor = vec4(lb < lo || lb > hi ? a : b, 1.0);
    }`);

  /** `quick`: gets used to the light at once, for single pictures in tests. */
  constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene, private readonly camera: PerspectiveCamera, private low: boolean, private readonly quick: boolean) {
    this.picture = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: low ? 0 : 4 }); this.set(low);
  }
  /** Low graphics: only the picture itself, the eye and the film. */
  set(low: boolean) { this.low = low; SHARE.lite = low ? 1 : 0; if (this.picture.samples !== (low ? 0 : 4)) { this.picture.samples = low ? 0 : 4; this.picture.dispose(); } }
  resize(w: number, h: number) {
    SHARE.size.set(w, h); for (const t of [this.solid, this.picture, this.film, ...this.ao]) t.setSize(w, h);
    const half = (n: number) => [Math.max(1, Math.round(w / 2 ** n)), Math.max(1, Math.round(h / 2 ** n))] as const; for (const t of this.beams) t.setSize(...half(1));
    this.glow.forEach((t, n) => t.setSize(...half(n + 1))); this.glowUp.forEach((t, n) => t.setSize(...half(n + 1)));
  }
  /** Marks everything solid, which is what hollows and soft edges are worked out from. */
  private mark() {
    this.scene.traverse((o) => { if (!(o instanceof Mesh)) return; const m = o.material as Material; if (!Array.isArray(m) && !m.transparent && m.depthWrite && m.side !== BackSide && !(m instanceof ShaderMaterial) && m.alphaTest === 0) o.layers.enable(SOLID); else o.layers.disable(SOLID); });
  }
  /** `sunMap` comes from the shadow of the picture before, which is the same but for the first. */
  render(seconds: number, time: number, sunMap: () => Texture | null) {
    const { renderer, scene, camera, low } = this, { size } = SHARE, texel = (t: WebGLRenderTarget) => new Vector2(1 / t.width, 1 / t.height), tall = Math.tan((camera.fov * Math.PI) / 360), lens = new Vector2(tall * camera.aspect, tall), count = renderer.info.render.frame;
    if (!low) {
      if (this.seen++ % 60 === 0) this.mark();
      const { background } = scene, mask = camera.layers.mask, shadows = renderer.shadowMap.autoUpdate; scene.background = null; scene.overrideMaterial = this.flat; camera.layers.set(SOLID); renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.solid); renderer.render(scene, camera);
      scene.background = background; scene.overrideMaterial = null; camera.layers.mask = mask; renderer.shadowMap.autoUpdate = shadows;
      this.openness.draw(renderer, this.ao[0]!, { depth: this.solid.depthTexture, normals: this.solid.texture, size, lens, near: camera.near, far: camera.far });
      this.smooth.draw(renderer, this.ao[1]!, { from: this.ao[0]!.texture, way: new Vector2(1 / size.x, 0) }); SHARE.ao = null; this.smooth.draw(renderer, this.ao[0]!, { from: this.ao[1]!.texture, way: new Vector2(0, 1 / size.y) }); SHARE.ao = this.ao[0]!.texture;
    }
    AIR.sunMap.value = sunMap();
    renderer.setRenderTarget(this.picture); renderer.render(scene, camera);
    if (!low) {
      const [a, b] = this.beams as [WebGLRenderTarget, WebGLRenderTarget], e = texel(a);
      this.air.draw(renderer, a, { ao: SHARE.ao, lens, world: camera.matrixWorld, eyeAt: camera.position, sunMap: sunMap(), sunTone: this.haze.sun, dust: sunMap() ? this.haze.dust : 0, clock: time });
      this.airSmooth.draw(renderer, b, { from: a.texture, way: new Vector2(e.x, 0) }); this.airSmooth.draw(renderer, a, { from: b.texture, way: new Vector2(0, e.y) });
      let from: WebGLRenderTarget = this.picture; this.glow.forEach((t, n) => { this.shrink.draw(renderer, t, { from: from.texture, step_: texel(from), first: n ? 0 : 1 }); from = t; });
      for (let n = LEVELS - 2; n >= 0; n--) { this.spread.draw(renderer, this.glowUp[n]!, { from: from.texture, over: this.glow[n]!.texture, step_: texel(from) }); from = this.glowUp[n]!; }
    }
    const [now, before] = this.turn ? [this.eye[1]!, this.eye[0]!] : [this.eye[0]!, this.eye[1]!];
    this.meter.draw(renderer, now, { from: low ? this.picture.texture : this.glow[2]!.texture, before: before.texture, quick: this.quick || !this.used ? 1 : 1 - Math.exp(-seconds * 1.1) });
    this.develop.draw(renderer, this.film, { from: this.picture.texture, glow: low ? null : this.glowUp[0]!.texture, air: low ? null : this.beams[0]!.texture, eye: now.texture, glowing: low ? 0 : 1, base: renderer.toneMappingExposure, most: this.haze.most, clock: time, size });
    this.edges.draw(renderer, null, { from: this.film.texture, size });
    if (renderer.info.render.frame !== count) { this.turn = 1 - this.turn; this.used = ++this.count > 3; }
  }
  dispose() { for (const t of [this.solid, this.picture, this.film, ...this.ao, ...this.beams, ...this.glow, ...this.glowUp, ...this.eye]) t.dispose(); for (const s of [this.openness, this.smooth, this.air, this.airSmooth, this.shrink, this.spread, this.meter, this.develop, this.edges]) s.dispose(); this.flat.dispose(); SHARE.ao = null; }
}
