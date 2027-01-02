/**
 * What makes the old road over Strynefjellet known: the gravel itself, the guard stones in rows along its edge, the walls of stones without mortar under them, and the lakes, in which the mountains stand upside down.
 * Gravel, stones and water lie where the rules have them. How each of them looks was made up after photographs of the Norwegian Scenic Routes.
 */
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type DirectionalLight, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { abs, attribute, cameraPosition, dot, exp, float, Fn, fwidth, length, max, mix, normalize, positionWorld, property, smoothstep, specularColor, specularColorBlended, specularF90, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import { place } from '../../../../arctic-engine/gpu/order.ts';
import { boulder, rockSurface } from '../../../../arctic-engine/land/rocks.ts';
import { lightOf } from '../../../../arctic-engine/picture/film.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { gravel } from '../../../../arctic-engine/tsl/gravel.ts';
import { FlatMirror } from '../../../../arctic-engine/water/flat-mirror.ts';
import { roughWater, seenSlope, STRAIGHT, tilted, windWaves } from '../../../../arctic-engine/water/surface.ts';
import { waveTexture } from '../../../../arctic-engine/water/water-waves.ts';
import { looseAt } from '../sim/gravel.ts';
import { GUARD } from '../sim/solid.ts';
import { WIND, type Stage } from '../sim/stage.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;
/** The colour of its dust and its stones in the air. */ export const DUST = [0.5, 0.47, 0.42] as const;
const chance = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** Metres along the road of one piece that is drawn or not, and between two rows of its points. */ const PIECE = 84, ROW = 1;
/** A band along the road from `sides[0]` to the last, on the ground of the rules; `up`: metres over it. `loose` goes with each point. */
function band(stage: Stage, from: number, to: number, sides: readonly number[], up: (side: number) => number) {
  const { road, bed } = stage, many = Math.max(1, Math.round((to - from) / ROW)), wide = sides.length, at = new Float32Array((many + 1) * wide * 3), uv = new Float32Array((many + 1) * wide * 2), loose = new Float32Array((many + 1) * wide), index: number[] = [];
  for (let j = 0, n = 0; j <= many; j++) { const s = from + ((to - from) * j) / many, bend = road.bend(s); for (const side of sides) { const p = road.pointAt(s, side); at.set([p.x, bed.height(p.x, p.z) + up(side), p.z], n * 3); uv.set([side, s], n * 2); loose[n++] = looseAt(s, side, bend); } }
  const down = sides[0]! < sides[wide - 1]!; for (let j = 0; j < many; j++) for (let i = 0; i + 1 < wide; i++) { const a = j * wide + i, b = a + 1, c = a + wide, d = c + 1; if (down) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('loose', new BufferAttribute(loose, 1)); g.setIndex(index); g.computeVertexNormals(); return g;
}
const slopes = (t: Vec4) => t.xy.sub(0.502) as unknown as Vec2;

/** Crushed gneiss: fine and pale where the wheels go, a layer of single stones where it lies loose. */
function gravelSurface(half: number) {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }); m.name = 'Gravel'; const at = attribute('uv', 'vec2') as unknown as Vec2, loose = attribute('loose', 'float') as unknown as Float, p = positionWorld.xz, turned = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6)));
  const normal = property('vec2', 'gravelLean') as unknown as Vec2 & { assign(v: unknown): void }, off = at.x.abs();
  m.colorNode = Fn(() => {
    const small = texture(gravel(), p.mul(1.9)).toVar(), middle = texture(gravel(), turned.mul(0.83)).toVar(), large = texture(gravel(), turned.mul(0.37).add(0.4)).toVar(), cloud = texture(clouds(), p.mul(0.11)).z.toVar(), fine = texture(clouds(), turned.mul(0.9)).z.toVar(), streaks = texture(clouds(), vec2(at.x.mul(0.55), at.y.mul(0.013))).z.toVar();
    const lies = smoothstep(0.25, 0.85, loose.add(fine.sub(0.5).mul(0.7)).add(cloud.sub(0.5).mul(0.3))).toVar();
    // Packed: grey fines with the tops of stones in them. Loose: stone upon stone, with dark between them.
    const packed = mix(vec3(0.205, 0.198, 0.184), vec3(0.285, 0.276, 0.258), streaks.mul(0.6).add(cloud.mul(0.4))).mul(small.z.mul(0.35).add(0.8)).mul(mix(float(1), small.z.mul(0.7).add(0.65), smoothstep(0.2, 0.3, small.w).mul(0.5)));
    const stone = smoothstep(0.1, 0.22, middle.w).toVar(), big = smoothstep(0.34, 0.46, large.w).mul(smoothstep(0.55, 0.95, lies)).toVar(), tone = mix(mix(small.z.mul(0.6).add(0.2), middle.z, stone), large.z, big).toVar(), deep = mix(mix(small.w.mul(1.6).min(1).mul(0.5).add(0.35), float(1), stone), float(1), big);
    const heap = mix(vec3(0.15, 0.147, 0.142), vec3(0.37, 0.362, 0.345), tone).mul(deep).mul(cloud.mul(0.4).add(0.8));
    normal.assign(slopes(small).mul(lies.mul(0.5).add(0.16)).add(slopes(middle).mul(lies).mul(0.75)).add(slopes(large).mul(big).mul(0.8)).mul(smoothstep(0.03, 0.2, max(fwidth(p.x), fwidth(p.y))).oneMinus()));
    // Towards its edge earth and dry grass creep in.
    const c = mix(packed, heap, lies).toVar(), grown = smoothstep(half - 0.55, half + 0.25, off.add(fine.sub(0.5).mul(1.1)).add(cloud.sub(0.5).mul(0.5))).mul(0.7); return mix(c, vec3(0.115, 0.095, 0.05).mul(fine.add(0.5)), grown);
  })();
  m.roughnessNode = float(0.94); m.normalNode = Fn(() => tilted(normal.negate().mul(1.4) as unknown as Vec2))();
  // It frays out into the heath.
  m.maskNode = off.add(texture(clouds(), p.mul(0.37)).z.sub(0.5).mul(1.3)).add(texture(clouds(), p.mul(1.3)).z.sub(0.5).mul(0.6)).lessThan(half + 0.3); return m;
}
/** Broken stones laid on each other without mortar, seen on the slope under the guard stones. */
function rubble() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }); m.name = 'Dry stone'; const at = attribute('uv', 'vec2') as unknown as Vec2, q = vec2(at.x.mul(0.36), at.y.mul(0.23)), stones = texture(gravel(), q).toVar(), more = texture(gravel(), q.mul(2.3).add(0.3)).toVar(), grain = texture(clouds(), at.mul(0.9)).z, moss = smoothstep(0.52, 0.66, texture(clouds(), at.mul(vec2(0.17, 0.06))).z), on = smoothstep(0.05, 0.16, stones.w);
  m.colorNode = mix(mix(vec3(0.04, 0.038, 0.034), vec3(0.15, 0.148, 0.142), more.w.mul(1.5).min(1)).mul(more.z.mul(0.6).add(0.6)), mix(vec3(0.15, 0.15, 0.148), vec3(0.4, 0.395, 0.38), stones.z), on).mul(grain.mul(0.7).add(0.62)).mul(mix(vec3(1), vec3(0.5, 0.5, 0.3), moss.mul(0.6))); m.roughnessNode = float(0.92);
  m.normalNode = Fn(() => { const lean = slopes(stones).mul(1.5).add(slopes(more).mul(on.oneMinus()).mul(0.9)); return tilted(lean.negate() as unknown as Vec2); })(); return m;
}
/** The road, the walls under its guard stones, and the stones. */
export function gravelRoad(stage: Stage): Group {
  const { road, half, edge, solid, level, bed } = stage, root = new Group(), surface = gravelSurface(half), wall = rubble(), out = half + 0.62, sides = Array.from({ length: 19 }, (_, n) => -out + (n * out) / 9); root.name = 'gravel road'; place(surface, 'ground');
  for (let s = 0; s < road.length; s += PIECE) { const o = new Mesh(band(stage, s, Math.min(road.length, s + PIECE), sides, (side) => 0.022 - 0.1 * Math.max(0, Math.abs(side) - half) / 0.62), surface); o.receiveShadow = true; root.add(o); }
  const stones = solid.all.filter((b) => b.kind === 'guard').sort((a, b) => a.way.localeCompare(b.way) || Math.sign(a.side) - Math.sign(b.side) || a.s - b.s);
  for (const way of [-1, 1]) {
    const row = stones.filter((b) => b.side * way > 0), foot = [edge + 0.5, edge + 0.85, edge + 1.3, edge + 1.8, edge + 2.3, edge + 2.9].map((v) => v * way);
    for (let n = 0; n < row.length;) { let k = n; while (k + 1 < row.length && row[k + 1]!.s - row[k]!.s < 6) k++; const a = row[n]!.s - 1.2, b = row[k]!.s + 1.2, p = road.pointAt((a + b) / 2, way * (edge + 2.9)); if (b - a > 6 && level((a + b) / 2) - bed.height(p.x, p.z) > 0.7) for (let s = a; s < b; s += PIECE) { const o = new Mesh(band(stage, s, Math.min(b, s + PIECE), way > 0 ? foot : foot, () => 0.07), wall); o.castShadow = o.receiveShadow = true; root.add(o); } n = k + 1; }
  }
  // Upright blocks of gneiss, split and not hewn: higher than wide, each with its own lean and turn, and grey lichen on them.
  const granite = new MeshStandardNodeMaterial({ metalness: 0 }); Object.assign(granite, rockSurface({ snow: float(0), rough: float(0.9), bands: float(0.5), deep: vec3(0.1, 0.1, 0.098), light: vec3(0.37, 0.365, 0.35) }));
  const shapes = [4, 9, 17, 26, 33].map((seed) => { const g = boulder(seed, 0.09); g.computeBoundingBox(); const b = g.boundingBox!; return g.translate(-(b.max.x + b.min.x) / 2, -b.min.y, -(b.max.z + b.min.z) / 2).scale(2 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y), 2 / (b.max.z - b.min.z)); }), up = new Vector3(0, 1, 0);
  // In lengths along the road, so that those out of sight cost nothing.
  for (let k = 0; k * 160 < road.length; k++) shapes.forEach((g, kind) => {
    const own = stones.filter((b) => Math.floor(b.s / 160) === k && b.id % shapes.length === kind); if (!own.length) return; const o = new InstancedMesh(g, granite, own.length);
    own.forEach((b, n) => { const p = road.pointAt(b.s), y = bed.height(b.x, b.z), sunk = 0.25, high = b.top - y; o.setMatrixAt(n, new Matrix4().compose(new Vector3(b.x, y - sunk, b.z), new Quaternion().setFromAxisAngle(up, Math.atan2(p.tx, p.tz) + (chance(b.id, 1) - 0.5) * 0.7).multiply(new Quaternion().setFromAxisAngle(new Vector3(chance(b.id, 2) - 0.5, 0, chance(b.id, 3) - 0.5).normalize(), 0.16 * chance(b.id, 4))), new Vector3(b.r * 0.92, high + sunk, b.r * (1 + 0.25 * chance(b.id, 5))))); });
    o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); root.add(o);
  });
  void GUARD; return root;
}

/** A light breeze on small water: the picture of waves at three sizes. */
const LAYERS = [{ size: 9.1, turn: 0.3, speed: 0.9, steep: 0.03 }, { size: 3.7, turn: -0.6, speed: 0.6, steep: 0.034 }, { size: 1.3, turn: 0.15, speed: 0.38, steep: 0.036 }] as const;
/** The lakes. The largest ones, which lie at the same height to a hand, mirror the land as it is drawn; the small ones only the sky. */
export class Lakes {
  readonly root = new Group(); private readonly time = uniform(0); private readonly mirror: FlatMirror; private readonly height: number; private readonly picture = waveTexture();
  constructor(stage: Stage) {
    const { all, square } = stage.hills!.lakes!, { land, bed } = stage, size = (l: (typeof all)[number]) => l.rows.reduce((sum, [, ...ends]) => sum + ends.reduce((a, v, k) => a + (k % 2 ? v : -v), 0), 0), first = all.reduce((a, b) => (size(b) > size(a) ? b : a)), same = (l: (typeof all)[number]) => Math.abs(l.level - first.level) < 0.3, main = all.filter(same);
    this.height = main.reduce((sum, l) => sum + l.level * size(l), 0) / main.reduce((sum, l) => sum + size(l), 0); this.mirror = new FlatMirror({ shrink: 2, height: this.height, light: lightOf }); this.root.name = 'lakes';
    const large = this.material(true), small = this.material(false);
    for (const lake of all) {
      const at: number[] = [], deep: number[] = [], index: number[] = [], known = new Map<number, number>(), step = square / 2, point = (i: number, j: number) => { const k = j * 65536 + i; let n = known.get(k); if (n === undefined) { known.set(k, n = at.length / 3); const x = land.x + i * step, z = land.z + j * step; at.push(x, lake.level, z); deep.push(lake.level - bed.height(x, z)); } return n; };
      for (const [j, ...ends] of lake.rows) for (let k = 0; k < ends.length; k += 2) for (let i = ends[k]! * 2; i < ends[k + 1]! * 2; i++) for (const v of [j! * 2, j! * 2 + 1]) { const a = point(i, v), b = point(i + 1, v), c = point(i, v + 1), d = point(i + 1, v + 1); index.push(a, c, b, b, c, d); }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(at.length).map((_, n) => (n % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('deep', new BufferAttribute(new Float32Array(deep), 1)); g.setIndex(index); const o = new Mesh(g, same(lake) ? large : small); o.receiveShadow = true; this.root.add(o);
    }
  }
  private material(mirrors: boolean) {
    const m = new MeshStandardNodeMaterial({ metalness: 0 }), { time, mirror, picture } = this, deep = attribute('deep', 'float') as unknown as Float, tilt = property('vec2', 'lakeTilt') as unknown as Vec2 & { assign(v: unknown): void }, rough = property('float', 'lakeRough') as unknown as Float & { assign(v: unknown): void }, seen = property('vec4', 'lakeSeen') as unknown as Vec4 & { assign(v: unknown): void }; m.name = 'Lake'; place(m, 'water');
    m.colorNode = Fn(() => {
      const p = positionWorld.xz.toVar(), eye = cameraPosition.sub(positionWorld).toVar(), away = length(eye).toVar(), calm = smoothstep(0.38, 0.62, texture(clouds(), p.mul(0.0061).sub(vec2(time.mul(0.0011), 0))).z).toVar();
      // Cat's paws: here a breath of wind roughens the water, there it lies smooth.
      const { slope, lost } = windWaves(p as unknown as Vec2, { picture, way: Math.atan2(WIND.z, WIND.x), time: time as unknown as Float, layers: LAYERS, much: () => calm.mul(0.85).add(0.12).mul(smoothstep(0.05, 0.8, deep)) as unknown as Float }); tilt.assign(seenSlope(slope as unknown as Vec2, lost as unknown as Float, eye as unknown as Vec3)); rough.assign(roughWater(lost as unknown as Float, 0.1, float(0)));
      if (mirrors) { const bent = positionWorld.add(vec3(slope.x, 0, slope.y).mul(away.mul(0.55).min(26))), blur = calm.mul(0.02).add(0.0025).add(smoothstep(30, 500, away).mul(0.006)); seen.assign(mirror.at(bent as unknown as Vec3, vec2(blur.mul(0.35), blur) as unknown as Vec2)); } else seen.assign(vec4(0, 0, 0, 0));
      // Clear water over brown stones at the shore, and dark with a breath of green from the glaciers where it is deep.
      const bed = vec3(0.085, 0.073, 0.05).mul(texture(gravel(), p.mul(0.45)).z.mul(0.8).add(0.5)); return mix(vec3(0.009, 0.026, 0.03), bed, exp(max(deep, 0).mul(vec3(-2.6, -1.7, -1.9))));
    })();
    const share = Fn(() => { const way = normalize(cameraPosition.sub(positionWorld)), n = normalize(vec3(tilt.x.negate(), 1, tilt.y.negate())), c = max(dot(way, n), 0); return float(STRAIGHT).add(c.oneMinus().pow(5).mul(1 - STRAIGHT)); });
    m.emissiveNode = Fn(() => seen.rgb.mul(share()))(); m.roughnessNode = rough; m.normalNode = Fn(() => tilted(tilt as unknown as Vec2))();
    // What the picture of the land shows is not mirrored a second time from the map of the sky. The sun glitters in both.
    Object.assign(m, { setupSpecular() { const left = seen.w.mul(0.97).oneMinus(); specularColor.assign(vec3(STRAIGHT).mul(left)); specularColorBlended.assign(vec3(STRAIGHT).mul(left)); specularF90.assign(left); } }); return m;
  }
  update(time: number) { this.time.value = time; }
  /** Before each picture: the land as it stands in the water. `hidden`: what is not to be seen in it. */
  reflect(renderer: WebGPURenderer, scene: Scene, eye: PerspectiveCamera, sun: DirectionalLight, hidden: readonly Object3D[]) { this.mirror.render(renderer, scene, eye, { hidden: [this.root, ...hidden], lamps: [sun] }); }
  dispose() { this.mirror.dispose(); this.picture.dispose(); }
}
void abs;
