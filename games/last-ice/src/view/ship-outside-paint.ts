import { CanvasTexture, Color, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from 'three';
import type { Look, Photo } from './photos';
import type { Stage } from './stage';

/** Deck floods: place and strength. Their light on the ship herself is painted into her materials, because only five real lamps shine at a time. */
export const FLOODS = [[-7.9, 16.4, 10.6, 34], [7.9, 16.4, 10.6, 34], [-6.3, 18, 43.6, 13], [6.3, 18, 43.6, 13], [0, 24.6, 26, 40], [0, 13.9, 2.6, 12], [-8.2, 12.4, 64, 9], [8.2, 12.4, 64, 9], [0, 12.4, 73.4, 14], [0, 24.6, 57, 14]] as const;
/** Metres between the lamps along her side. */
export const LAMPS_EVERY = 13;
const f = (n: number) => n.toFixed(2);

const HELP = `
  uniform float uPow;
  // A line of half width w around d = 0 that fades out instead of flickering when it is thinner than a pixel.
  float lineAt(float d, float w) { float f = fwidth(d) + 1e-5; return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
  float every(float x, float p) { return (abs(fract(x / p + 0.5) - 0.5)) * p; }
  float luck(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
  // Rust or ice that runs down from a point: ds beside it, dy below it.
  float runs(float ds, float dy, float wide, float len) { return step(0.0, dy) * smoothstep(wide * (0.4 + 0.6 * exp(-dy)), 0.0, ds) * smoothstep(len, len * 0.15, dy); }
  const vec4 FLOOD[${FLOODS.length}] = vec4[${FLOODS.length}](${FLOODS.map((l) => `vec4(${l.map(f).join(', ')})`).join(', ')});
  vec3 wash(vec3 W, vec3 N) { float s = 0.0; for (int i = 0; i < ${FLOODS.length}; i++) { vec3 d = FLOOD[i].xyz - W; float r = dot(d, d); s += max(dot(N, d), 0.0) / sqrt(r) * FLOOD[i].w / (r + 9.0); } return s * uPow * vec3(1.0, 0.74, 0.45) * 0.42; }
  // Lamps under the deck's edge throw cones down her side.
  vec3 cones(vec3 W) { if (W.z < 0.5 || abs(W.x) < 8.9) return vec3(0.0); float a = every(W.z - 5.5, ${LAMPS_EVERY.toFixed(1)}), d = max(8.2 - W.y, 0.0) + 0.35; return uPow * vec3(1.0, 0.74, 0.45) * step(W.y, 8.35) * exp(-pow(a / (0.35 + d * 0.62), 2.0)) * 1.05 / (0.9 + d * 0.55 + d * d * 0.06); }
`;

/** Welded steel in marine paint, seen on every face: s runs along the ship, y up. */
const SIDE = `
  float s = aN.x > aN.z ? P.z : P.x, y = P.y; vec3 along = aN.x > aN.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  float n1 = texture2D(pNoise, vec2(s, y) * 0.043).r, n2 = texture2D(pNoise, vec2(s * 0.8, y * 0.07)).r, n3 = texture2D(pNoise, vec2(s * 0.03, y * 0.8) + 0.3).r, n4 = texture2D(pNoise, vec2(s, y) * 0.37).r;
  vec3 RUST = mix(vec3(0.13, 0.042, 0.016), vec3(0.3, 0.115, 0.04), n4);`;

/** The hull below the deck: red, with a black ice belt that the ice has scraped to bare steel. */
const HULL = `${SIDE}
  float row = floor(y / 1.9), seamY = lineAt(every(y, 1.9), 0.014), seamS = lineAt(every(s + row * 3.1, 7.6), 0.009) * 0.6, seam = max(seamY, seamS);
  // The plating has sunk a little between the frames.
  pLean += along * sin(s * 8.976) * (0.05 + 0.09 * n1) + vec3(0.0, sin(y * 3.3 + n1 * 4.0) * 0.035, 0.0);
  float bow = smoothstep(1.0, -5.0, W.z), belt = smoothstep(3.7 + bow * 1.6, 0.7, y + (n1 - 0.5) * 3.2), edge = 2.35;
  bool rim = abs(W.x) < 4.1 && W.z > 20.0 && W.z < 34.0; if (rim) albedo = vec3(0.16, 0.18, 0.18) * dot(albedo, vec3(3.0));
  // Some plates were painted later than others.
  float fresh = luck(vec2(row, floor((s + row * 3.1) / 7.6 + 0.5)));
  albedo *= (0.78 + 0.34 * n1) * mix(0.86, 1.1, fresh); albedo = mix(albedo, vec3(dot(albedo, vec3(0.4))) + vec3(0.06, 0.05, 0.045), 0.18 * smoothstep(0.35, 0.7, n2));
  albedo = mix(albedo, vec3(0.022, 0.025, 0.029) * (0.7 + n1), step(y, edge)); albedo = mix(albedo, vec3(0.6, 0.58, 0.53) * (0.8 + 0.3 * n1), lineAt(y - edge - 0.07, 0.07) * smoothstep(0.62, 0.42, n1 * 0.5 + n4 * 0.5));
  float bare = belt * smoothstep(0.47, 0.6, n3 * 0.75 + n4 * 0.25 + belt * 0.14 - 0.03), chips = smoothstep(0.66, 0.72, n4 * 0.7 + n1 * 0.3 + seam * 0.12);
  albedo = mix(albedo, mix(vec3(0.21, 0.22, 0.225), vec3(0.4, 0.42, 0.43), n4), bare); metal = mix(metal, 0.75, bare); rough = mix(rough, 0.42 + 0.2 * n1, bare);
  float cell = floor(s / 7.0 + 0.5), len = 1.5 + 5.0 * luck(vec2(cell, 3.0)), wob = (n4 - 0.5) * 0.12;
  float rust = runs(every(s + wob, 7.0), 8.45 - y, 0.3, len) * 0.95 + runs(every(s - 3.0 + wob, 6.0), 5.12 - y, 0.2, 0.6 + 1.6 * luck(vec2(floor((s - 3.0) / 6.0 + 0.5), 8.0))) * 0.7;
  if (W.z < -0.5) rust += runs(abs(s + 4.4 + wob * 2.0), 5.4 - y, 0.75, 5.2) * 1.1;
  rust += seam * smoothstep(0.45, 0.62, n2) * 0.7 + chips * 0.9 + belt * smoothstep(0.55, 0.7, n2) * 0.55 + smoothstep(8.6, 8.95, y) * smoothstep(0.42, 0.6, n4) * 0.5;
  rust = clamp(rust * (0.45 + 0.9 * n2 + 0.3 * n4), 0.0, 1.0); albedo = mix(albedo, RUST, rust * 0.9); metal *= 1.0 - rust; rough = mix(rough, 0.88, rust);
  // Cooling water has frozen on her side below the outlets, and spray above the ice.
  float ice = runs(every(s - 9.0 + wob, 19.0), 3.75 - y, 0.42, 5.0) * smoothstep(0.3, 0.5, n2 + 0.12) + smoothstep(0.75, 0.0, y + (n2 - 0.5) * 1.6);
  ice = clamp(ice, 0.0, 1.0); albedo = mix(albedo, vec3(0.5, 0.6, 0.67), ice * 0.8); metal *= 1.0 - ice; rough = mix(rough, 0.35, ice);
  albedo *= 1.0 - seam * 0.5; pLean.y += seamY * 0.35; glow = albedo * wash(W, N) * 0.8;
  glow += albedo * cones(W);`;

/** The bridge building: off-white, with decks, seams and streaks below everything that holds water. */
const HOUSE = `${SIDE}
  if (N.y > 0.6) { float t = texture2D(pNoise, P.xz * 0.31).r; albedo = mix(vec3(0.045, 0.105, 0.075), vec3(0.17, 0.07, 0.04), smoothstep(0.52, 0.66, t * 0.6 + grain * 0.4)); albedo *= 1.0 - 0.5 * max(lineAt(every(P.x, 2.4), 0.012), lineAt(every(P.z, 3.0), 0.012)); albedo *= 1.0 - 0.75 * smoothstep(6.5, 1.0, length(W.xz - vec2(0.0, 62.0))) * step(20.5, W.y); }
  else {
    float deckY = y < 12.0 ? 12.0 : y < 14.6 ? 14.6 : y < 17.0 ? 17.0 : 21.0, below = deckY - y;
    float seam = max(lineAt(every(s + floor(y / 1.5) * 1.3, 4.6), 0.01), lineAt(every(y - 0.2, 1.5), 0.01)) * 0.7;
    pLean += along * sin(s * 10.47) * (0.012 + 0.03 * n1);
    albedo *= 0.8 + 0.3 * n1; albedo *= mix(vec3(1.0), vec3(0.74, 0.7, 0.62), smoothstep(0.42, 0.72, n2) * 0.5); albedo *= mix(0.72, 1.0, smoothstep(9.0, 10.2, y + n4 * 0.5));
    float len = 0.35 + 1.5 * luck(vec2(floor(s / 0.9), deckY)), rust = runs(every(s + (n4 - 0.5) * 0.1, 0.9), below - 0.05, 0.12 * luck(vec2(floor(s / 0.9 + 0.5), deckY + 4.0)), len) * 0.85;
    rust += seam * smoothstep(0.5, 0.62, n2) * 0.7 + smoothstep(0.73, 0.79, n4 * 0.6 + n1 * 0.4) + smoothstep(9.5, 9.05, y + (n4 - 0.5) * 0.9) * 0.6; rust = clamp(rust * (0.5 + n2), 0.0, 1.0);
    albedo = mix(albedo, RUST * 1.25, rust * 0.8); rough = mix(rough, 0.9, rust); albedo *= 1.0 - seam * 0.35;
    if (abs(W.x) < 6.5 && W.z > 46.05 && W.z < 49.0) albedo *= 0.6;
  }
  glow = albedo * wash(W, N);`;

/** Deck paint, trodden through to primer and steel, with snow in the lee of what stands on it. The wind blows along +X. */
const DECK = `
  float n1 = texture2D(pNoise, P.xz * 0.041).r, n2 = texture2D(pNoise, P.xz * 0.19 + 0.4).r, n4 = texture2D(pNoise, P.xz * 0.83).r, r;
  vec2 p = P.xz;
  float seam = max(lineAt(every(p.x - 0.75 + 1.5, 3.0), 0.012), lineAt(every(p.y + floor((p.x + 0.75) / 3.0) * 2.3, 7.5), 0.012));
  float fine = texture2D(pNoise, p * 2.7).b; albedo *= (0.72 + 0.5 * n1) * (0.9 + 0.2 * fine); pLean += vec3(texture2D(pNoise, p * 3.1).b - 0.5, 0.0, fine - 0.5) * 0.12 + vec3(sin(p.x * 10.47), 0.0, 0.0) * 0.022;
  // Yellow lanes, worn like the rest.
  float lane = lineAt(abs(p.x) - 4.75, 0.06) * step(3.0, p.y) * step(p.y, 38.6), hatch = max(abs(p.x) - 4.0, abs(p.y - 27.0) - 5.0);
  float stripes = step(0.36, hatch) * step(hatch, 0.95) * step(0.5, fract((p.x + p.y) * 0.8));
  albedo = mix(albedo, vec3(0.42, 0.25, 0.035), max(lane, stripes) * 0.9); if (hatch > 0.36 && hatch < 0.95 && stripes < 0.5) albedo *= 0.35;
  float tread = 0.16 * exp(-pow((abs(p.x) - 4.3) / 1.0, 2.0)) + 0.13 * exp(-p.x * p.x / 3.0) * step(p.y, 16.0) + 0.1 * smoothstep(1.6, 0.3, hatch);
  float use = n2 * 0.42 + n4 * 0.34 + n1 * 0.24 + tread, worn = smoothstep(0.62, 0.7, use), deep = smoothstep(0.7, 0.8, use);
  albedo = mix(albedo, vec3(0.11, 0.05, 0.036) * (0.7 + 0.6 * n4), worn * 0.8); albedo = mix(albedo, mix(vec3(0.17, 0.175, 0.18), vec3(0.17, 0.075, 0.035), smoothstep(0.4, 0.6, n1)), deep * 0.9); metal = mix(metal, 0.45, deep); rough = mix(rough, 0.6, deep);
  float rust = seam * 0.6 + smoothstep(8.75, 8.98, abs(p.x)) * n4; albedo = mix(albedo, vec3(0.13, 0.05, 0.022), clamp(rust, 0.0, 1.0) * 0.8); albedo *= 1.0 - seam * 0.35;
  // Meltwater that froze again: dark and slippery.
  float glaze = smoothstep(0.56, 0.66, n1 * 0.7 + texture2D(pNoise, p * 0.11 + 0.7).r * 0.3); albedo *= 1.0 - glaze * 0.35; rough = mix(rough, 0.2, glaze * 0.8);
  albedo = mix(albedo, albedo * 0.55, smoothstep(0.55, 0.75, texture2D(pNoise, p * 0.09 + 0.2).r) * 0.7);
  const vec4 STANDS[8] = vec4[8](vec4(-8.0, -5.4, 15.0, 21.0), vec4(5.4, 8.0, 26.0, 32.0), vec4(-2.5, 3.5, 16.5, 19.5), vec4(-8.0, -5.4, 25.0, 31.0), vec4(-7.0, -1.0, 39.2, 42.2), vec4(-7.0, 7.0, 46.0, 70.0), vec4(-0.4, 0.4, 5.6, 6.4), vec4(-8.75, -8.25, 9.55, 10.05));
  float drift = 0.0, close = 0.0; for (int i = 0; i < 8; i++) { vec4 b = STANDS[i]; vec2 h = vec2(b.y - b.x, b.w - b.z) * 0.5, c = vec2(b.x + b.y, b.z + b.w) * 0.5; float d = length(max(abs(p - c - vec2(0.45, 0.0)) - h, 0.0)), e = length(max(abs(p - c) - h, 0.0)); drift = max(drift, exp(-d * (1.5 - 0.5 * min(1.0, h.x * 0.4)))); close = max(close, exp(-e * 2.6)); }
  float dust = texture2D(pNoise, vec2(p.x * 0.05, p.y * 0.22)).r, lies = smoothstep(0.6, 0.92, drift * 0.66 + dust * 0.3 + n1 * 0.22 + n4 * 0.2 + smoothstep(7.6, 9.0, p.x) * 0.1 + smoothstep(2.0, -9.0, p.y) * 0.04) * step(0.0, hatch);
  albedo *= 1.0 - close * 0.45;
  albedo = mix(albedo, vec3(0.6, 0.67, 0.75) * (0.86 + 0.25 * n4), lies); rough = mix(rough, 0.95, lies); metal *= 1.0 - lies; pLean = mix(pLean, vec3(n4 - 0.5, 0.0, n2 - 0.5) * 0.9, lies * 0.7); shade = mix(shade, 1.0, lies);
  glow = albedo * wash(W, vec3(0.0, 1.0, 0.0));`;

/** Fittings: the same worn paint on everything small, with rust in patches and where water stays. */
const PARTS = `
  vec2 at = aN.y > 0.6 ? P.xz : aN.x > aN.z ? P.zy : P.xy; bool flat_ = aN.y > 0.6;
  float n4 = texture2D(pNoise, at * 0.33).r, n5 = texture2D(pNoise, at * (flat_ ? vec2(0.9) : vec2(1.1, 0.13))).r;
  albedo *= 0.8 + 0.34 * n5; float rust = smoothstep(0.62, 0.72, n4 * 0.62 + n5 * 0.38); albedo = mix(albedo, vec3(0.19, 0.07, 0.028) * (0.6 + n5), rust * 0.75); rough = mix(rough, 0.9, rust); metal *= 1.0 - rust;
  glow = albedo * wash(W, N);`;
const STRIPES = `if (W.y < 10.7 && fract((W.y + P.x + P.z) * 1.1) < 0.5) albedo = vec3(0.02); ${PARTS}`;

/** All that is painted on the outside of the ship. */
export class Paint {
  readonly power = { value: 1 };
  private readonly dressed = new Set<MeshStandardMaterial>();
  readonly hull: MeshStandardMaterial; readonly house: MeshStandardMaterial; readonly deck: MeshStandardMaterial; readonly white: MeshStandardMaterial; readonly steel: MeshStandardMaterial; readonly dark: MeshStandardMaterial; readonly red: MeshStandardMaterial; readonly orange: MeshStandardMaterial; readonly yellow: MeshStandardMaterial; readonly chain: MeshStandardMaterial;
  constructor(private readonly stage: Stage) {
    this.hull = this.make('paint', { size: 3.4, paint: 1, tint: 0xa3402e, relief: 1.2, extra: HULL });
    this.house = this.make('paint', { size: 3, paint: 1, tint: 0xdedbd0, relief: 0.8, snow: 0.9, extra: HOUSE });
    this.deck = this.make('paint', { size: 2.2, paint: 1, tint: 0x3a5a4c, relief: 0.7, extra: DECK });
    this.white = this.part(0xd6d2c5, false, { snow: 0.7 });
    this.steel = this.part(0x848c90);
    this.dark = this.part(0x202427);
    this.red = this.part(0x9c2a1c);
    this.orange = this.part(0xd2520f, false, { round: true });
    this.yellow = this.make('paint', { size: 1.7, paint: 1, tint: 0xd09a1e, extra: STRIPES });
    this.chain = this.make('rust', { size: 0.8, tint: 0xa8a0a0, extra: PARTS });
  }
  private make(name: Photo, look: Look): MeshStandardMaterial {
    const m = this.stage.photo(name, look); if (this.dressed.has(m)) return m;
    this.dressed.add(m); m.userData.uniforms.uPow = this.power; const compile = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (s, r) => { compile(s, r); s.fragmentShader = HELP + s.fragmentShader;
      // Materials that move with their thing need this matrix for their relief; three.js gives it to the other shader only.
      if (look.own && !s.fragmentShader.includes('uniform mat3 normalMatrix')) s.fragmentShader = `uniform mat3 normalMatrix;\n${s.fragmentShader}`; };
    return m;
  }
  part(tint: number, own = false, look: Look = {}) { return this.make('paint', { size: 1.7, paint: 1, tint, own, extra: PARTS, ...look }); }
  /** Rooms behind glass, eight pictures in one. */
  readonly glass = rooms();
  readonly warn = new MeshStandardMaterial({ color: 0x331400, emissive: 0xff8a1c, emissiveIntensity: 3 });
  readonly redLight = new MeshStandardMaterial({ color: 0x300400, emissive: 0xff2a14, emissiveIntensity: 4 });
  /** `k`: 1 with power, 0 without. */
  light(k: number, time: number) {
    this.power.value = k; this.glass.emissiveIntensity = k * 0.95;
    this.warn.emissiveIntensity = k * (time % 1.3 < 0.35 ? 6 : 0.4); this.redLight.emissiveIntensity = k * 4;
  }
}

function rooms(): MeshStandardMaterial {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d')!; let seed = 5; const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 8; n++) {
    const X = (n % 4) * 256, Y = n > 3 ? 256 : 0; x.save(); x.beginPath(); x.rect(X, Y, 256, 256); x.clip(); x.translate(X, Y);
    if (n === 7) { x.fillStyle = '#05080b'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#0c1318'; x.fillRect(0, 0, 90, 256); x.restore(); continue; }
    const bridge = n > 4, wall = x.createLinearGradient(0, 0, 0, 256); wall.addColorStop(0, bridge ? '#1d211d' : '#c99c5c'); wall.addColorStop(0.5, bridge ? '#141816' : '#8d6636'); wall.addColorStop(1, bridge ? '#0b0e0e' : '#3f2c18'); x.fillStyle = wall; x.fillRect(0, 0, 256, 256);
    const lamp = x.createRadialGradient(128, 14, 4, 128, 14, 150); lamp.addColorStop(0, bridge ? 'rgba(130,150,130,.16)' : 'rgba(255,236,196,.95)'); lamp.addColorStop(1, 'rgba(255,220,160,0)'); x.fillStyle = lamp; x.fillRect(0, 0, 256, 256);
    if (bridge) for (let k = 0; k < 7; k++) { x.fillStyle = ['rgba(60,150,120,.55)', 'rgba(170,110,50,.5)', 'rgba(70,130,160,.5)'][k % 3]!; x.fillRect(16 + k * 33 + luck() * 8, 206 + (k % 2) * 14, 16, 6); }
    else {
      // A shelf, a bunk or a table, all dim against the lamp.
      x.fillStyle = 'rgba(52,32,18,.55)'; x.fillRect(150 + luck() * 30, 70, 90, 186); x.fillStyle = 'rgba(40,24,14,.6)'; x.fillRect(0, 196 + luck() * 20, 256, 60); x.fillStyle = 'rgba(255,230,180,.25)'; x.fillRect(60, 60 + luck() * 30, 46, 34);
      // Curtains.
      const open = 30 + luck() * 60; for (const side of [0, 1]) for (let k = 0; k < open; k += 9) { x.fillStyle = k % 18 ? 'rgba(120,74,44,.95)' : 'rgba(84,48,30,.95)'; x.fillRect(side ? 256 - k - 9 : k, 0, 9, n === 2 ? 256 : 200); }
    }
    x.restore();
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return new MeshStandardMaterial({ color: 0x05090c, roughness: 0.07, metalness: 0, emissive: 0xffffff, emissiveMap: t });
}

/** Points a flat shape's coordinates at one of the eight rooms. */
export function room(g: BufferGeometry, n: number): BufferGeometry { const uv = g.attributes.uv!; for (let k = 0; k < uv.count; k++) uv.setXY(k, ((n % 4) + 0.03 + uv.getX(k) * 0.94) / 4, ((n > 3 ? 0 : 1) + 0.03 + uv.getY(k) * 0.94) / 2); return g; }

/** Lettering and marks, painted on one sheet and stuck on the steel. */
export class Signs {
  private readonly canvas = document.createElement('canvas');
  private readonly x: CanvasRenderingContext2D;
  private left = 0; private top = 0; private high = 0;
  private readonly map: CanvasTexture;
  readonly material: MeshStandardMaterial;
  constructor(paint: Paint) {
    this.canvas.width = 2048; this.canvas.height = 1024; this.x = this.canvas.getContext('2d')!;
    this.map = new CanvasTexture(this.canvas); this.map.colorSpace = SRGBColorSpace; this.map.anisotropy = 4;
    // Cut out instead of blended: no sorting, and the picture's own smoothing keeps the edges soft.
    this.material = new MeshStandardMaterial({ map: this.map, roughness: 0.65, metalness: 0, alphaTest: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // The lamps that are painted into the steel light the letters on it too.
    this.material.onBeforeCompile = (s) => {
      s.uniforms.uPow = paint.power; s.vertexShader = `varying vec3 sW, sN;\n${s.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\n sW = (modelMatrix * vec4(transformed, 1.0)).xyz; sN = normalize(mat3(modelMatrix) * objectNormal);');
      s.fragmentShader = `varying vec3 sW, sN;${HELP}${s.fragmentShader}`.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (wash(sW, sN) + cones(sW));');
    };
  }
  private readonly made = new Map<string, BufferGeometry>();
  once(key: string, make: () => BufferGeometry) { let g = this.made.get(key); if (!g) this.made.set(key, g = make()); return g; }
  /** A flat sign of the given size in metres, `res` points to the metre. */
  sheet(wide: number, high: number, res: number, draw: (x: CanvasRenderingContext2D, w: number, h: number) => void): BufferGeometry {
    const w = Math.ceil(wide * res), h = Math.ceil(high * res); if (this.left + w > 2048) { this.left = 0; this.top += this.high + 4; this.high = 0; }
    const [X, Y] = [this.left, this.top]; this.left += w + 4; this.high = Math.max(this.high, h);
    if (Y + h > 1024) console.warn('ship signs: sheet is full');
    this.x.save(); this.x.translate(X, Y); this.x.beginPath(); this.x.rect(0, 0, w, h); this.x.clip(); draw(this.x, w, h); this.x.restore();
    const g = new PlaneGeometry(wide, high), uv = g.attributes.uv!; for (let n = 0; n < uv.count; n++) uv.setXY(n, (X + uv.getX(n) * w) / 2048, 1 - (Y + (1 - uv.getY(n)) * h) / 1024);
    return g;
  }
  /** Words that are asked for again come from the same place on the sheet. */
  words(text: string, high: number, wide: number, color = '#dcd8cc', res = 90, back?: string): BufferGeometry {
    return this.once(text + high, () => this.sheet(wide, high, res, (x, w, h) => { if (back) { x.fillStyle = back; x.fillRect(0, 0, w, h); } x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${h * (back ? 0.7 : 1.05)}px "Big Shoulders Display", "Arial Narrow", sans-serif`; x.fillText(text, w / 2, h * 0.54, w * 0.96); }));
  }
  /** Weather: paint flakes off the letters. Call it when all signs are made. */
  wear() {
    const { x } = this; let seed = 9; const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.globalCompositeOperation = 'destination-out'; for (let n = 0; n < 2600; n++) { x.globalAlpha = 0.5 + luck() * 0.5; x.beginPath(); x.ellipse(luck() * 2048, luck() * 1024, 0.5 + luck() * luck() * 5, 0.5 + luck() * luck() * 9, 0, 0, 7); x.fill(); }
    x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.2; x.fillStyle = new Color(0x6a3a20).getStyle(); for (let n = 0; n < 500; n++) x.fillRect(luck() * 2048, luck() * 1024, 2 + luck() * 4, 10 + luck() * 50);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; this.map.needsUpdate = true;
  }
}
