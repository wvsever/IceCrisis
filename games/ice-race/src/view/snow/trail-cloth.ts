/** What is printed or sewn along the trail: the banner, the signs and the nets, and flags that move in the wind. */
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraViewMatrix, cos, dot, faceDirection, float, max, normalize, normalLocal, positionLocal, sin, varying, vec3 } from 'three/tsl';
import { SUN } from '../../../../../arctic-engine/picture/film.ts';
import { shared } from '../../../../../arctic-engine/tsl/uniforms.ts';
import { WIND as BLOWS } from './wind.ts';

/** The way of the wind, one long. */
export const WIND = new Vector3(BLOWS.x, 0, BLOWS.z).normalize();
const ACROSS = new Vector3(-WIND.z, 0, WIND.x);
type P3 = Vector3; type Vec3 = Node<'vec3'>;

/** All prints share one picture: names, and where they lie in it in pixels. */
const WIDE = 2048, TALL = 1024;
const PRINTS = {
  banner: [0, 0, 2048, 224], arrows: [0, 232, 1152, 288], start: [1160, 232, 440, 128], pad: [1160, 368, 880, 152],
  SUMMIT: [0, 528, 640, 112], VILLAGE: [0, 648, 640, 112], LAKE: [0, 768, 640, 112], VALLEY: [0, 888, 640, 112], HAIRPIN: [660, 528, 640, 112], HARBOUR: [660, 648, 640, 112], 'OLD HUT': [660, 768, 640, 112], VIEW: [660, 888, 640, 112],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type Print = keyof typeof PRINTS;
let sheet: MeshStandardMaterial | null = null;
function printed() {
  if (sheet) return sheet;
  const c = document.createElement('canvas'); c.width = WIDE; c.height = TALL; const x = c.getContext('2d')!, FONT = '"Segoe UI", "Helvetica Neue", Arial, system-ui, sans-serif';
  const area = (name: Print, colour: string) => { const [a, b, w, h] = PRINTS[name]; x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); x.fillStyle = colour; x.fillRect(a, b, w, h); return [a, b, w, h] as const; };
  const write = (text: string, a: number, b: number, size: number, colour: string, wide: number, weight = 800, align: CanvasTextAlign = 'center') => { x.fillStyle = colour; x.font = `${weight} ${size}px ${FONT}`; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(text, a, b, wide); };
  { // Mountains in two blues under the name, with checks at both ends.
    const [a, b, w, h] = area('banner', '#0d2f45');
    for (const [colour, base, high, seed] of [['#174a66', 150, 92, 1], ['#0a2333', 196, 74, 5]] as const) { x.fillStyle = colour; x.beginPath(); x.moveTo(a, b + h); for (let k = 0; k <= 32; k++) x.lineTo(a + (k / 32) * w, b + base - high * Math.abs(Math.sin(k * 1.9 + seed) * Math.cos(k * 0.7 + seed))); x.lineTo(a + w, b + h); x.fill(); }
    for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#eef3f5' : '#11181c'; x.fillRect(a + i * 28, b + j * 28, 28, 28); x.fillRect(a + w - (i + 1) * 28, b + j * 28, 28, 28); }
    x.fillStyle = '#ef6a1e'; x.fillRect(a + 280, b, w - 560, 14); x.fillRect(a + 280, b + h - 14, w - 560, 14); x.save(); x.letterSpacing = '14px'; write('FJELL TRAIL', a + w / 2 + 7, b + h / 2 + 6, 168, '#f6fafb', 1420, 900); x.restore(); x.restore();
  }
  { // Three arrows to the right, yellow on black, as road signs in the north have them.
    const [a, b, w, h] = area('arrows', '#f4c215'); x.fillStyle = '#14171a'; x.fillRect(a + 14, b + 14, w - 28, h - 28); x.fillStyle = '#f8c81a';
    for (let k = 0; k < 3; k++) { const l = a + 92 + k * 340, m = b + h / 2, r = h / 2 - 34, t = 128; x.beginPath(); x.moveTo(l, m - r); x.lineTo(l + t, m - r); x.lineTo(l + t + r, m); x.lineTo(l + t, m + r); x.lineTo(l, m + r); x.lineTo(l + r, m); x.fill(); } x.restore();
  }
  { const [a, b, w, h] = area('start', '#ef6a1e'); write('START', a + w / 2, b + h / 2 + 4, 104, '#ffffff', w - 40, 900); x.restore(); }
  { const [a, b, w, h] = area('pad', '#154a68'); x.fillStyle = '#ef6a1e'; x.fillRect(a, b + h - 26, w, 26); x.fillStyle = '#f1f5f6'; x.fillRect(a, b, w, 16); write('FJELL TRAIL', a + w / 2, b + h / 2 - 2, 92, '#f1f5f6', w - 80, 900); x.restore(); }
  for (const name of ['SUMMIT', 'VILLAGE', 'LAKE', 'VALLEY', 'HAIRPIN', 'HARBOUR', 'OLD HUT', 'VIEW'] as const) {
    // Planks, burnt letters filled with white, and a red tip as the hiking clubs paint them.
    const [a, b, w, h] = area(name, '#8a6844'); for (let k = 0; k < 60; k++) { x.fillStyle = `rgba(${k % 2 ? '40,24,10' : '214,178,130'},${0.05 + (k % 5) * 0.02})`; x.fillRect(a, b + ((k * 37) % h), w, 1 + (k % 3)); }
    x.fillStyle = '#b3261c'; x.fillRect(a + w - 96, b, 96, h); x.fillStyle = 'rgba(30,18,8,.55)'; x.fillRect(a, b + h - 4, w, 4); write(name, a + 34, b + h / 2 + 4, 82, '#fbf7ec', w - 150, 700, 'left'); x.restore();
  }
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  return sheet = new MeshStandardMaterial({ map, roughness: 0.72 });
}
/** Gathers printed faces, so that all of them are one thing to draw. */
export class Prints {
  private readonly at: number[] = []; private readonly normal: number[] = []; private readonly uv: number[] = []; private readonly index: number[] = [];
  /** A face with this print. `at` puts a place in the picture, u to the right and w up, both 0 to 1, in the world. Its outline runs against the clock as seen. */
  add(name: Print, at: (u: number, w: number) => P3, outline: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [1, 1], [0, 1]], flip = false) {
    const [x, y, w, h] = PRINTS[name], first = this.at.length / 3, p = outline.map(([u, t]) => at(u, t)), n = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).normalize();
    outline.forEach(([u, t], k) => { this.at.push(...p[k]!.toArray()); this.normal.push(n.x, n.y, n.z); const s = flip ? 1 - u : u; this.uv.push((x + 1.5 + s * (w - 3)) / WIDE, 1 - (y + 1.5 + (1 - t) * (h - 3)) / TALL); if (k > 1) this.index.push(first, first + k - 1, first + k); });
  }
  build() { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setIndex(this.index); const m = new Mesh(g, printed()); m.castShadow = m.receiveShadow = true; m.name = 'prints'; return m; }
}

/** An orange net. It lets the light through, so it is drawn as a part of what lies behind it, and from afar as an even veil. */
export function netting(strips: readonly (readonly { low: P3; high: P3; long: number }[])[]) {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!; x.clearRect(0, 0, S, S); x.strokeStyle = '#ff5a14'; x.lineWidth = 7;
  for (const k of [0, 0.5, 1]) { x.beginPath(); x.moveTo(k * S, 0); x.lineTo(k * S, S); x.moveTo(0, k * S); x.lineTo(S, k * S); x.stroke(); }
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.wrapS = map.wrapT = RepeatWrapping; map.anisotropy = 8;
  const at: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  for (const strip of strips) strip.forEach(({ low, high, long }, k) => {
    const a = strip[Math.max(0, k - 1)]!.low, b = strip[Math.min(strip.length - 1, k + 1)]!.low, n = b.clone().sub(a).cross(high.clone().sub(low)).normalize(), first = at.length / 3;
    for (const [p, v] of [[low, 0], [high, high.distanceTo(low)]] as const) { at.push(...p.toArray()); normal.push(n.x, n.y, n.z); uv.push(long / 0.24, v / 0.24); }
    if (k) index.push(first - 2, first, first + 1, first - 2, first + 1, first - 1);
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index);
  const m = new Mesh(g, new MeshStandardMaterial({ map, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.7 })); m.receiveShadow = true; m.name = 'nets'; return m;
}

/** Cloth that moves by itself on the graphics card. `fly` holds for each corner how far it swings, where it is in the wave, and how steep the wave is there; `sway` is the way it swings. */
export function clothMaterial() {
  const time = shared(0), fly = attribute<'vec3'>('fly', 'vec3'), sway = attribute<'vec3'>('sway', 'vec3'), wave = time.mul(8.2).add(fly.y), m = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.78, side: DoubleSide });
  m.positionNode = positionLocal.add(sway.mul(fly.x.mul(sin(wave).add(sin(wave.mul(0.37).add(1.3)).mul(0.45)))));
  const n = normalize(varying(normalLocal.sub(vec3(WIND.x, 0, WIND.z).mul(fly.z.mul(cos(wave)))) as Vec3)), seen = n.mul(faceDirection) as Vec3; m.normalNode = normalize(cameraViewMatrix.transformDirection(seen));
  // Thin cloth glows when the sun stands behind it.
  m.emissiveNode = attribute<'vec3'>('color', 'vec3').mul(max(dot(seen, vec3(SUN.x, SUN.y, SUN.z)).negate(), float(0)).mul(0.85)) as Vec3;
  return { material: m, time };
}
/** Colours of a cloth by its place: u from the pole, 0 to 1, and w from the lower edge up. */
export type Dye = (u: number, w: number) => number;
export class Flags {
  private readonly at: number[] = []; private readonly normal: number[] = []; private readonly colour: number[] = []; private readonly fly: number[] = []; private readonly sway: number[] = []; private readonly index: number[] = [];
  private put(p: P3, n: P3, c: Color, fly: readonly [number, number, number], sway: P3) { this.at.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.colour.push(c.r, c.g, c.b); this.fly.push(...fly); this.sway.push(sway.x, sway.y, sway.z); return this.at.length / 3 - 1; }
  /** A flag on a pole, streaming in the wind from its upper corner `top`. `us` and `ws` are where its colours may change. */
  flag(top: P3, wide: number, high: number, dye: Dye, phase: number, us: readonly number[] = [0, 0.25, 0.5, 0.75, 1], ws: readonly number[] = [0, 0.5, 1], tail = 1) {
    const k = 5.4 / Math.max(0.7, wide) ** 0.6, at = (u: number, w: number) => { const x = u * wide, t = (w - 0.5) * (1 - (1 - tail) * u) + 0.5; return top.clone().addScaledVector(WIND, x * 0.96).add(new Vector3(0, (t - 1) * high - x * x * 0.11 / Math.max(0.6, wide), 0)); };
    const swing = (u: number, w: number) => { const x = u * wide, a = 0.12 * wide * u ** 0.8; return [a, -k * x + w * 0.7 + phase, Math.min(0.75, a * k)] as const; };
    for (let i = 1; i < us.length; i++) for (let j = 1; j < ws.length; j++) {
      const c = new Color(dye((us[i]! + us[i - 1]!) / 2, (ws[j]! + ws[j - 1]!) / 2)), q = ([[i - 1, j - 1], [i, j - 1], [i, j], [i - 1, j]] as const).map(([a, b]) => this.put(at(us[a]!, ws[b]!), ACROSS, c, swing(us[a]!, ws[b]!), ACROSS)) as [number, number, number, number];
      this.index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  /** A tall narrow cloth on a bent pole that only trembles at its free edge. */
  feather(foot: P3, high: number, wide: number, dye: Dye, phase: number) { this.flag(foot.clone().add(new Vector3(0, high, 0)), wide, high * 0.82, dye, phase, [0, 0.5, 1], [0, 0.12, 0.2, 0.5, 0.8, 0.88, 1], 0.86); }
  /** Pennants that hang from a line between two places. */
  bunting(a: P3, b: P3, colours: readonly number[], phase: number, every = 0.62, size = 0.4) {
    const n = Math.max(1, Math.floor(a.distanceTo(b) / every)), along = b.clone().sub(a).normalize(), face = new Vector3(along.z, 0, -along.x).normalize();
    for (let k = 0; k < n; k++) { const m = a.clone().lerp(b, (k + 0.5) / n), c = new Color(colours[k % colours.length]!), f = phase + k * 1.3, half = size * 0.36, p = this.put(m.clone().addScaledVector(along, -half), face, c, [0, f, 0], WIND); this.put(m.clone().addScaledVector(along, half), face, c, [0, f, 0], WIND); this.put(m.clone().addScaledVector(WIND, size * 0.3).add(new Vector3(0, -size, 0)), face, c, [size * 0.22, f, 0], WIND); this.index.push(p, p + 2, p + 1); }
  }
  shape() {
    const g = new BufferGeometry(), set = (name: string, list: number[]) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3)); set('position', this.at); set('normal', this.normal); set('color', this.colour); set('fly', this.fly); set('sway', this.sway); g.setIndex(this.index); return g;
  }
  build(material: MeshStandardNodeMaterial) {
    const m = new Mesh(this.shape(), material); m.castShadow = m.receiveShadow = true; m.userData.moves = true; m.name = 'flags'; return m;
  }
}
/** The flag of the country: a blue cross in a white one on red. */
export const NORDIC = { us: [0, 0.14, 0.27, 0.318, 0.41, 0.455, 0.6, 0.8, 1], ws: [0, 0.2, 0.375, 0.4375, 0.5625, 0.625, 0.8, 1], dye: ((u, w) => { const x = u > 0.318 && u < 0.41, y = w > 0.4375 && w < 0.5625, a = u > 0.27 && u < 0.455, b = w > 0.375 && w < 0.625; return x || y ? 0x14284f : a || b ? 0xf0f0ea : 0xb01c26; }) satisfies Dye } as const;
