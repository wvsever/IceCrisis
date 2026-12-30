import { BufferAttribute, CanvasTexture, Color, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Vector2, type BufferGeometry, type WebGLProgramParametersWithUniforms } from 'three';
import type { V3 } from '../sim/solid';
import { iceMaterial, type IceLook } from './materials';
import type { Look, Photo } from './photos';
import type { Icicles } from './ship-outside-ice';
import { DECK, HELP, HOUSE, HULL, PARTS, STRIPES, WASH } from './ship-outside-shaders';
import type { Stage } from './stage';

/** All that is painted on the outside of the ship. */
export class Paint {
  readonly power = { value: 1 };
  readonly time = { value: 0 };
  readonly grime = new Grime();
  /** Icicles of the whole ship. */
  drops?: Icicles;
  private readonly dressed = new Set<MeshStandardMaterial>();
  readonly hull: MeshStandardMaterial; readonly house: MeshStandardMaterial; readonly deck: MeshStandardMaterial; readonly white: MeshStandardMaterial; readonly steel: MeshStandardMaterial; readonly dark: MeshStandardMaterial; readonly red: MeshStandardMaterial; readonly orange: MeshStandardMaterial; readonly yellow: MeshStandardMaterial; readonly chain: MeshStandardMaterial; readonly grate: MeshStandardMaterial; readonly rubber: MeshStandardMaterial; readonly canvas: MeshStandardMaterial;
  /** Snow that lies or has been pressed on, clear hanging ice, and the pale ice that has frozen on her. */
  readonly snow: MeshStandardMaterial; readonly clear: MeshStandardMaterial; readonly crust: MeshStandardMaterial; readonly slab: MeshStandardMaterial;
  readonly wire: MeshStandardMaterial; readonly hemp: MeshStandardMaterial;
  constructor(private readonly stage: Stage) {
    this.hull = this.make('paint', { size: 3.4, paint: 1, tint: 0x9a3626, relief: 1.1, extra: HULL });
    // The plates of the hull are read along her skin, so nothing breaks where she turns.
    const compile = this.hull.onBeforeCompile.bind(this.hull);
    this.hull.onBeforeCompile = (s, r) => { compile(s, r); s.vertexShader = `attribute vec4 skin; varying vec3 vT, vO;\n${s.vertexShader.replace('vP = vW; vN0 = mat3(modelMatrix) * nn;', 'vP = vec3(9.0, position.y, skin.w); vN0 = vec3(1.0, 0.0, 0.0); vT = skin.xyz; vO = normal;')}`; s.fragmentShader = `varying vec3 vT, vO;\n${s.fragmentShader}`; };
    this.house = this.make('paint', { size: 3, paint: 1, tint: 0xd8d5ca, relief: 0.9, extra: HOUSE });
    this.deck = this.make('paint', { size: 2.2, paint: 1, tint: 0x4a6258, relief: 1, extra: DECK });
    this.white = this.part(0xd0ccc0, false, { snow: 0.7 });
    this.steel = this.part(0x7c8488);
    this.dark = this.part(0x202427);
    this.red = this.part(0x93281b);
    this.orange = this.part(0xc64d10, false, { round: true, snow: 0.8 });
    this.yellow = this.make('paint', { size: 1.7, paint: 1, tint: 0xc08c1c, extra: STRIPES });
    this.chain = this.make('rust', { size: 0.8, tint: 0xa8a0a0, extra: PARTS });
    this.grate = this.make('grate', { size: 0.9, paint: 0.9, tint: 0x5a6266, snow: 0.35, extra: PARTS });
    this.rubber = this.part(0x101213, false, { rough: 1.1, metal: 0 });
    this.canvas = this.part(0x3c5a4a, false, { metal: 0 });
    this.snow = this.ice({ snow: 1.5, deep: 0x9fb8c6, light: 0xdfe8ec, glow: 0.01, size: 0.5, dust: 0 });
    this.clear = this.ice({ snow: 0, deep: 0x8fb4c4, light: 0xdde9ee, glow: 0.05, wet: 1, own: true, size: 0.3, dust: 0 });
    this.crust = this.ice({ snow: 0.75, deep: 0x7fa0b0, light: 0xd2dde2, glow: 0.02, wet: 0.45, size: 0.45, dust: 0.05 });
    this.slab = this.ice({ snow: 1, deep: 0x5b8ba2, light: 0xc6d6dc, glow: 0.02, wet: 0.15, size: 0.8, dust: 0.2 });
    this.wire = strands(0x5a5f62, 0.6, 0.5); this.hemp = strands(0xb9ae94, 0, 0.95);
  }
  private make(name: Photo, look: Look): MeshStandardMaterial {
    const m = this.stage.photo(name, look); if (this.dressed.has(m)) return m;
    const { photos } = this.stage.models; Object.assign(m.userData.uniforms, { uPow: this.power, pPeel: { value: photos.peeling.color }, pPeelN: { value: photos.peeling.normal }, pRustC: { value: photos.rust.color }, uGrime: { value: this.grime.map } });
    this.dressed.add(m); const compile = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (s, r) => { compile(s, r); s.fragmentShader = s.fragmentShader.replace('void main() {', `${HELP}\nvoid main() {`);
      // Materials that move with their thing need this matrix for their relief; three.js gives it to the other shader only.
      if (look.own && !s.fragmentShader.includes('uniform mat3 normalMatrix')) s.fragmentShader = `uniform mat3 normalMatrix;\n${s.fragmentShader}`; };
    return m;
  }
  /** Ice that also gets the light of the painted lamps. */
  private ice(look: IceLook): MeshStandardMaterial {
    const m = iceMaterial(this.stage.noise, look, this.stage.models.photos), compile = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => `${key} ship`;
    m.onBeforeCompile = (s, r) => { compile(s, r); s.uniforms.uPow = this.power; s.vertexShader = `varying vec3 vShip, vShipN;\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 sq = vec4(transformed, 1.0); vec3 sn = objectNormal;
        #ifdef USE_INSTANCING
          sq = instanceMatrix * sq; sn = mat3(instanceMatrix) * sn;
        #endif
        vShip = (modelMatrix * sq).xyz; vShipN = mat3(modelMatrix) * sn; }`);
      s.fragmentShader = `varying vec3 vShip, vShipN;\n${s.fragmentShader}`.replace('void main() {', `${WASH}\nvoid main() {`).replace('totalEmissiveRadiance += (iceTone', 'totalEmissiveRadiance += diffuseColor.rgb * (wash(vShip, normalize(vShipN)) * 0.8 + cones(vShip) * 0.8); totalEmissiveRadiance += (iceTone'); };
    return m;
  }
  part(tint: number, own = false, look: Look = {}) { return this.make('paint', { size: 1.7, paint: 1, tint, own, extra: PARTS, ...look }); }
  /** Rooms behind glass; see `room`. */
  readonly glass = rooms(this.power, this.time, () => this.stage.noise);
  readonly warn = new MeshStandardMaterial({ color: 0x331400, emissive: 0xff8a1c, emissiveIntensity: 3 });
  readonly redLight = new MeshStandardMaterial({ color: 0x300400, emissive: 0xff2a14, emissiveIntensity: 4 });
  /** Small lamps with their own battery, which come on when the power fails. */
  readonly spare = new MeshStandardMaterial({ color: 0x2c1a10, emissive: 0xff7a3a, emissiveIntensity: 0 });
  /** `k`: 1 with power, 0 without. */
  light(k: number, time: number) {
    this.power.value = k; this.time.value = time; this.spare.emissiveIntensity = (1 - k) * 2.6;
    this.warn.emissiveIntensity = k * (time % 1.3 < 0.35 ? 6 : 0.4); this.redLight.emissiveIntensity = k * 4;
  }
}

/** Rope or wire: strands that wind around it. The geometry's coordinates count turns; see `rope`. */
function strands(color: number, metal: number, rough: number): MeshStandardMaterial {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, d = x.createImageData(64, 64);
  for (let n = 0; n < 4096; n++) { const u = (n % 64) / 64, v = Math.floor(n / 64) / 64, t = ((u + v) * 3) % 1, h = Math.sin(t * Math.PI), fine = 0.85 + 0.15 * Math.sin((u * 3 - v) * Math.PI * 2 * 4), g = 255 * Math.min(1, 0.16 + 0.84 * h ** 0.6) * fine; d.data.set([g, g, g, 255], n * 4); }
  x.putImageData(d, 0, 0); const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8;
  return new MeshStandardMaterial({ color, map: t, bumpMap: t, bumpScale: 3, metalness: metal, roughness: rough });
}

/** What has run down the walls of the bridge building, drawn from the things that it starts at. Red: rust. Green: soot and dirt. Blue: water that froze. */
export class Grime {
  private readonly c = document.createElement('canvas');
  private readonly x: CanvasRenderingContext2D;
  readonly map: CanvasTexture;
  private seed = 77;
  constructor() { this.c.width = this.c.height = 2048; this.x = this.c.getContext('2d')!; this.x.fillStyle = '#000'; this.x.fillRect(0, 0, 2048, 2048); this.x.globalCompositeOperation = 'lighter'; this.map = new CanvasTexture(this.c); this.map.anisotropy = 4; }
  private luck() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  /** Where a point of a wall lies on the sheet: see HOUSE. */
  private find([x, y, z]: V3): [number, number] | undefined {
    if (y < 9 || y > 21) return undefined; const v = (y - 9) * 56;
    if (Math.abs(x) > 6.85 && Math.abs(x) < 7.2 && z > 46 && z < 70) return [(z - 46) * 56, 2048 - v - (x < 0 ? 0 : 672)];
    if (Math.abs(x) < 7 && (Math.abs(z - 46) < 0.2 || Math.abs(z - 70) < 0.2)) return [(x + 7) * 56 + (z < 50 ? 0 : 800), 2048 - v - 1344];
    return undefined;
  }
  /** One streak: `wide` and `long` in metres. */
  drip(at: V3, wide: number, long: number, kind: 'rust' | 'dirt' | 'ice', strong = 1) {
    const p = this.find(at); if (!p) return; const { x } = this, w = wide * 56, l = Math.min(long, at[1] - 9.02) * 56; if (l < 2) return;
    const rgb = kind === 'rust' ? '255,0,0' : kind === 'dirt' ? '0,255,0' : '0,0,255', threads = Math.max(1, Math.round(w / 3));
    for (let n = 0; n < threads; n++) {
      const u = p[0] + (this.luck() - 0.5) * w, h = l * (0.35 + 0.65 * this.luck()), q = 1.2 + this.luck() * Math.min(6, w * 0.4), a = strong * (0.25 + 0.5 * this.luck()), g = x.createLinearGradient(0, p[1], 0, p[1] + h);
      g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.3, `rgba(${rgb},${a * 0.6})`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.beginPath(); x.moveTo(u - q * 0.5, p[1]); x.lineTo(u + q * 0.5, p[1]); x.lineTo(u + q * 0.8, p[1] + h); x.lineTo(u - q * 0.8, p[1] + h); x.fill();
    }
  }
  /** A soft spot, for soot around openings. */
  smudge(at: V3, radius: number, kind: 'dirt' | 'ice', strong = 0.5) { const p = this.find(at); if (!p) return; const r = radius * 56, g = this.x.createRadialGradient(p[0], p[1], 0, p[0], p[1], r), rgb = kind === 'dirt' ? '0,255,0' : '0,0,255'; g.addColorStop(0, `rgba(${rgb},${strong})`); g.addColorStop(1, `rgba(${rgb},0)`); this.x.fillStyle = g; this.x.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); }
}

/**
 * Rooms behind glass. Each pane looks into a box: walls, ceiling lamp, furniture, curtains, and now and then somebody who walks by.
 * The whole part of the first coordinate is the kind of room: 0 to 4 cabins, 5 and 6 the bridge, 7 dark.
 */
function rooms(power: { value: number }, time: { value: number }, noise: () => unknown): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0x05080a, roughness: 0.06, metalness: 0, envMapIntensity: 1.4 });
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, { uPow: power, uClock: time, rNoise: { value: noise() } });
    s.vertexShader = `varying vec2 vPane; varying vec3 vAt, vOut;\n${s.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\n vPane = uv; vAt = (modelMatrix * vec4(transformed, 1.0)).xyz; vOut = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = `varying vec2 vPane; varying vec3 vAt, vOut; uniform float uPow, uClock; uniform sampler2D rNoise;
      float rl(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
      float box2(vec2 p, vec2 a, vec2 b) { return step(a.x, p.x) * step(p.x, b.x) * step(a.y, p.y) * step(p.y, b.y); }
      vec3 inside(vec2 uv, float kind, vec3 at, vec3 N, out float frost) {
        frost = 0.0; if (abs(N.y) > 0.7) return vec3(0.0);
        vec3 R = normalize(cross(vec3(0.0, 1.0, 0.0), N)), D = normalize(at - cameraPosition); float a = dot(at, R), w = clamp((abs(dFdx(a)) + abs(dFdy(a))) / (abs(dFdx(uv.x)) + abs(dFdy(uv.x)) + 1e-6), 0.2, 4.0), h = clamp((abs(dFdx(at.y)) + abs(dFdy(at.y))) / (abs(dFdx(uv.y)) + abs(dFdy(uv.y)) + 1e-6), 0.2, 4.0);
        vec2 p = (uv - 0.5) * vec2(w, h), id = floor(vec2(a - p.x, at.y - p.y) * 1.7 + 0.5) + N.xz * 7.0; float r1 = rl(id), r2 = rl(id + 3.0), r3 = rl(id + 11.0);
        vec3 d = vec3(dot(D, R), D.y, max(-dot(D, N), 0.05)); bool bridge = kind > 4.5; float deep = bridge ? 4.5 : 2.3 + r1, wide = max(w * 0.5 + 0.35, bridge ? 2.6 : 1.25), up = bridge ? 1.35 : 1.05, down = bridge ? -1.9 : -1.35, side = (r2 - 0.5) * (wide - w * 0.5);
        vec3 o = vec3(p.x + side, p.y, 0.0), t3 = vec3((d.x > 0.0 ? wide - o.x : -wide - o.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x), (d.y > 0.0 ? up - o.y : down - o.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y), deep / d.z); float t = min(t3.x, min(t3.y, t3.z)); vec3 q = o + d * t;
        vec3 lampAt = vec3((r1 - 0.5) * 0.8, up - 0.1, deep * (0.35 + 0.3 * r2)), l = lampAt - q; float lit = 1.0 / (0.7 + dot(l, l) * 0.95), dimmed = kind == 7.0 ? 0.0 : 1.0;
        vec3 wall = mix(vec3(0.62, 0.46, 0.28), vec3(0.6, 0.55, 0.44), r3), c;
        if (t == t3.y && d.y > 0.0) { c = wall * 0.9; float tube = box2(q.xz - lampAt.xz, vec2(-0.32, -0.07), vec2(0.32, 0.07)); c = mix(c * lit, vec3(4.2, 3.4, 2.3), tube); }
        else if (t == t3.y) c = vec3(0.1, 0.07, 0.05) * lit;
        else if (t == t3.z) { c = wall; vec2 b = q.xy; float x0 = (r1 - 0.5) * 1.1; c *= mix(1.0, 0.2, box2(b, vec2(x0 - 0.38, down), vec2(x0 + 0.38, 0.62))); c *= 0.75 + 0.25 * smoothstep(0.0, 0.03, abs(b.y - 0.72)); c *= mix(1.0, 0.55, step(b.y, -0.4)); c *= mix(1.0, 0.7, step(0.0, sin((b.x - x0) * 30.0)) * box2(b, vec2(x0 - 0.34, down + 0.2), vec2(x0 + 0.34, 0.5))); float x1 = x0 > 0.0 ? x0 - 0.95 : x0 + 0.95; c = mix(c, vec3(0.13, 0.2, 0.24) + 0.25 * texture2D(rNoise, b * 0.7 + r1).r, box2(b, vec2(x1 - 0.25, -0.05), vec2(x1 + 0.25, 0.35))); c = mix(c, vec3(0.32, 0.12, 0.08), box2(b, vec2(-wide, down), vec2(wide, down + 0.55)) * step(0.4, r2)); c *= lit; }
        else { c = wall * 0.8; float z = q.z; c = mix(c, vec3(0.2, 0.11, 0.06), box2(vec2(z, q.y), vec2(0.5, down), vec2(1.7, -0.35)) * step(0.3, r3)); c = mix(c, vec3(0.34, 0.36, 0.38), box2(vec2(z, q.y), vec2(0.5, -0.35), vec2(1.7, -0.2)) * step(0.3, r3)); c = mix(c, vec3(0.16, 0.09, 0.05), box2(vec2(z, q.y), vec2(0.3, 0.42), vec2(1.9, 0.5))); c *= lit; }
        if (bridge) { c = c * vec3(0.05, 0.065, 0.06); vec3 e = o + d * (1.1 / d.z); vec2 g = vec2(e.x + a, e.y); float desk = step(g.y, -0.62); c = mix(c, vec3(0.006, 0.008, 0.008), desk); vec2 k = floor(g * vec2(2.3, 5.0)), f = fract(g * vec2(2.3, 5.0)); float on = rl(k + floor(a / 3.0)), led = box2(f, vec2(0.15, 0.2), vec2(0.8, 0.75)) * step(0.55, on) * step(abs(g.y + 0.5), 0.2); c += led * mix(vec3(0.05, 0.3, 0.2), on > 0.85 ? vec3(0.4, 0.17, 0.03) : vec3(0.05, 0.17, 0.3), step(0.7, on)) * 0.9; }
        // Somebody passes; in most cabins nobody ever does.
        if (r3 > 0.45 || bridge) { float turn = uClock * 0.05 + r1 * 9.0, phase = fract(turn), go = (phase * 7.0 - 0.5) * 2.4 - 1.2, z = bridge ? 1.9 : 0.8; vec3 e = o + d * (z / d.z); if (phase < 0.25 && z / d.z < t) { vec2 b = vec2(e.x - (rl(vec2(floor(turn), r1)) > 0.5 ? go : -go), e.y); float man = max(smoothstep(0.02, -0.02, length((b - vec2(0.0, 0.24)) * vec2(1.15, 0.9)) - 0.115), smoothstep(0.02, -0.02, length(max(abs(b - vec2(0.0, -0.55)) - vec2(0.13, 0.5), 0.0)) - 0.1)); c = mix(c, vec3(0.03, 0.024, 0.02) * (bridge ? 0.15 : 1.0), man * 0.96); } }
        // Curtains just behind the glass, drawn as far as whoever lives there likes; light comes through them.
        if (!bridge) { vec3 e = o + d * (0.09 / d.z); float x = (e.x - side) / (w * 0.5), open = r2 < 0.16 ? 0.08 : 0.45 + 0.6 * r3, cover = smoothstep(open, open + 0.02, abs(x + (r1 - 0.5) * 0.15 + sin(e.y * 4.0) * 0.01)); float fold = 0.6 + 0.4 * sin(e.x * 74.0 + sin(e.y * 3.0)) * (0.7 + 0.3 * sin(e.x * 31.0)); vec3 cloth = mix(vec3(0.5, 0.24, 0.1), r1 > 0.5 ? vec3(0.44, 0.36, 0.24) : vec3(0.25, 0.27, 0.2), r3); c = mix(c, cloth * fold * (0.32 + 0.3 * e.y) , cover * 0.95); c = mix(c, c * 0.55, step(abs(e.y - h * 0.5 + 0.05), 0.02)); }
        // Frost has grown in from the frame.
        vec2 rim = (0.5 - abs(uv - 0.5)) * vec2(w, h); float n = texture2D(rNoise, at.zy * 0.9 + at.xy * 0.7).r * 0.7 + texture2D(rNoise, (at.zy + at.xy) * 3.3).r * 0.3; frost = smoothstep(0.16, 0.0, min(rim.x, rim.y + (uv.y < 0.5 ? -0.05 : 0.07)) + (n - 0.5) * 0.42) * (bridge ? 0.5 : 0.85);
        return c * dimmed * (bridge ? vec3(1.0) : vec3(1.25, 1.0, 0.74) * (0.75 + 0.7 * r1));
      }\n${s.fragmentShader}`
      .replace('#include <map_fragment>', 'float ice1; vec3 behind = inside(vec2(fract(vPane.x), vPane.y), floor(vPane.x + 1e-4), vAt, normalize(vOut), ice1); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.5, 0.56), ice1 * 0.75);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.7, ice1);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += behind * uPow * mix(vec3(1.0), vec3(0.5, 0.52, 0.5), ice1) * 0.85;');
  };
  return m;
}

/** Points a shape's coordinates at one of the eight kinds of room. */
export function room(g: BufferGeometry, n: number): BufferGeometry { const uv = g.attributes.uv!; for (let k = 0; k < uv.count; k++) uv.setXY(k, n + 0.004 + uv.getX(k) * 0.992, uv.getY(k)); return g; }

/** Turns the coordinates of a rod or tube into turns of its strands. `long` and `radius` in metres. */
export function wound(g: BufferGeometry, long: number, radius: number, across: 'x' | 'y' = 'y'): BufferGeometry {
  const uv = g.attributes.uv as BufferAttribute, t = new Vector2(), turns = long / (radius * 11);
  for (let k = 0; k < uv.count; k++) { t.fromBufferAttribute(uv, k); if (across === 'y') uv.setXY(k, t.x, t.y * turns); else uv.setXY(k, t.y, t.x * turns); } return g;
}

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
      s.fragmentShader = `varying vec3 sW, sN;${WASH}${s.fragmentShader}`.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * (wash(sW, sN) + cones(sW));');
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
