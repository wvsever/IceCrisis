/**
 * A cheap mirror for things that stand around the water. Wind breaks a mirror image into smears, so nobody can see detail in it: once, all large things are melted down
 * into a few coarse, coloured shapes that already have their light in them and lie upside down below the water. These are drawn into a small picture
 * before each frame, and the water looks things up in that. For what is near and moves a lot there is the flat mirror, see flat-mirror.ts.
 */
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, FrontSide, HalfFloatType, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, RenderTarget, Scene, SkinnedMesh, Sphere, Vector2, InterleavedBufferAttribute,
  type Camera, type Object3D, type Vector3,
} from 'three';
import { NodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, length, mix, positionWorld, texture, uniform, varying, vec2, vec4 } from 'three/tsl';
import { smooth as soft } from '../core/rolling.ts';
import { aside } from '../gpu/three-internals.ts';
import { PartsInOne } from '../gpu/parts-in-one.ts';
import type { Releasable } from '../contracts/memory.ts';
import { reflectionProjection, type Reflections } from './reflections.ts';

type Rgb = readonly [number, number, number]; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
/** The picture is this much smaller than the screen on each side. */
const SHRINK = 3;
/** Side of a square of the world that is drawn as one thing, in metres. */
const PART = 90;
/** Colours lie in the points as the root of the light, up to this much light. */
const BRIGHTEST = 2.5;
/** Metres of a floating thing under the water that count for its reflection. */
const DRAUGHT = 4;
const NOTHING = new Color(0), SNOW: Rgb = [0.8, 0.85, 0.9];

/** What a thing looks like from far. The game says this for each of its things. */
export interface Coarse {
  /** How coarse it may become, in metres. */ size: number;
  /** Its colour, times that of its points if it has any. */ colour: Rgb;
  /** Snow on faces that look up: from and to which share of straight up, and how much. */ snow?: readonly [number, number, number];
  /** Light comes through it, as through ice. It then also has no line of foam around it. */ clear?: boolean;
  /** Has no line of foam around it. */ dry?: boolean;
  /** Stands around the world and not in it, so it is drawn in eight slices. */ far?: boolean;
  /** Stands there many times: melt its shape down first. */ often?: boolean;
  /** An attribute of its points that says where another colour comes through. */ under?: { attribute: string; from: number; to: number; colour: Rgb };
}
/** The light on the coarse shapes: direction to the sun, one long, its light, and that of the sky. */
export interface CoarseLight { to: Vector3; sun: Rgb; sky: Rgb }

/** The picture that the water reads. All mirrors that are never seen together can share one. */
export class CoarsePicture implements Reflections, Releasable {
  readonly target = new RenderTarget(1, 1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  /** For what stands still, and for what sails: melting a large hull can turn over a narrow strip of it, which would leave a gap in the reflection. */
  readonly paint = new NodeMaterial(); readonly sailing: NodeMaterial;
  private empty = false; private readonly ready = uniform(0); private readonly size = new Vector2();

  /** `air`: the light of the far air in a direction. `thick`: share of the light that a metre of it takes away. */
  constructor(air: (ahead: Vec3) => Vec3, thick: number) {
    // Lets one read stretch upwards: this is what smears the picture.
    this.target.texture.name = 'Mirror'; this.target.texture.anisotropy = 8;
    const { paint } = this; paint.name = 'mirror'; paint.fog = false; paint.lights = false; paint.side = FrontSide;
    paint.fragmentNode = Fn(() => {
      const c = varying(attribute<'vec4'>('look', 'vec4')).xyz.toVar(), way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar(), deep = far.mul(thick);
      return vec4(mix(c.mul(c).mul(BRIGHTEST), air(way.div(far)), exp(deep.mul(deep).negate()).oneMinus()), float(1));
    })();
    this.sailing = paint.clone(); this.sailing.side = DoubleSide;
  }
  at(place: Vec3, smear: Vec2) {
    const { uv, confidence } = reflectionProjection(cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place.x, place.y.negate(), place.z, 1))), smear, this.ready, 0.1);
    // Fade all channels, including additive lamps whose alpha is zero.
    const sample = texture(this.target.texture, uv).grad(vec2(smear.x, 0), vec2(0, smear.y)) as unknown as Node<'vec4'>;
    return sample.mul(confidence);
  }
  private into(renderer: WebGPURenderer, draw: () => void) {
    const back = aside(renderer);
    try { renderer.setClearColor(NOTHING, 0); renderer.setRenderTarget(this.target); draw(); } finally { back(); }
  }
  draw(renderer: WebGPURenderer, scene: Scene, camera: Camera) {
    this.ready.value = 0; this.empty = false;
    renderer.getDrawingBufferSize(this.size); const w = Math.max(1, Math.ceil(this.size.x / SHRINK)), h = Math.max(1, Math.ceil(this.size.y / SHRINK)); if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.into(renderer, () => renderer.render(scene, camera)); this.ready.value = 1;
  }
  /** Leaves only sky in the picture, while there is no mirror. It holds anything at first, or the mirror before. */
  wipe(renderer: WebGPURenderer) { this.ready.value = 0; if (this.empty) return; this.into(renderer, () => renderer.clear()); this.empty = true; }
  dispose() { this.ready.value = 0; this.empty = false; this.target.dispose(); this.paint.dispose(); this.sailing.dispose(); }
}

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

export class CoarseMirror implements Releasable {
  private readonly scene = new Scene();
  /** Things that may disappear, with their shapes. Those that `sail` have their shape in their own room and take it along. */
  private readonly loose: { from: Object3D; shape: Mesh; sails: boolean }[] = [];
  private readonly lights: Object3D[] = [];
  /** All that stays, in parts, until the first picture; then in one call where the renderer can do that. */
  private readonly parts: Mesh[] = []; private joined: PartsInOne | null = null;
  /** What the last picture cost. */
  readonly cost = { draws: 0, triangles: 0 };
  private readonly picture: CoarsePicture;

  /**
   * `things`: all that may be seen in the water. What has `userData.mirrored` set to false is left out, and what has `userData.moves` as well; with `userData.mirrors` too it floats at a height of 0
   * in its own room, hardly turns, and its reflection goes along with it. `kind`: what a mesh looks like from far, or null for things that leave no trace in the water; `top` is its highest
   * point and `radius` that of its shape. `line` hears of every edge of something that is not dry or clear where it meets the water.
   */
  constructor(picture: CoarsePicture, things: readonly Object3D[], { light, kind, line }: { light: CoarseLight; kind(o: Mesh, top: number, triangles: number, radius: number): Coarse | null; line(ax: number, az: number, bx: number, bz: number): void }) {
    this.picture = picture; const [SR, SG, SB] = light.sun, [AR, AG, AB] = light.sky;
    const points = new Points(), grid = new Grid(points), parts = new Map<number, number[]>(), alone: { from: Object3D; list: number[]; sails: boolean }[] = [], m = new Matrix4(), one = new Matrix4(), less = new Map<BufferGeometry, BufferGeometry>(), box = new Sphere();
    let SUN = light.to, foot = 0, ship: { from: Object3D; list: number[]; sails: boolean } | null = null; const home = new Matrix4();
    const melt = (o: Object3D) => {
      if (!o.visible || o.userData.mirrored === false) return;
      if (o.userData.moves && !ship) {
        if (!o.userData.mirrors) return;
        // Everything on it becomes one shape, seen from its own room, with the light as it falls there now.
        // Its hull goes on below the water: waves beside it look a little past its foot, and would find the sky there.
        ship = { from: o, list: [], sails: true }; alone.push(ship); home.copy(o.matrixWorld).invert(); SUN = light.to.clone().transformDirection(home); foot = -DRAUGHT;
        melt(o); ship = null; home.identity(); SUN = light.to; foot = 0; return;
      }
      for (const c of o.children) melt(c);
      if (!(o instanceof Mesh)) return;
      let g = o.geometry as BufferGeometry; if (o instanceof SkinnedMesh || Array.isArray(o.material)) return;
      const copies = o instanceof InstancedMesh ? o.count : 1; if (!g.boundingSphere) g.computeBoundingSphere(); box.copy(g.boundingSphere!);
      let top = -9;
      for (let k = 0; k < copies; k++) { m.multiplyMatrices(home, o.matrixWorld); if (o instanceof InstancedMesh) { o.getMatrixAt(k, one); m.multiply(one); } top = Math.max(top, m.elements[13]! + (Math.abs(m.elements[1]!) + Math.abs(m.elements[5]!) + Math.abs(m.elements[9]!)) * box.radius + box.center.y); }
      const what = kind(o, top, (g.index?.count ?? g.attributes.position!.count) / 3, box.radius); if (!what) return;
      if (what.often) { let thin = less.get(g); if (!thin) less.set(g, thin = thinned(g, 1)); g = thin; }
      const at = g.attributes.position!, index = g.index, tris = (index?.count ?? at.count) / 3, size = what.size * (ship ? 1.5 : 1);
      const { colour: tone, snow: cap, clear = false, far: away = false, under } = what, colour = g.attributes.color, bare = under && g.attributes[under.attribute];
      const single = ship ?? ((at as BufferAttribute).usage === DynamicDrawUsage ? { from: o as Object3D, list: [] as number[], sails: false } : null); if (single && !ship) alone.push(single);
      const P = plainly(at), C = colour ? plainly(colour) : null, B = bare ? plainly(bare) : null, I = index?.array, solid = !clear && !what.dry;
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
          let red = tone[0], green = tone[1], blue = tone[2]; const snow = cap ? cap[2] * soft(cap[0], cap[1], ny) : 0;
          if (C) { const n = n0 * colour!.itemSize; red *= C[n]!; green *= C[n + 1]!; blue *= C[n + 2]!; }
          red += (SNOW[0] - red) * snow; green += (SNOW[1] - green) * snow; blue += (SNOW[2] - blue) * snow;
          if (B) { const [r, g, b] = under!.colour, much = soft(under!.from, under!.to, B[n0]!); red += (r - red) * much; green += (g - green) * much; blue += (b - blue) * much; }
          // The low sun, and the sky that is brighter above than below. Light comes through ice, also from below. Large faces count for more than narrow ones.
          const sun = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z), sky = (clear ? 0.62 : 0.5) + 0.2 * ny; red *= area * (sun * SR + sky * AR); green *= area * (sun * SG + sky * AG); blue *= area * (sun * SB + sky * AB);
          const a = grid.find(ax, Math.max(foot, ay), az), b = grid.find(bx, Math.max(foot, by), bz), d = grid.find(cx, Math.max(foot, cy), cz);
          points.tint(a, red, green, blue, area); points.tint(b, red, green, blue, area); points.tint(d, red, green, blue, area);
          if (a === b || b === d || a === d) continue;
          let list = single?.list;
          if (!list) {
            const far = away || Math.hypot(ax, az) > 235, key = far ? Math.floor((Math.atan2(az, ax) / Math.PI + 1) * 4) % 8 : 100 + Math.floor(ax / PART) * 64 + Math.floor(az / PART) + 2080;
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
      const mesh = new Mesh(g, picture.paint); mesh.matrixAutoUpdate = false; this.scene.add(mesh); return mesh;
    };
    for (const list of parts.values()) if (list.length) this.parts.push(shape(list));
    for (const { from, list, sails } of alone) if (list.length) { const o = shape(list); if (sails) { o.material = picture.sailing; o.frustumCulled = false; } this.loose.push({ from, shape: o, sails }); }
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

  private join(renderer: WebGPURenderer) {
    const all = this.parts.splice(0); this.joined = PartsInOne.of(renderer, all.map((o) => o.geometry), this.picture.paint); if (!this.joined) return;
    for (const o of all) { this.scene.remove(o); o.geometry.dispose(); } this.scene.add(this.joined.mesh);
  }
  /** Draws the picture for this camera. */
  render(renderer: WebGPURenderer, camera: Camera) {
    const { info } = renderer, { drawCalls, triangles } = info.render;
    this.follow(); if (this.parts.length) this.join(renderer); this.joined?.choose(camera);
    for (const o of this.lights) o.updateMatrixWorld();
    this.picture.draw(renderer, this.scene, camera);
    this.cost.draws = info.render.drawCalls - drawCalls; this.cost.triangles = info.render.triangles - triangles;
  }
  /** The shapes only. The picture belongs to whoever made it, and lights to whoever gave them. */
  dispose() { for (const o of this.lights) this.scene.remove(o); for (const o of this.scene.children) (o as Mesh).geometry.dispose(); this.scene.clear(); this.loose.length = this.lights.length = this.parts.length = 0; this.joined = null; }
}
