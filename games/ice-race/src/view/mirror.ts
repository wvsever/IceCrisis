/**
 * What stands around the water, seen in the water. Wind breaks a mirror image into smears, so nobody can see detail in it: when a course has
 * been built, all large things are melted down once into a few coarse, coloured shapes that already have their light in them and lie upside
 * down below the water. These are drawn into a small picture before each frame, and the water looks things up in that.
 */
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, FrontSide, HalfFloatType, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, RenderTarget, Scene, SkinnedMesh, Sphere, Vector2, InterleavedBufferAttribute,
  type Camera, type Material, type Object3D, type Texture,
} from 'three';
import { NodeMaterial, RendererUtils, type WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, exp, float, Fn, length, mix, positionWorld, varying, vec4 } from 'three/tsl';
import { horizon } from './film.ts';
import { DAY, NOW, type Light, type Rgb } from './light.ts';

/** Turns it off, to measure what it costs. Everything else about the water stays the same. */
export const MIRROR = { on: true };
/** The picture is this much smaller than the screen on each side. */
const SHRINK = 3;
/** Side of a square of the course that is drawn as one thing, in metres. */
const PART = 90;
/** Colours lie in the points as the root of the light, up to this much light. */
const BRIGHTEST = 2.5;

const picture = new RenderTarget(1, 1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
// Lets one read stretch upwards: this is what smears the picture.
picture.texture.name = 'Mirror'; picture.texture.anisotropy = 8;
/** Light in RGB, times alpha. Alpha: whether something stands there; the rest is sky. */
export const mirrored: Texture = picture.texture;

const paint = new NodeMaterial(); paint.name = 'mirror'; paint.fog = false; paint.lights = false; paint.side = FrontSide;
paint.fragmentNode = Fn(() => {
  const c = varying(attribute<'vec4'>('look', 'vec4')).xyz.toVar(), way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar(), air = far.mul(0.0014);
  return vec4(mix(c.mul(c).mul(BRIGHTEST), horizon(way.div(far).dot(NOW.sun)), exp(air.mul(air).negate()).oneMinus()), float(1));
})();
/** Melting a large hull can turn over a narrow strip of it, which would leave a gap in the reflection. */
const sailing = paint.clone(); sailing.side = DoubleSide;

/** Metres of a floating thing under the water that count for its reflection. */
const DRAUGHT = 4;
const STATE = RendererUtils as unknown as { resetRendererState(r: WebGPURenderer, s?: object): object; restoreRendererState(r: WebGPURenderer, s: object): void };
const SNOW: Rgb = [0.8, 0.85, 0.9], ROCK: Rgb = [0.2, 0.185, 0.17], BERG: Rgb = [0.5, 0.68, 0.77], EARTH: Rgb = [0.13, 0.1, 0.075];
const soft = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Lists that grow. */
class Points {
  at = new Float32Array(3 << 15); look = new Float32Array(3 << 15); many = new Float32Array(1 << 15); /** Area of all that gave its colour. */ wide = new Float32Array(1 << 15); count = 0;
  private grow() { const twice = (a: Float32Array) => { const b = new Float32Array(a.length * 2); b.set(a); return b; }; this.at = twice(this.at); this.look = twice(this.look); this.many = twice(this.many); this.wide = twice(this.wide); }
  tint(n: number, red: number, green: number, blue: number, area: number) { const { look } = this; look[n * 3]! += red; look[n * 3 + 1]! += green; look[n * 3 + 2]! += blue; this.wide[n]! += area; }
  add() { if (this.count === this.many.length) this.grow(); return this.count++; }
}
/** The places near a corner of a grid of `size` metres become one place, their average. */
class Grid {
  private keys = new Int32Array(1 << 19); private ids = new Int32Array(1 << 19); private round = new Int32Array(1 << 19).fill(-1); private turn = 0;
  readonly points: Points; size = 1;
  constructor(points: Points) { this.points = points; }
  start(size: number) { this.size = size; this.turn++; }
  find(x: number, y: number, z: number) {
    const { points, size } = this, key = ((Math.round(x / size) & 4095) << 20) | ((Math.round(z / size) & 4095) << 8) | (Math.round(y / size) & 255), mask = this.keys.length - 1, mixed = Math.imul(key, 0x9e3779b1);
    let slot = (mixed ^ (mixed >>> 15)) & mask; while (this.round[slot] === this.turn && this.keys[slot] !== key) slot = (slot + 1) & mask;
    if (this.round[slot] !== this.turn) { this.round[slot] = this.turn; this.keys[slot] = key; this.ids[slot] = points.add(); }
    const id = this.ids[slot]!, n = id * 3; points.at[n]! += x; points.at[n + 1]! += y; points.at[n + 2]! += z; points.many[id]! += 1; return id;
  }
}

/** The numbers of an attribute one after the other, as they are meant. */
function plainly(a: BufferAttribute | InterleavedBufferAttribute): ArrayLike<number> {
  if (a instanceof BufferAttribute && !a.normalized && a.array instanceof Float32Array) return a.array;
  const n = a.itemSize, all = new Float32Array(a.count * n); for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) all[k * n + c] = a.getComponent(k, c); return all;
}
/** A shape with its points melted together, for things that stand there many times. */
function thinned(g: BufferGeometry, size: number): BufferGeometry {
  const points = new Points(), grid = new Grid(points), at = plainly(g.attributes.position!), index = g.index?.array, list: number[] = []; grid.start(size);
  for (let t = 0, all = index?.length ?? at.length / 3; t < all; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const n = (index ? index[t + k]! : t + k) * 3; return grid.find(at[n]!, at[n + 1]!, at[n + 2]!); }) as [number, number, number]; if (a !== b && b !== c && a !== c) list.push(a, b, c);
  }
  const own = new Float32Array(points.count * 3); for (let n = 0; n < own.length; n++) own[n] = points.at[n]! / points.many[Math.floor(n / 3)]!;
  return new BufferGeometry().setAttribute('position', new BufferAttribute(own, 3)).setIndex(list);
}

/** How coarse a thing may become, in metres; 0 for things that leave no trace in the water. */
function coarse(o: Mesh, top: number, tris: number, radius: number): number {
  const m = o.material as Material;
  if (o instanceof SkinnedMesh || Array.isArray(m) || tris < 30 || top < 0.7 || (m.type === 'NodeMaterial')) return 0;
  if (m.name === 'mountain') return 13;
  if (m.name === 'iceberg') return 0.9 * Math.max(1, radius / 14);
  if (radius > 150) return 2;
  return m.userData.ice ? 0.6 : 0.42;
}

export class Mirror {
  private readonly scene = new Scene();
  /** Things that may disappear, with their shapes. Those that `sail` have their shape in their own room and take it along. */
  private readonly loose: { from: Object3D; shape: Mesh; sails: boolean }[] = [];
  private readonly lights: Object3D[] = [];
  /** What the last picture cost. */
  readonly cost = { draws: 0, triangles: 0 };
  private readonly size = new Vector2();

  /**
   * `things`: all that may be seen in the water. What has `userData.moves` is left out; with `userData.mirrors` as well it floats at a height of 0 in its own room,
   * hardly turns, and its reflection goes along with it. `line` hears of every edge of something other than ice where it meets the water.
   */
  constructor(things: readonly Object3D[], line: (ax: number, az: number, bx: number, bz: number) => void, light: Light = DAY) {
    const [SR, SG, SB] = light.mirrorSun, [AR, AG, AB] = light.mirrorSky;
    const points = new Points(), grid = new Grid(points), parts = new Map<number, number[]>(), alone: { from: Object3D; list: number[]; sails: boolean }[] = [], m = new Matrix4(), one = new Matrix4(), less = new Map<BufferGeometry, BufferGeometry>(), box = new Sphere();
    let SUN = light.sun, foot = 0, ship: { from: Object3D; list: number[]; sails: boolean } | null = null; const home = new Matrix4();
    const melt = (o: Object3D) => {
      if (!o.visible || o.userData.mirrored === false) return;
      if (o.userData.moves && !ship) {
        if (!o.userData.mirrors) return;
        // Everything on it becomes one shape, seen from its own room, with the light as it falls there now.
        // Its hull goes on below the water: waves beside it look a little past its foot, and would find the sky there.
        ship = { from: o, list: [], sails: true }; alone.push(ship); home.copy(o.matrixWorld).invert(); SUN = light.sun.clone().transformDirection(home); foot = -DRAUGHT;
        melt(o); ship = null; home.identity(); SUN = light.sun; foot = 0; return;
      }
      for (const c of o.children) melt(c);
      if (!(o instanceof Mesh)) return;
      let g = o.geometry as BufferGeometry;
      if ((o.material as Material).name === 'iceberg') { let thin = less.get(g); if (!thin) less.set(g, thin = thinned(g, 1)); g = thin; }
      const at = g.attributes.position!, index = g.index, tris = (index?.count ?? at.count) / 3, copies = o instanceof InstancedMesh ? o.count : 1;
      if (!g.boundingSphere) g.computeBoundingSphere(); box.copy(g.boundingSphere!);
      let top = -9; const material = o.material as Material & { color?: Color };
      for (let k = 0; k < copies; k++) { m.multiplyMatrices(home, o.matrixWorld); if (o instanceof InstancedMesh) { o.getMatrixAt(k, one); m.multiply(one); } top = Math.max(top, m.elements[13]! + (Math.abs(m.elements[1]!) + Math.abs(m.elements[5]!) + Math.abs(m.elements[9]!)) * box.radius + box.center.y); }
      const size = coarse(o, top, tris, box.radius) * (ship ? 1.5 : 1); if (!size) return;
      const colour = g.attributes.color, bare = g.attributes.bare, ice = material.userData.ice as { light: Color; deep: Color; snow: number } | undefined, mountain = material.name === 'mountain', berg = material.name === 'iceberg' || material.name === 'ice-floe-a';
      const plain: Rgb = material.color ? [material.color.r, material.color.g, material.color.b] : [0.5, 0.5, 0.5], tone: Rgb = ice ? [(ice.light.r * 0.55 + ice.deep.r * 0.45), (ice.light.g * 0.55 + ice.deep.g * 0.45), (ice.light.b * 0.55 + ice.deep.b * 0.45)] : plain;
      const single = ship ?? ((at as BufferAttribute).usage === DynamicDrawUsage ? { from: o as Object3D, list: [] as number[], sails: false } : null); if (single && !ship) alone.push(single);
      const P = plainly(at), C = colour ? plainly(colour) : null, B = bare ? plainly(bare) : null, I = index?.array, solid = !ice && !mountain && !berg;
      for (let k = 0; k < copies; k++) {
        m.multiplyMatrices(home, o.matrixWorld); if (o instanceof InstancedMesh) { o.getMatrixAt(k, one); m.multiply(one); }
        const e = m.elements; if (copies > 1 && Math.hypot(e[0]!, e[1]!, e[2]!) * box.radius < size * 0.8) continue;
        grid.start(size);
        const e0 = e[0]!, e1 = e[1]!, e2 = e[2]!, e4 = e[4]!, e5 = e[5]!, e6 = e[6]!, e8 = e[8]!, e9 = e[9]!, e10 = e[10]!, e12 = e[12]!, e13 = e[13]!, e14 = e[14]!;
        for (let t = 0; t < tris * 3; t += 3) {
          const n0 = I ? I[t]! : t, n1 = I ? I[t + 1]! : t + 1, n2 = I ? I[t + 2]! : t + 2, p = n0 * 3, q = n1 * 3, r = n2 * 3;
          const ay = e1 * P[p]! + e5 * P[p + 1]! + e9 * P[p + 2]! + e13, by = e1 * P[q]! + e5 * P[q + 1]! + e9 * P[q + 2]! + e13, cy = e1 * P[r]! + e5 * P[r + 1]! + e9 * P[r + 2]! + e13;
          if (ay <= foot + 0.05 && by <= foot + 0.05 && cy <= foot + 0.05) continue;
          const ax = e0 * P[p]! + e4 * P[p + 1]! + e8 * P[p + 2]! + e12, az = e2 * P[p]! + e6 * P[p + 1]! + e10 * P[p + 2]! + e14, bx = e0 * P[q]! + e4 * P[q + 1]! + e8 * P[q + 2]! + e12, bz = e2 * P[q]! + e6 * P[q + 1]! + e10 * P[q + 2]! + e14;
          const cx = e0 * P[r]! + e4 * P[r + 1]! + e8 * P[r + 2]! + e12, cz = e2 * P[r]! + e6 * P[r + 1]! + e10 * P[r + 2]! + e14;
          if (solid && !ship && (ay < 0.05 || by < 0.05 || cy < 0.05)) {
            // The corner that is alone on its side of the water, and where the two edges from there go through it.
            const u = ay > 0.05, v = by > 0.05, w = cy > 0.05, lx = v === w ? ax : u === w ? bx : cx, ly = (v === w ? ay : u === w ? by : cy) - 0.05, lz = v === w ? az : u === w ? bz : cz;
            const mx = v === w ? bx : ax, my = (v === w ? by : ay) - 0.05, mz = v === w ? bz : az, ox = v === w ? cx : u === w ? cx : bx, oy = (v === w ? cy : u === w ? cy : by) - 0.05, oz = v === w ? cz : u === w ? cz : bz, f = ly / (ly - my), g = ly / (ly - oy);
            line(lx + (mx - lx) * f, lz + (mz - lz) * f, lx + (ox - lx) * g, lz + (oz - lz) * g);
          }
          let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          const area = Math.sqrt(nx * nx + ny * ny + nz * nz); if (area < 1e-9) continue; nx /= area; ny /= area; nz /= area;
          let red = tone[0], green = tone[1], blue = tone[2], snow = 0;
          if (C) { const n = n0 * colour!.itemSize; red = C[n]! * plain[0]; green = C[n + 1]! * plain[1]; blue = C[n + 2]! * plain[2]; }
          else if (mountain) { red = ROCK[0]; green = ROCK[1]; blue = ROCK[2]; snow = soft(0.62, 0.85, ny); }
          else if (berg) { red = BERG[0]; green = BERG[1]; blue = BERG[2]; snow = soft(0.45, 0.8, ny); }
          else if (ice) snow = ice.snow * soft(0.45, 0.78, ny);
          red += (SNOW[0] - red) * snow; green += (SNOW[1] - green) * snow; blue += (SNOW[2] - blue) * snow;
          if (B) { const earth = soft(0.45, 0.8, B[n0]!); red += (EARTH[0] - red) * earth; green += (EARTH[1] - green) * earth; blue += (EARTH[2] - blue) * earth; }
          // The low sun, and the sky that is brighter above than below. Light comes through ice, also from below. Large faces count for more than narrow ones.
          const sun = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z), sky = (ice || berg ? 0.62 : 0.5) + 0.2 * ny; red *= area * (sun * SR + sky * AR); green *= area * (sun * SG + sky * AG); blue *= area * (sun * SB + sky * AB);
          const a = grid.find(ax, Math.max(foot, ay), az), b = grid.find(bx, Math.max(foot, by), bz), d = grid.find(cx, Math.max(foot, cy), cz);
          points.tint(a, red, green, blue, area); points.tint(b, red, green, blue, area); points.tint(d, red, green, blue, area);
          if (a === b || b === d || a === d) continue;
          let list = single?.list;
          if (!list) {
            const far = mountain || Math.hypot(ax, az) > 235, key = far ? Math.floor((Math.atan2(az, ax) / Math.PI + 1) * 4) % 8 : 100 + Math.floor(ax / PART) * 64 + Math.floor(az / PART) + 2080;
            list = parts.get(key); if (!list) parts.set(key, list = []);
          }
          // Upside down, so the other way round.
          list.push(a, d, b);
        }
      }
    };
    for (const o of things) { o.updateWorldMatrix(true, true); melt(o); }

    // Each part gets only its own points.
    const shape = (list: number[]) => {
      const own = new Map<number, number>(), index = new Uint32Array(list.length);
      list.forEach((n, k) => { let i = own.get(n); if (i === undefined) own.set(n, i = own.size); index[k] = i; });
      const at = new Float32Array(own.size * 3), look = new Uint8Array(own.size * 4); let k = 0;
      for (const n of own.keys()) {
        const w = 1 / points.many[n]!, v = 1 / (points.wide[n]! * BRIGHTEST), q = n * 3; at[k * 3] = points.at[q]! * w; at[k * 3 + 1] = -points.at[q + 1]! * w; at[k * 3 + 2] = points.at[q + 2]! * w;
        for (let c = 0; c < 3; c++) look[k * 4 + c] = Math.min(255, Math.sqrt(points.look[q + c]! * v) * 255);
        k++;
      }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('look', new BufferAttribute(look, 4, true)); g.setIndex(new BufferAttribute(own.size < 65536 ? Uint16Array.from(index) : index, 1)); g.computeBoundingSphere();
      const mesh = new Mesh(g, paint); mesh.matrixAutoUpdate = false; this.scene.add(mesh); return mesh;
    };
    for (const list of parts.values()) if (list.length) shape(list);
    for (const { from, list, sails } of alone) if (list.length) { const o = shape(list); if (sails) { o.material = sailing; o.frustumCulled = false; } this.loose.push({ from, shape: o, sails }); }
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** Shows what is there now, where it is now. */
  private follow() {
    for (const { from, shape, sails } of this.loose) {
      shape.visible = from.visible;
      // The shape is upside down in its own room as well, so the turn is taken over in the mirror: up becomes down before it and after it.
      if (sails) { from.updateWorldMatrix(true, false); const e = shape.matrixWorld.copy(from.matrixWorld).elements; for (const n of [1, 4, 6, 9, 13]) e[n]! *= -1; }
    }
  }
  /** Something that only gives light, already upside down: with alpha 0 it lies over the sky and hides nothing. */
  glows(o: Object3D) { this.scene.add(o); this.lights.push(o); }

  /** Draws the picture for this camera. */
  render(renderer: WebGPURenderer, camera: Camera) {
    const { info } = renderer, { drawCalls, triangles } = info.render;
    this.follow();
    for (const o of this.lights) o.updateMatrixWorld();
    renderer.getDrawingBufferSize(this.size); const w = Math.ceil(this.size.x / SHRINK), h = Math.ceil(this.size.y / SHRINK); if (picture.width !== w || picture.height !== h) picture.setSize(w, h);
    const state = STATE.resetRendererState(renderer);
    renderer.setClearColor(NOTHING, 0); renderer.setRenderTarget(picture); empty = false;
    try { renderer.render(this.scene, camera); } finally { STATE.restoreRendererState(renderer, state); }
    this.cost.draws = info.render.drawCalls - drawCalls; this.cost.triangles = info.render.triangles - triangles;
  }
}
const NOTHING = new Color(0);
let empty = false;
/** Leaves only sky in the picture, while there is no mirror. It holds anything at first, or the course before. */
export function wipe(renderer: WebGPURenderer) {
  if (empty) return; empty = true;
  const state = STATE.resetRendererState(renderer); renderer.setClearColor(NOTHING, 0); renderer.setRenderTarget(picture);
  try { renderer.clear(); } finally { STATE.restoreRendererState(renderer, state); }
}
