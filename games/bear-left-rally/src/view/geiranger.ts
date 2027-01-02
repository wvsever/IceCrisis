/**
 * What makes the Geirangerfjord known, around Ørnevegen: the waterfalls on the far walls, the seven threads of the Seven Sisters among them, the village at the head of the fjord, and the viewpoint at Ørnesvingen.
 * Where the falls run down and where the houses stand, how large and how high they are, was measured; how they look was made up after photographs. Only for the eye: nobody gets to any of it.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, type Vector3 } from 'three';
import { attribute, float, mix, smoothstep, texture, uniform, vec2, vec3, vec4, output } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { inMountainAir } from '../../../../arctic-engine/land/mountain.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { VIEWPOINT } from '../sim/ornevegen.ts';
import type { Stage } from '../sim/stage.ts';
import { masonry } from './stone.ts';
import { onMesh } from '../sim/survey.ts';
import { AIR, lightOn } from './peaks.ts';

const chance = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Triangles with a colour at each corner; `shine`: how much it is a lit window. */
class Shape {
  private readonly at: number[] = []; private readonly colour: number[] = []; private readonly more: number[] = [];
  quad(p: readonly (readonly [number, number, number])[], c: Color, light: readonly [number, number], shine = 0) { for (const k of p.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) { this.at.push(...p[k]!); this.colour.push(c.r, c.g, c.b); this.more.push(light[0], light[1], shine); } }
  done() { const g = new BufferGeometry(), set = (name: string, list: number[]) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3)); set('position', this.at); set('color', this.colour); set('more', this.more); g.computeVertexNormals(); return g; }
}

/** The houses, each with a gable roof under snow, its walls painted as they are there: most of them white, others red, ochre or brown. */
function village(stage: Stage, sun: Vector3, dark: number) {
  const all = stage.hills!.around!, s = new Shape(), light = lightOn(all, sun), snow = new Color(0xdfe7ee), glass = new Color(0x20292f), walls = [0xd8d8d2, 0xd8d8d2, 0xcfcdc2, 0x7c2018, 0x6d1b15, 0xb08a4a, 0x54402f, 0x8c8f8d].map((c) => new Color(c));
  stage.hills!.afar!.houses.forEach((h, n) => {
    const y = onMesh(all, h.x, h.z), a = (h.turn * Math.PI) / 180, c = Math.cos(a), t = Math.sin(a), [clear, sky] = light(h.x, h.z, y), lit = [clear, sky] as const, big = h.long > 16, eaves = y + h.high * (big ? 0.82 : 0.62), top = y + h.high, colour = walls[Math.floor(chance(n, 1) * (big ? 3 : walls.length))]!;
    const p = (u: number, v: number, high: number): readonly [number, number, number] => [h.x + u * c - v * t, high, h.z + u * t + v * c], L = h.long, W = h.wide, O = 0.5;
    // Down into the ground, which the mesh of the mountains has only every 45 metres.
    for (const e of [-1, 1]) { s.quad([p(-L * e, W * e, y - 9), p(L * e, W * e, y - 9), p(L * e, W * e, eaves), p(-L * e, W * e, eaves)], colour, lit); s.quad([p(L * e, W * e, y - 9), p(L * e, -W * e, y - 9), p(L * e, -W * e, eaves), p(L * e, W * e, eaves)], colour, lit); s.quad([p(L * e, W * e, eaves), p(L * e, -W * e, eaves), p(L * e, 0, top)], colour, lit); }
    const drop = ((top - eaves) * O) / W; for (const e of [-1, 1]) s.quad([p(-(L + O) * e, (W + O) * e, eaves - drop + 0.3), p((L + O) * e, (W + O) * e, eaves - drop + 0.3), p((L + O) * e, 0, top + 0.35), p(-(L + O) * e, 0, top + 0.35)], snow, lit);
    const floors = Math.max(1, Math.round((eaves - y) / 2.9)), many = Math.max(2, Math.round((L * 2) / 3.2));
    for (let f = 0; f < floors; f++) for (const e of [-1, 1]) for (let k = 0; k < many; k++) { const u = e * (-L + ((k + 0.5) * 2 * L) / many), low = y + 0.9 + f * 2.9, v = e * (W + 0.06); s.quad([p(u - 0.6 * e, v, low), p(u + 0.6 * e, v, low), p(u + 0.6 * e, v, low + 1.3), p(u - 0.6 * e, v, low + 1.3)], glass, lit, chance(n * 97 + f * 31 + k * 7 + e, 2) < 0.55 ? 1 : 0); }
  });
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 }), more = attribute('more', 'vec3') as unknown as Node<'vec3'>; m.fog = false; m.colorNode = (attribute('color', 'vec3') as unknown as Node<'vec3'>).mul(more.x.mul(0.6).add(0.4)); m.aoNode = more.y; m.emissiveNode = vec3(1, 0.62, 0.27).mul(more.z).mul(0.02 + 11 * dark);
  m.outputNode = vec4(inMountainAir(vec3(sun.x, sun.y, sun.z), AIR), 1); const mesh = new Mesh(s.done(), m); mesh.name = 'village'; return mesh;
}

/** White water on the walls: each stream lies on the mesh of the mountains, from above the edge down to the fjord, and breaks up and widens as it falls. */
function streams(stage: Stage, sun: Vector3, time: Node<'float'>, day: number) {
  const all = stage.hills!.around!, light = lightOn(all, sun), at: number[] = [], flow: number[] = [], more: number[] = [], index: number[] = [], STEP = 6, falls = stage.hills!.afar!.falls;
  falls.forEach(({ water, way }, n) => {
    const long = (way.length - 1) * 20, rows = Math.floor(long / STEP), point = (d: number) => { const u = Math.max(0, Math.min(way.length - 1.001, d / 20)), k = Math.floor(u), f = u - k, p = way[k]!, q = way[k + 1]!; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f] as const; }, first = at.length / 3;
    for (let r = 0; r <= rows; r++) {
      const d = (r / rows) * long, [x, z] = point(d), a = point(d - 12), b = point(d + 12), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, fall = Math.max(0, onMesh(all, a[0], a[1]) - onMesh(all, b[0], b[1])) / l, half = (9 + 4 * Math.sqrt(water)) * (1 + 0.55 * (r / rows)) * (0.8 + 0.4 * chance(n, 3)), lit = light(x, z, onMesh(all, x, z));
      for (const v of [-1, 0, 1]) { const px = x - tz * v * half, pz = z + tx * v * half; at.push(px, onMesh(all, px, pz) + 3, pz); flow.push(v * half, d + n * 517, Math.min(1, fall)); more.push(lit[0], lit[1], v); }
      if (r) for (const k of [0, 1]) { const q = first + (r - 1) * 3 + k; index.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    }
  });
  const g = new BufferGeometry(); for (const [name, list] of [['position', at], ['flow', flow], ['more', more]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3)); g.setIndex(index); g.computeVertexNormals();
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.9, transparent: true, depthWrite: false, side: 2 }), f = attribute('flow', 'vec3') as unknown as Node<'vec3'>, lit = attribute('more', 'vec3') as unknown as Node<'vec3'>, map = clouds(), run = f.y.sub(time.mul(11));
  const threads = texture(map, vec2(f.x.mul(0.045), run.mul(0.0043))).z, clots = texture(map, vec2(f.x.mul(0.1).add(0.3), run.mul(0.017))).z, edge = smoothstep(1, 0.25, lit.z.abs().add(threads.sub(0.5).mul(1.1)));
  m.fog = false; m.colorNode = vec3(0.86, 0.9, 0.93).mul(lit.x.mul(0.5).add(0.5)).mul(clots.mul(0.3).add(0.85)); m.aoNode = lit.y; /* Foam gives back the light of the whole sky, and stays white in the shade of the wall. */ m.emissiveNode = vec3(0.8, 0.9, 1).mul(lit.y.mul(day).mul(0.6)); m.opacityNode = edge.mul(smoothstep(0.12, 0.42, clots.add(f.z.mul(0.2)))).mul(mix(float(0.75), float(1), f.z)); m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -6;
  m.outputNode = vec4(inMountainAir(vec3(sun.x, sun.y, sun.z), AIR * 0.6), output.a); const mesh = new Mesh(g, m); mesh.name = 'falls'; mesh.renderOrder = 4; return mesh;
}

/** The platforms at Ørnesvingen: two slabs of pale concrete on beams and legs over the edge, with posts of steel and thin ropes between them. */
function viewpoint({ bed }: Stage) {
  const root = new Group(), { x, z, y, long, deep, turn } = VIEWPOINT, concrete = new MeshStandardMaterial({ color: 0xb7b4ab, roughness: 0.9 }), steel = new MeshStandardMaterial({ color: 0x7d8285, roughness: 0.4, metalness: 0.7 }), c = Math.cos(turn), s = Math.sin(turn), pale: BufferGeometry[] = [], grey: BufferGeometry[] = [], stone: BufferGeometry[] = [], box = (list: BufferGeometry[], w: number, h: number, d: number, px: number, py: number, pz: number) => list.push(new BoxGeometry(w, h, d).translate(px, py, pz));
  const ground = (u: number, v: number) => bed.height(x + u * c + v * s, z - u * s + v * c) - y;
  for (const [v0, v1, high, half] of [[-deep, deep * 0.15, 0, long], [deep * 0.15, deep, -0.62, long * 0.72]] as const) {
    const wide = v1 - v0, mid = (v0 + v1) / 2; box(pale, half * 2, 0.26, wide, 0, high - 0.13, mid);
    for (let u = -half + 0.9; u < half; u += 2.6) box(pale, 0.42, 0.5, wide + 1.1, u, high - 0.5, mid + 0.2);
    // A dry wall carries them, set back below the edge, in steps along the slope.
    for (let u = -half + 1; u < half - 0.9; u += 1) { const back = v1 - 2.2, low = Math.min(ground(u - 0.5, back), ground(u + 0.5, back)) - 1.5, tall = high - 0.7 - low; if (tall > 0) { box(stone, 1.02, tall, 1.2, u, low + tall / 2, back - 0.6); } }
    // Railings at the outer edge and at both ends.
    const rail = (u0: number, a: number, u1: number, b: number) => { const l = Math.hypot(u1 - u0, b - a), many = Math.max(1, Math.round(l / 1.7)), flat = Math.abs(u1 - u0) > Math.abs(b - a); for (let k = 0; k <= many; k++) box(grey, 0.07, 1.15, 0.05, u0 + ((u1 - u0) * k) / many, high + 0.57, a + ((b - a) * k) / many); for (let w = 1; w <= 6; w++) box(grey, flat ? l : 0.014, 0.014, flat ? 0.014 : l, (u0 + u1) / 2, high + w * 0.17, (a + b) / 2); box(grey, flat ? l : 0.06, 0.03, flat ? 0.06 : l, (u0 + u1) / 2, high + 1.15, (a + b) / 2); };
    for (const e of [-1, 1]) { rail(e * half, v0, e * half, v1); if (half === long) rail(e * long, v1, e * long * 0.72, v1); } if (half !== long) rail(-half, v1, half, v1);
  }
  for (const [list, m] of [[pale, concrete], [grey, steel], [stone, masonry()]] as const) { const o = new Mesh(mergeGeometries(list)!, m); if (list === stone) { const g = o.geometry.getAttribute('position'), uv = o.geometry.getAttribute('uv'); for (let k = 0; k < g.count; k++) uv.setXY(k, 0, g.getX(k) + g.getZ(k)); } o.castShadow = o.receiveShadow = true; root.add(o); } root.position.set(x, y, z); root.rotation.y = turn; root.name = 'viewpoint'; return root;
}

export class Geiranger {
  readonly root = new Group(); private readonly time = uniform(0);
  /** `dark`: how much the windows shine, 0 to 1. */
  constructor(stage: Stage, sun: Vector3, dark: number) { this.root.add(village(stage, sun, dark), streams(stage, sun, this.time as unknown as Node<'float'>, 1 - 0.93 * dark), viewpoint(stage)); }
  update(time: number) { this.time.value = time % 2000; }
}
