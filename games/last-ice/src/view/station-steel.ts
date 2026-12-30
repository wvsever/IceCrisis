import { BufferAttribute, CanvasTexture, Group, Material, Matrix4, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type BufferGeometry, type Texture } from 'three';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { photo, type Look, type Photo } from './photos';
import type { Stage } from './stage';

/** What the open air does to a part: nothing, snow on top, snow and frost on the windward side, or it is a small light with its own glow. */
export type Cover = 0 | 1 | 2 | 3;
/** A paint or metal. All tones share one photographed material, so hundreds of parts in many colours cost one call. */
export class Tone extends Material {
  constructor(readonly paint: number, readonly rough: number, readonly metal: number, readonly wear: number, readonly cover: Cover = 0) { super(); }
  /** The same paint under other weather. */
  under(cover: Cover): Tone { return new Tone(this.paint, this.rough, this.metal, this.wear, cover); }
}

type Shared = { value: number };
const HEAD = 'varying vec3 vTone; varying vec4 vFeel;';
/** Colour, roughness, metal, wear and cover travel in the texture coordinates, which the photographs do not need. */
const UNPACK = `{ float a = floor(uv.x + .5), b = floor(uv.y + .5); vTone = pow(vec3(floor(a / 65536.), mod(floor(a / 256.), 256.), mod(a, 256.)) / 255., vec3(2.2)); vFeel = vec4(mod(b, 32.), mod(floor(b / 32.), 32.), mod(floor(b / 1024.), 32.), floor(b / 32768.)) / vec4(31., 31., 31., 1.); }`;
const STEEL = `
  { float lum = clamp(dot(albedo, vec3(.3333)) * pMul.z, .25, 2.4); vec2 q2 = aN.y > .6 ? P.xz : aN.x > aN.z ? P.zy : P.xy;
    float n1 = texture2D(pNoise, q2 * .37).r, n2 = texture2D(pNoise, vec2(q2.x * 1.9, q2.y * .13) + .37).r, n3 = texture2D(pNoise, q2 * 2.3).r;
    float n4 = texture2D(pNoise, q2 * 7.1 + .2).r, eaten = vFeel.z * .52 + (n1 - .5) * .5 + (n2 - .5) * .3 + (n3 - .5) * .45 + (n4 - .5) * .45 + (1. - min(lum, 1.)) * .22, rusty = smoothstep(.35, .5, eaten) * step(.02, vFeel.z);
    albedo = vTone * mix(1., lum, .75); albedo *= 1. - vFeel.z * .55 * smoothstep(.45, .75, n2);
    rough = clamp(vFeel.x + (arm.g - .5) * .35 + (n1 - .5) * .15, .12, 1.); metal = vFeel.y; shade = mix(1., arm.r, .5);
    vec3 rustColor = mix(vec3(.05, .021, .012), vec3(.19, .075, .028), n3) * (.55 + lum * .45);
    albedo = mix(albedo, albedo * .62 + rustColor * .3, smoothstep(.2, .36, eaten) * step(.02, vFeel.z)); albedo = mix(albedo, rustColor, rusty); rough = mix(rough, .93, rusty); metal *= 1. - rusty;
    if (vFeel.w > 2.5) { glow = vTone * 5. * uPower; albedo *= .3; }
    else if (vFeel.w > .5) {
      vec3 up = normalize(vN1); float lies = smoothstep(.55, .85, up.y) * smoothstep(.34, .5, grain * .6 + texture2D(pNoise, W.xz * .31).r * .35 + n3 * .12);
      if (vFeel.w > 1.5) lies = max(lies, .62 * smoothstep(.1, .95, dot(up, vec3(-.72, .2, -.66))) * smoothstep(.3, .85, n1 * .35 + n3 * .5 + min(W.y, 26.) * .012));
      albedo = mix(albedo, vec3(.72, .78, .85), lies); rough = mix(rough, .95, lies); metal *= 1. - lies; pLean *= 1. - lies * .7; shade = mix(shade, 1., lies); }
  }`;
/** Stains on the snow, flat. The whole part of u is the kind, the rest is the place in the patch: 0 meltwater, 1 oil and dirt, 2 tracks (v in metres), 3 rust water. */
const STAIN = `
  { float kind = floor(vUv0.x), u = fract(vUv0.x), v = vUv0.y; float n1 = texture2D(pNoise, W.xz * .11).r, n2 = texture2D(pNoise, W.xz * .47 + .3).r; float a;
    if (kind > 1.5 && kind < 2.5) { float side = abs(u - .5) * 2., belt = smoothstep(.36, .42, side) * smoothstep(1., .93, side), bar = smoothstep(.25, .4, abs(fract(v * 4.2) - .5) * 2.);
      a = belt * (.22 + .4 * bar * smoothstep(.3, .6, n2)) * smoothstep(.34, .58, n1 * .5 + n2 * .5); albedo = mix(vec3(.42, .5, .58), vec3(.2, .22, .24), smoothstep(.45, .75, n2) * .7); rough = .8; }
    else { float r = length(vec2(u, v) * 2. - 1.), body = 1. - r + (n1 - .5) * .9 + (n2 - .5) * .55; a = smoothstep(.02, kind < .5 ? .5 : .3, body) * smoothstep(1., .8, r);
      if (kind < .5) { albedo = mix(vec3(.36, .45, .52), vec3(.11, .15, .18), smoothstep(.15, .7, body)); rough = mix(.7, .3, smoothstep(.2, .55, body)); a *= .85; pLean *= .3; }
      else if (kind < 2.) { albedo = vec3(.075, .068, .062) * (.7 + n2); rough = mix(.9, .3, smoothstep(.4, .7, body)); a *= .3 + .55 * n2; }
      else { albedo = vec3(.32, .17, .08); rough = .9; a *= .5; } }
    metal = 0.; diffuseColor.a *= a; }`;

/** A photographed material whose shader also reads the texture coordinates. */
function mixed(stage: Stage, name: Photo, look: Look, power: Shared, unpack: boolean): MeshStandardMaterial {
  const m = photo(stage.models.photos[name], stage.noise, look), before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `station ${unpack} ${key}`;
  m.onBeforeCompile = (s, r) => {
    before(s, r); s.uniforms.uPower = power;
    const vary = `${unpack ? HEAD : 'varying vec2 vUv0;'} varying vec3 vN1; `;
    s.vertexShader = s.vertexShader.replace('varying vec3 vP,', `${vary}varying vec3 vP,`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vN1 = mat3(modelMatrix) * objectNormal; ${unpack ? UNPACK : 'vUv0 = uv;'}`);
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vP,', `${vary}uniform float uPower; ${look.own && !s.fragmentShader.includes('uniform mat3 normalMatrix') ? 'uniform mat3 normalMatrix; ' : ''}varying vec3 vP,`);
  };
  return m;
}

/** Collects parts. Tones become the shared steel; other materials pass as they are. `frame` moves everything that is added while it is set. */
export class Parts extends Batch {
  readonly frame = new Matrix4();
  constructor(private readonly steel: Material, chunk = 30) { super(chunk); }
  override put(material: Material, geometry: BufferGeometry, matrix?: Matrix4): this {
    const m = matrix ? matrix.clone().premultiply(this.frame) : this.frame;
    if (!(material instanceof Tone)) return super.put(material, geometry, m);
    const count = geometry.attributes.position!.count, uv = new Float32Array(count * 2), worn = geometry.attributes.wear, five = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 31);
    for (let n = 0; n < count; n++) { uv[n * 2] = material.paint; uv[n * 2 + 1] = five(material.rough) + 32 * five(material.metal) + 1024 * five(material.wear + (worn ? worn.getX(n) : 0)) + 32768 * material.cover; }
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    return super.put(this.steel, geometry, m);
  }
  /** Sets the frame for what follows. */
  at(x = 0, y = 0, z = 0, turn = 0): this { this.frame.makeRotationY(turn).setPosition(x, y, z); return this; }
}

/** The materials and collections that station and machines share. */
export class Kit {
  readonly power: Shared = { value: 1 };
  /** Steel fixed to the world, and steel that moves with its part. */
  readonly steel: MeshStandardMaterial; readonly moving: MeshStandardMaterial;
  readonly signs: MeshStandardMaterial;
  readonly stain: MeshStandardMaterial;
  readonly snow: MeshStandardMaterial;
  readonly heat = new MeshStandardMaterial({ color: 0x140805, emissive: 0xff5a1c, emissiveMap: embers(), emissiveIntensity: 0.5, roughness: 0.9 });
  /** Everything that stands still: `solid` casts shadows, `fine` is too small for that, `flat` lies on other things. */
  readonly solid: Parts; readonly fine: Parts; readonly flat: Parts;
  /** Photographed props: every kind has its own picture, so they are not split by place. */
  readonly props: Parts;
  constructor(readonly stage: Stage) {
    const look: Look = { size: 1.7, relief: 0.6, extra: STEEL };
    this.steel = mixed(stage, 'paint', look, this.power, true); this.moving = mixed(stage, 'paint', { ...look, own: true }, this.power, true);
    this.stain = mixed(stage, 'snow-crust', { size: 2.5, extra: STAIN }, this.power, false);
    Object.assign(this.stain, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.signs = new MeshStandardMaterial({ map: atlas(), transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.snow = mixed(stage, 'snow', { size: 1.6, own: true }, this.power, false);
    this.solid = new Parts(this.steel); this.fine = new Parts(this.steel); this.flat = new Parts(this.steel, 60); this.props = new Parts(this.steel, 60);
    stage.each(({ time }) => { const on = stage.hot.emissiveIntensity / 3; this.power.value = on; this.heat.emissiveIntensity = on * (0.75 + Math.sin(time * 2.1) * 0.08 + Math.sin(time * 5.3) * 0.04); });
  }
  /** Draws what stands still. Called once, after every part of the scene has added its own. */
  flush() {
    this.stage.scene.add(this.solid.build());
    for (const p of [this.fine, this.flat, this.props]) { const g = p.build(false); g.traverse((m) => { m.receiveShadow = true; }); this.stage.scene.add(g); }
  }
}
const kits = new WeakMap<Stage, Kit>();
export const kitOf = (stage: Stage): Kit => { let k = kits.get(stage); if (!k) kits.set(stage, k = new Kit(stage)); return k; };

/** A small thing that moves: its own batches in the steel that is fixed to itself. */
export function thing(kit: Kit, make: (p: Parts) => void, shadows = true): Group { const p = new Parts(kit.moving, 1000); make(p); return p.build(shadows); }

// ---- Paints -------------------------------------------------------------------------------------------------------
export const PAINT = {
  steel: new Tone(0x59636a, 0.52, 0.55, 0.34), dark: new Tone(0x2b3034, 0.6, 0.35, 0.3), black: new Tone(0x15181a, 0.75, 0.1, 0.05), zinc: new Tone(0x9aa3a8, 0.45, 0.75, 0.22), jacket: new Tone(0xb4bbbe, 0.34, 0.85, 0.12),
  yellow: new Tone(0xb98620, 0.55, 0.1, 0.42), orange: new Tone(0xa8481c, 0.55, 0.1, 0.4), red: new Tone(0x8e2a1a, 0.52, 0.1, 0.38), white: new Tone(0xb4babb, 0.55, 0.1, 0.3), blue: new Tone(0x2b4c63, 0.55, 0.1, 0.4), green: new Tone(0x4b5d4e, 0.6, 0.1, 0.4),
  rubber: new Tone(0x1a1c1e, 0.88, 0, 0), wood: new Tone(0x7b6549, 0.9, 0, 0.05), canvas: new Tone(0x47584f, 0.92, 0, 0.02), brass: new Tone(0x8a6a2c, 0.4, 0.8, 0.1), rust: new Tone(0x5a3626, 0.85, 0.2, 0.9), glass: new Tone(0x0e1a20, 0.12, 0.4, 0),
};

// ---- Signs --------------------------------------------------------------------------------------------------------
/** Where each sign is on the shared picture: x, y, width, height of 1024 by 1280. */
const SIGNS = {
  station: [0, 0, 640, 128], drilling: [0, 128, 640, 60], irontide: [0, 190, 640, 150], hazard: [0, 344, 640, 56], code: [648, 0, 370, 74], data: [648, 78, 180, 220], mark: [836, 78, 184, 220],
  hot: [0, 408, 200, 252], volts: [208, 408, 200, 252], keepout: [416, 408, 260, 252], gauge: [684, 408, 160, 160], stripe: [684, 574, 160, 86], nine: [852, 304, 170, 200], arrow: [852, 510, 170, 80], louvre: [852, 596, 170, 170],
  west: [0, 668, 270, 90], gantry: [278, 668, 270, 90], north: [556, 668, 270, 90], screen: [0, 766, 150, 100], water: [160, 766, 340, 100], fuel: [508, 766, 340, 100], heart: [0, 874, 340, 100], unit: [348, 874, 340, 100], cabinet: [696, 874, 320, 100],
  // The same words in dark paint, for pale boxes.
  station2: [0, 980, 640, 128], drilling2: [0, 1110, 640, 60], code2: [648, 980, 370, 74], data2: [648, 1060, 180, 216], cargo: [836, 1060, 184, 184],
} as const;
export type Sign = keyof typeof SIGNS;
/** Puts a sign on a face. `out` is the way it looks; `size` the width in metres. */
export function sign(kit: Kit, parts: Parts, name: Sign, at: V3, out: V3, width: number, height?: number, lean = 0): Parts {
  const [, , w, h] = SIGNS[name], g = new PlaneGeometry(width, height ?? (width * h) / w); place(g, name);
  const f = new Vector3(...out).normalize(), m = Math.abs(f.y) > 0.9 ? new Matrix4().makeRotationX(-Math.PI / 2 * Math.sign(f.y)).premultiply(new Matrix4().makeRotationY(lean)) : new Matrix4().lookAt(f, new Vector3(), new Vector3(0, 1, 0));
  return parts.put(kit.signs, g, m.setPosition(...at));
}
/** Moves a geometry's 0 to 1 coordinates onto one sign. */
export function place(g: BufferGeometry, name: Sign) {
  const [x, y, w, h] = SIGNS[name], uv = g.attributes.uv!;
  for (let n = 0; n < uv.count; n++) uv.setXY(n, (x + 2 + uv.getX(n) * (w - 4)) / 1024, 1 - (y + 2 + (1 - uv.getY(n)) * (h - 4)) / 1280);
}

/** Heat seen through a grating: dull, with a few hotter places. */
function embers(): Texture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d')!; x.fillStyle = '#160a06'; x.fillRect(0, 0, 256, 32); x.globalCompositeOperation = 'lighter';
  for (let n = 0; n < 26; n++) { const a = (n * 97.3) % 256, b = 16 + Math.sin(n * 3.7) * 9, r = 9 + (n % 5) * 6, g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(190,120,80,${0.2 + (n % 4) * 0.12})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 32); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

let picture: Texture | undefined;
function atlas(): Texture {
  if (picture) return picture;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1280; const x = c.getContext('2d')!;
  const cell = (name: Sign, draw: (w: number, h: number) => void) => { const [l, t, w, h] = SIGNS[name]; x.save(); x.beginPath(); x.rect(l, t, w, h); x.clip(); x.translate(l, t); draw(w, h); x.restore(); };
  const words = (s: string, at: number, base: number, px: number, color: string, weight = 700, space = 0, align: CanvasTextAlign = 'left', room = 9999) => { x.font = `${weight} ${px}px "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif`; x.letterSpacing = `${space}px`; x.textAlign = align; x.fillStyle = color; x.fillText(s, at, base, room); };
  const pale = 'rgba(226,228,222,.94)', ink = '#15181a';
  for (const [name, ink] of [['station', pale], ['station2', '#1f3a4c']] as const) cell(name, () => words('STATION 9', 6, 108, 122, ink, 800, 6, 'left', 624));
  for (const [name, ink] of [['drilling', pale], ['drilling2', '#1f3a4c']] as const) cell(name, () => words('HOT WATER DRILLING', 8, 46, 48, ink, 600, 4, 'left', 620));
  cell('irontide', () => { x.fillStyle = pale; x.beginPath(); x.arc(74, 76, 62, 0, 7); x.fill(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = 13; for (const k of [0, 1, 2]) { x.beginPath(); for (let n = 0; n <= 24; n++) x.lineTo(6 + n * 6, 62 + k * 26 + Math.sin(n * 0.52 + k) * 9); x.stroke(); } x.fillRect(66, 18, 16, 36); x.globalCompositeOperation = 'source-over'; words('IRON TIDE', 158, 92, 96, pale, 800, 4, 'left', 474); words('ARCTIC SHIPPING LINES', 162, 130, 32, pale, 600, 5, 'left', 470); });
  cell('hazard', (w, h) => { x.fillStyle = '#b98f2b'; x.fillRect(0, 0, w, h); x.fillStyle = '#1b1c1c'; for (let n = -1; n < 12; n++) { x.beginPath(); x.moveTo(n * 64, h); x.lineTo(n * 64 + 32, h); x.lineTo(n * 64 + 32 + h, 0); x.lineTo(n * 64 + h, 0); x.fill(); } });
  for (const [name, pale] of [['code', 'rgba(226,228,222,.94)'], ['code2', '#24292c']] as const) cell(name, () => { words('ITDU 904 221', 4, 48, 48, pale, 700, 2, 'left', 300); x.strokeStyle = pale; x.lineWidth = 3; x.strokeRect(316, 12, 38, 42); words('7', 323, 48, 44, pale); words('22G1', 6, 72, 20, pale, 600, 2); });
  for (const [name, pale] of [['data', 'rgba(226,228,222,.94)'], ['data2', '#24292c']] as const) cell(name, () => { for (const [n, s] of ['MAX GROSS', '30 480 KG', '67 200 LB', 'TARE', '2 230 KG', '4 920 LB', 'CU CAP', '33.2 CU M'].entries()) words(s, 4, 26 + n * 26, n % 3 ? 19 : 22, pale, 600, 1); });
  cell('mark', (w) => { x.fillStyle = '#d6d2c6'; x.fillRect(6, 6, w - 12, 100); words('APPROVED FOR', 16, 34, 17, ink, 700, 0, 'left', 152); words('TRANSPORT UNDER', 16, 56, 17, ink, 700, 0, 'left', 152); words('CUSTOMS SEAL', 16, 78, 17, ink, 700, 0, 'left', 152); x.fillStyle = '#b0862a'; x.beginPath(); x.moveTo(w / 2, 116); x.lineTo(w - 20, 212); x.lineTo(20, 212); x.fill(); words('!', w / 2, 204, 76, ink, 800, 0, 'center'); });
  const warn = (name: Sign, mark: () => void, a: string, b: string) => cell(name, (w, h) => { x.fillStyle = '#c4c3ba'; x.fillRect(0, 0, w, h); x.fillStyle = ink; x.fillRect(6, 6, w - 12, h - 12); x.fillStyle = '#c4c3ba'; x.fillRect(10, 160, w - 20, h - 170); x.fillStyle = '#c0962c'; x.beginPath(); x.moveTo(w / 2, 14); x.lineTo(w - 24, 152); x.lineTo(24, 152); x.fill(); mark(); words(a, w / 2, 196, 28, ink, 800, 0, 'center', w - 24); words(b, w / 2, 228, 22, ink, 700, 0, 'center', w - 24); });
  warn('hot', () => { x.strokeStyle = ink; x.lineWidth = 8; for (const k of [-24, 0, 24]) { x.beginPath(); x.moveTo(100 + k, 138); x.bezierCurveTo(86 + k, 118, 114 + k, 104, 100 + k, 82); x.stroke(); } }, 'HOT WATER', '92 °C  120 BAR');
  warn('volts', () => { x.fillStyle = ink; x.beginPath(); for (const [a, b] of [[108, 54], [80, 104], [98, 104], [88, 142], [122, 90], [104, 90], [116, 54]] as const) x.lineTo(a, b); x.fill(); }, 'DANGER', '690 VOLTS');
  cell('keepout', (w, h) => { x.fillStyle = '#b9b9b1'; x.fillRect(0, 0, w, h); x.fillStyle = '#8c2417'; x.fillRect(8, 8, w - 16, 84); words('DANGER', w / 2, 72, 62, '#d9d7cd', 800, 2, 'center'); for (const [n, s] of ['DRILL FLOOR', 'ROTATING PARTS', 'KEEP CLEAR'].entries()) words(s, w / 2, 134 + n * 42, 32, ink, 700, 0, 'center', w - 20); });
  cell('gauge', (w) => { const r = w / 2; x.fillStyle = '#25292b'; x.beginPath(); x.arc(r, r, r - 2, 0, 7); x.fill(); x.fillStyle = '#d2d1c5'; x.beginPath(); x.arc(r, r, r - 12, 0, 7); x.fill(); x.lineWidth = 5; for (let n = 0; n <= 10; n++) { const a = 2.36 + n * 0.471; x.strokeStyle = n > 7 ? '#a02a18' : ink; x.beginPath(); x.moveTo(r + Math.cos(a) * 60, r + Math.sin(a) * 60); x.lineTo(r + Math.cos(a) * 46, r + Math.sin(a) * 46); x.stroke(); } x.strokeStyle = '#a02a18'; x.lineWidth = 6; x.beginPath(); x.moveTo(r - 12, r + 10); x.lineTo(r + 42, r - 34); x.stroke(); words('BAR', r, r + 42, 20, ink, 700, 0, 'center'); });
  cell('stripe', (w, h) => { x.fillStyle = '#a34719'; x.fillRect(0, 0, w, h); });
  cell('nine', (w) => words('9', w / 2, 186, 230, pale, 800, 0, 'center'));
  cell('arrow', (w, h) => { x.fillStyle = '#a34719'; x.beginPath(); for (const [a, b] of [[6, 26], [104, 26], [104, 6], [w - 6, h / 2], [104, h - 6], [104, h - 26], [6, h - 26]] as const) x.lineTo(a, b); x.fill(); });
  cell('louvre', (w, h) => { x.fillStyle = '#101314'; x.fillRect(0, 0, w, h); for (let y = 4; y < h; y += 17) { const g = x.createLinearGradient(0, y, 0, y + 13); g.addColorStop(0, '#70787b'); g.addColorStop(1, '#23282a'); x.fillStyle = g; x.fillRect(5, y, w - 10, 11); } });
  const tag = (name: Sign, a: string, b: string, back = '#a34719', fore = '#e0ddd2') => cell(name, (w, h) => { x.fillStyle = back; x.fillRect(0, 0, w, h); x.strokeStyle = fore; x.lineWidth = 3; x.strokeRect(7, 7, w - 14, h - 14); words(a, w / 2, h * 0.53, h * 0.42, fore, 800, 1, 'center', w - 30); words(b, w / 2, h * 0.83, h * 0.23, fore, 600, 2, 'center', w - 30); });
  tag('west', 'VALVE 1', 'WEST MAIN'); tag('gantry', 'VALVE 2', 'GANTRY MAIN'); tag('north', 'VALVE 3', 'NORTH MAIN');
  tag('water', 'HOT WATER', '92 °C  TO DRILL'); tag('fuel', 'DIESEL', 'ARCTIC GRADE  NO SMOKING', '#23292c'); tag('heart', 'PUMP STATION NINE', 'HOT WATER DRILLING', '#22394a'); tag('unit', 'BOILER UNIT 2', '1.6 MW  STATION 9', '#23292c'); tag('cabinet', 'MAIN BREAKER', 'IRON TIDE', '#23292c');
  cell('screen', (w, h) => { x.fillStyle = '#04100d'; x.fillRect(0, 0, w, h); x.strokeStyle = '#4fae92'; x.lineWidth = 3; x.beginPath(); for (let n = 0; n < 16; n++) x.lineTo(8 + n * 9, 60 + Math.sin(n * 1.7) * 18); x.stroke(); words('1180 m', 10, 26, 20, '#7fcdb4'); });
  cell('cargo', (w, h) => { x.fillStyle = '#b9b9b1'; x.fillRect(0, 0, w, h); x.fillStyle = '#8c2417'; x.fillRect(6, 6, w - 12, 62); words('LIVE CARGO', w / 2, 49, 34, '#d9d7cd', 800, 0, 'center', w - 24); for (const [n, s] of ['DO NOT FEED', 'KEEP LOCKED', 'IRON TIDE'].entries()) words(s, w / 2, 100 + n * 33, 24, ink, 700, 0, 'center', w - 24); });
  // Weather takes small bits out of all paint.
  let seed = 5; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.globalCompositeOperation = 'destination-out';
  for (let n = 0; n < 5200; n++) { x.fillStyle = `rgba(0,0,0,${0.15 + random() * 0.6})`; const s = 0.6 + random() * random() * 5; x.fillRect(random() * 1024, random() * 1280, s, s * (0.5 + random() * 2)); }
  for (let n = 0; n < 130; n++) { x.strokeStyle = `rgba(0,0,0,${0.2 + random() * 0.4})`; x.lineWidth = 0.6 + random() * 1.4; const a = random() * 1024, b = random() * 1280; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (random() - 0.5) * 90, b + (random() - 0.5) * 60); x.stroke(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return (picture = t);
}
