import { ClampToEdgeWrapping, DataTexture, DataUtils, Group, HalfFloatType, LinearFilter, Mesh, RedFormat, Vector2, type Texture, type Vector3 } from 'three';
import { place } from '../../../../../arctic-engine/gpu/order.ts';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { cameraProjectionMatrix, float, Fn, int, ivec2, max, mix, mod, normalWorldGeometry, positionGeometry, select, smoothstep, texture, textureLoad, uniform, varyingProperty, vec2, vec3, type positionLocal } from 'three/tsl';
import { CELL, LAND, type Snow, type SnowCourse } from '../../sim/snow-course.ts';
import { clouds } from '../../../../../arctic-engine/ice/frozen.ts';
import { layOf } from './ground-lay.ts';
import { landShapes, nearShape, RINGS, seaShape } from './ground-shape.ts';
import { CLODS, onLay, risen, snowSurface, wallAt } from './ground-surface.ts';
import { FAR_POINT, Tracks, type Contact } from '../../../../../arctic-engine/land/tracks.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;
/** The heights of the ground on the graphics card, one point for each point of the grid. The place (x, z) lies at ((x - LAND.x) / CELL + 0.5) / width. */
export function heightsOf({ grid }: Snow): Texture {
  const { data, width, height } = grid, half = new Uint16Array(data.length); for (let n = 0; n < half.length; n++) half[n] = DataUtils.toHalfFloat(data[n]!);
  const map = new DataTexture(half, width, height, RedFormat, HalfFloatType); map.wrapS = map.wrapT = ClampToEdgeWrapping; map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true; return map;
}

/** How far the fine ground reaches. */
const REACH = RINGS.at(-1)![1];

/** The snow on the ground, with the tracks in it. */
export class SnowGround {
  readonly root = new Group();
  /** The land that never moves, for the shadows and for what is far away. */ readonly solid = new Group();
  private readonly tracks: Tracks; private readonly middle = uniform(new Vector2()); private readonly eye = uniform(new Vector2());

  constructor(course: SnowCourse, noise: Texture, heights: Texture) {
    void noise; void heights;
    const { snow } = course, lay = layOf(course), tracks = this.tracks = new Tracks({ area: LAND, step: CELL, fine: (x, z) => lay.beyond[Math.round(z / CELL) * lay.width + Math.round(x / CELL)]! <= 2, at: lay.at }), { middle, eye } = this;

    const far = snowSurface(course, lay, tracks, normalWorldGeometry as unknown as Vec3, 'Snow');
    place(far, 'ground');
    // Under the fine ground the land gives way, so the two never fight for the same place. Its points on the border stay, and the fine ground ends exactly there.
    // Only for the eye: shadows and the map of the sky see it whole, and they look without perspective.
    const own = positionGeometry, out = own.xz.sub(middle).abs(), under = select(max(out.x, out.y).lessThan(REACH - 0.1), 1, 0).mul((cameraProjectionMatrix as unknown as { element(n: number): Vec4 }).element(3).w.oneMinus());
    far.positionNode = own.sub(vec3(float(0), under.mul(3), float(0))) as unknown as typeof positionLocal;
    // A track lies a little lower than this mesh, and must not lie in its shadow.
    far.castShadowPositionNode = own.sub(vec3(0, 0.14, 0));
    for (const g of landShapes(snow)) { const m = new Mesh(g, far); m.receiveShadow = m.castShadow = true; m.matrixAutoUpdate = false; this.solid.add(m); }
    const sea = new Mesh(seaShape(snow), far); sea.receiveShadow = true; sea.renderOrder = 4; this.root.add(this.solid, sea);

    // ---- The fine ground ----
    const { width, height } = lay, point = (i: Float, j: Float) => textureLoad(lay.heights, ivec2(int(i), int(j))).x;
    /** The ground of the rules: height and slopes, from nine points as in `Snow.at`. */
    const ground = Fn(([p]: [Vec2]) => {
      const u = p.sub(vec2(LAND.x, LAND.z)).div(CELL).toVar(), i = u.x.add(0.5).floor().clamp(1, width - 2).toVar(), j = u.y.add(0.5).floor().clamp(1, height - 2).toVar(), a = u.x.sub(i).clamp(-0.5, 0.5).toVar(), b = u.y.sub(j).clamp(-0.5, 0.5).toVar();
      const share = (t: Float) => vec3(t.sub(0.5).pow(2).mul(0.5), t.mul(t).oneMinus().sub(0.25), t.add(0.5).pow(2).mul(0.5)).toVar(), change = (t: Float) => vec3(t.sub(0.5), t.mul(-2), t.add(0.5)), sx = share(a as unknown as Float), sz = share(b as unknown as Float), dx = change(a as unknown as Float).toVar(), dz = change(b as unknown as Float);
      const row = (d: number) => vec3(point(i.sub(1) as unknown as Float, j.add(d) as unknown as Float), point(i, j.add(d) as unknown as Float), point(i.add(1) as unknown as Float, j.add(d) as unknown as Float)).toVar(), r0 = row(-1), r1 = row(0), r2 = row(1);
      const over = vec3(r0.dot(sx), r1.dot(sx), r2.dot(sx)).toVar(); return vec3(over.dot(sz), vec3(r0.dot(dx), r1.dot(dx), r2.dot(dx)).dot(sz).div(CELL), over.dot(dz).div(CELL));
    });
    const slopes = varyingProperty('vec3', 'groundShape'), made = Fn(() => {
      const mesh = positionGeometry, step = mesh.y, at = mesh.xz.add(middle).toVar(), d = at.sub(eye).abs(), away = max(d.x, d.y).toVar();
      // Towards the end of its ring every second point slides on to the one before it. There the ring has the points of the next one, so there is no gap and nothing jumps.
      const [[one, r0], [two, r1], [, r2]] = RINGS, ring = select(step.lessThan(one * 1.5), r0, select(step.lessThan(two * 1.5), r1, r2)), slide = smoothstep(0.68, 0.93, away.div(ring)).toVar(), odd = mod(mesh.xz.div(step).add(0.5).floor().add(512), 2);
      at.subAssign(odd.mul(step).mul(slide));
      const g = ground(at as unknown as Vec2).toVar(), p = at.sub(vec2(LAND.x, LAND.z)).toVar(), f = tracks.find(p as unknown as Vec2).toVar(), wide = vec2(LAND.w, LAND.h), look = texture(lay.trail, onLay(at as unknown as Vec2).div(vec2(width, height))).level(float(0)).toVar(), ice = texture(lay.facts, onLay(at as unknown as Vec2).div(vec2(width, height))).level(float(0)).x;
      // Near by from the fine picture; farther away from the smaller copies that fit the points of this ring.
      const near = risen(tracks.read(f.xy as unknown as Vec2)).mul(f.z), afar = risen(texture(tracks.wide, p.div(wide)).level(step.div(FAR_POINT).max(1).log2().add(slide)) as unknown as Vec4), gone = smoothstep(22, 32, away).oneMinus();
      const cloud = (k: 0 | 1) => texture(clouds(), at.mul(CLODS[k][1])).level(step.mul(CLODS[k][1] * 512).max(1).log2().add(slide)).z.sub(0.5).mul(CLODS[k][0] / 0.52);
      const h = g.x.add(mix(near, afar, smoothstep(5, 8.2, away)).mul(ice.oneMinus()).mul(gone)).add(cloud(0).mul(0.8).add(cloud(1).mul(0.62)).mul(wallAt(look.y as unknown as Float)).mul(ice.oneMinus()).mul(gone));
      const border = p.div(wide).sub(0.5).abs(), sea = select(max(border.x, border.y).greaterThan(0.5), 2, 0);
      slopes.assign(vec3(g.y.negate(), 1, g.z.negate())); return vec3(at.x, h.sub(sea), at.y);
    });
    const close = snowSurface(course, lay, tracks, slopes as unknown as Vec3, 'Snow near by');
    place(close, 'ground'); close.positionNode = made() as unknown as typeof positionLocal;
    const fine = new Mesh(nearShape(), close); fine.receiveShadow = true; fine.frustumCulled = false; fine.renderOrder = 1; this.root.add(fine);
  }

  /** Scooter number `id` touches the snow here now. A track runs from where the same contact was the last time, as long as it pressed there too. */
  press(id: number, contacts: readonly Contact[], speed: number, slip: number) { this.tracks.press(id, contacts, speed, slip); }
  /** Fresh snow: all tracks are gone. For a new race. */
  clear() { this.tracks.clear(); }
  update(time: number, eye: Vector3, tall: number) {
    void time; void tall; this.eye.value.set(eye.x, eye.z);
    // A point of the snow costs more than one of anything else. So what stands on it is drawn first, then the snow from near to far, and nothing is worked out that something hides.
    for (const o of this.solid.children) { const { center, radius } = (o as Mesh).geometry.boundingSphere!; o.renderOrder = 2 + Math.max(0, center.distanceTo(eye) - radius) / 1000; }
    // It goes along in whole steps of the land, so its points always lie on the same places.
    this.middle.value.set(LAND.x + Math.round((eye.x - LAND.x) / CELL) * CELL, LAND.z + Math.round((eye.z - LAND.z) / CELL) * CELL);
  }
  /** Before the picture: puts new tracks on the graphics card. */
  render(renderer: WebGPURenderer) { this.tracks.render(renderer); }
}
