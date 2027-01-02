import { Group, Mesh, Vector2, type Box3, type BufferAttribute, type BufferGeometry, type Vector3 } from 'three';
import { place } from '../gpu/order.ts';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, float, Fn, int, ivec2, max, mix, mod, normalWorldGeometry, positionGeometry, select, smoothstep, texture, textureLoad, uniform, varyingProperty, vec2, vec3, type positionLocal } from 'three/tsl';
import { letGo } from '../gpu/three-internals.ts';
import { clouds } from '../tsl/clouds.ts';
import type { SnowLand, SnowSun } from './snow-land.ts';
import { layOf } from './snow-lay.ts';
import { landPieces, landShapes, nearShape, rings, seaShape, type LandPiece } from './snow-shape.ts';
import { CLODS, onLay, risen, snowSurface, wallAt } from './snow-surface.ts';
import { Tracks, type Contact } from './tracks.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;
interface Grown { readonly mesh: Mesh; readonly box: Box3; readonly from: number; readonly parts: readonly Grown[] }
/** Shows each piece of the land as coarse as its distance allows, and hides the others. */
function choose({ mesh, box, from, parts }: Grown, eye: Vector3, shown = true) {
  const far = Math.hypot(Math.max(box.min.x - eye.x, 0, eye.x - box.max.x), Math.max(box.min.z - eye.z, 0, eye.z - box.max.z)), here = shown && (!parts.length || far >= from); mesh.visible = here; for (const p of parts) choose(p, eye, shown && !here);
}
/** The snow on the ground, with the tracks in it. */
export class SnowGround {
  readonly root = new Group();
  /** The land that never moves, for the shadows and for what is far away. */ readonly solid = new Group();
  private readonly tracks: Tracks; private readonly middle = uniform(new Vector2()); private readonly eye = uniform(new Vector2());

  /** The land as a tree, where it is drawn with fewer points far away. */ private readonly tree: readonly Grown[] = [];
  private readonly land: SnowLand; /** Numbers of the land that are still on the processor as well. */ private readonly twice: BufferAttribute[];
  constructor(land: SnowLand, sun: SnowSun) {
    this.land = land; const snow = land.ground, { area: LAND, cell: CELL } = snow, RINGS = rings(CELL), REACH = RINGS.at(-1)![1], lay = layOf(land), tracks = this.tracks = new Tracks({ farPoint: land.farPoint, area: LAND, step: CELL, fine: (x, z) => lay.beyond[Math.round(z / CELL) * lay.width + Math.round(x / CELL)]! <= 2, at: lay.at }), { middle, eye } = this;

    const far = snowSurface(land, sun, lay, tracks, normalWorldGeometry as unknown as Vec3, 'Snow');
    place(far, 'ground');
    // Under the fine ground the land gives way, so the two never fight for the same place. Its points on the border stay, and the fine ground ends exactly there.
    // Only for the eye: shadows and the map of the sky see it whole, and they look without perspective.
    const own = positionGeometry, out = own.xz.sub(middle).abs(), under = select(max(out.x, out.y).lessThan(REACH - 0.1), 1, 0).mul((cameraProjectionMatrix as unknown as { element(n: number): Vec4 }).element(3).w.oneMinus());
    far.positionNode = own.sub(vec3(float(0), under.mul(3), float(0))) as unknown as typeof positionLocal;
    // A track lies a little lower than this mesh, and must not lie in its shadow.
    // The points near a brow stand on it, so the edge of its shadow is as smooth as the snow.
    const cast = attribute('brow', 'vec2') as unknown as Vec2, level = Math.hypot(sun.still.x, sun.still.z) || 1;
    far.castShadowPositionNode = vec3(own.x.add(cast.x.mul(sun.still.x / level)), cast.y.sub(0.14), own.z.add(cast.x.mul(sun.still.z / level)));
    const add = (g: BufferGeometry) => { const m = new Mesh(g, far); m.receiveShadow = m.castShadow = true; m.matrixAutoUpdate = false; this.solid.add(m); return m; }, grow = ({ shape, from, parts }: LandPiece): Grown => { const mesh = add(shape), own = parts.map(grow); mesh.visible = !own.length; return { mesh, box: shape.boundingBox!, from, parts: own }; };
    if (land.thinned) this.tree = landPieces(snow, sun.still).map(grow); else for (const g of landShapes(snow, sun.still)) add(g);
    this.twice = [...new Set(this.solid.children.flatMap((m) => { const { geometry: g } = m as Mesh; return [...Object.values(g.attributes) as BufferAttribute[], g.index!]; }))];
    this.root.add(this.solid); if (land.washed === undefined && land.crags === undefined) { const sea = new Mesh(seaShape(snow, land.sea), far); sea.receiveShadow = true; sea.renderOrder = 4; this.root.add(sea); }

    // ---- The fine ground ----
    const { width, height } = lay, point = (i: Float, j: Float) => textureLoad(lay.heights, ivec2(int(i), int(j))).x;
    /** The ground of the rules: height and slopes, from nine points as in `Snow.at`. */
    const ground = Fn(([p]: [Vec2]) => {
      const u = p.sub(vec2(LAND.x, LAND.z)).div(CELL).toVar(), i = u.x.add(0.5).floor().clamp(1, width - 2).toVar(), j = u.y.add(0.5).floor().clamp(1, height - 2).toVar(), a = u.x.sub(i).clamp(-0.5, 0.5).toVar(), b = u.y.sub(j).clamp(-0.5, 0.5).toVar();
      const share = (t: Float) => vec3(t.sub(0.5).pow(2).mul(0.5), t.mul(t).oneMinus().sub(0.25), t.add(0.5).pow(2).mul(0.5)).toVar(), change = (t: Float) => vec3(t.sub(0.5), t.mul(-2), t.add(0.5)), sx = share(a as unknown as Float), sz = share(b as unknown as Float), dx = change(a as unknown as Float).toVar(), dz = change(b as unknown as Float);
      const row = (d: number) => vec3(point(i.sub(1) as unknown as Float, j.add(d) as unknown as Float), point(i, j.add(d) as unknown as Float), point(i.add(1) as unknown as Float, j.add(d) as unknown as Float)).toVar(), r0 = row(-1), r1 = row(0), r2 = row(1);
      const over = vec3(r0.dot(sx), r1.dot(sx), r2.dot(sx)).toVar(); return vec3(over.dot(sz), vec3(r0.dot(dx), r1.dot(dx), r2.dot(dx)).dot(sz).div(CELL), over.dot(dz).div(CELL));
    });
    const slopes = varyingProperty('vec3', 'groundShape'), thick = varyingProperty('float', 'groundThick') as unknown as Float, made = Fn(() => {
      const mesh = positionGeometry, step = mesh.y, at = mesh.xz.add(middle).toVar(), d = at.sub(eye).abs(), away = max(d.x, d.y).toVar();
      // Towards the end of its ring every second point slides on to the one before it. There the ring has the points of the next one, so there is no gap and nothing jumps.
      const [[one, r0], [two, r1], [, r2]] = RINGS, ring = select(step.lessThan(one * 1.5), r0, select(step.lessThan(two * 1.5), r1, r2)), slide = smoothstep(0.68, 0.93, away.div(ring)).toVar(), odd = mod(mesh.xz.div(step).add(0.5).floor().add(512), 2);
      at.subAssign(odd.mul(step).mul(slide));
      const g = ground(at as unknown as Vec2).toVar(), p = at.sub(vec2(LAND.x, LAND.z)).toVar(), f = tracks.find(p as unknown as Vec2).toVar(), wide = vec2(LAND.w, LAND.h), look = texture(lay.trail, onLay(at as unknown as Vec2, snow).div(vec2(width, height))).level(float(0)).toVar(), spot = texture(lay.facts, onLay(at as unknown as Vec2, snow).div(vec2(width, height))).level(float(0)).toVar(), ice = spot.x;
      // Near by from the fine picture; farther away from the smaller copies that fit the points of this ring.
      const near = risen(tracks.read(f.xy as unknown as Vec2)).mul(f.z), afar = risen(texture(tracks.wide, p.div(wide)).level(step.div(tracks.farPoint).max(1).log2().add(slide)) as unknown as Vec4), gone = smoothstep(22, 32, away).oneMinus();
      const cloud = (k: 0 | 1) => texture(clouds(), at.mul(CLODS[k][1])).level(step.mul(CLODS[k][1] * 512).max(1).log2().add(slide)).z.sub(0.5).mul(CLODS[k][0] / 0.52);
      const h = g.x.add(mix(near, afar, smoothstep(5, 8.2, away)).mul(ice.oneMinus()).mul(gone)).add(cloud(0).mul(0.8).add(cloud(1).mul(0.62)).mul(land.thawed ? smoothstep(-0.1, 1.2, look.y).mul(0.5) : wallAt(look.y as unknown as Float)).mul(ice.oneMinus()).mul(gone)).toVar(); if (land.frayed) h.addAssign(cloud(0).div(CLODS[0][0]).add(cloud(1).div(CLODS[1][0])).mul(land.frayed).mul(gone));
      // Where the snow ends on paving, its surface goes on just above it, so that the last crumbs have something to lie on.
      if (land.paved !== undefined) { const paved = (typeof land.paved === 'number' ? float(land.paved) : land.paved(at as unknown as Vec2)).toVar(), on = look.y.lessThan(0).and(h.greaterThan(paved.sub(0.2))); thick.assign(select(on, h.sub(paved), 1)); h.assign(select(on, max(h, paved.add(0.016).add(away.mul(0.0004))), h)); }
      const border = p.div(wide).sub(0.5).abs(), sea = select(max(border.x, border.y).greaterThan(0.5), 2, 0);
      slopes.assign(vec3(g.y.negate(), 1, g.z.negate())); return vec3(at.x, h.sub(sea), at.y);
    });
    const close = snowSurface(land, sun, lay, tracks, slopes as unknown as Vec3, 'Snow near by', land.paved === undefined ? null : thick);
    place(close, 'ground'); close.positionNode = made() as unknown as typeof positionLocal;
    const fine = new Mesh(nearShape(CELL), close); fine.receiveShadow = true; fine.frustumCulled = false; fine.renderOrder = 1; this.root.add(fine);
  }

  /** Vehicle number `id` touches the snow here now. A track runs from where the same contact was the last time, as long as it pressed there too. */
  press(id: number, contacts: readonly Contact[], speed: number, slip: number) { this.tracks.press(id, contacts, speed, slip); }
  /** Fresh snow: all tracks are gone. For a new race. */
  clear() { this.tracks.clear(); }
  update(time: number, eye: Vector3, tall: number) {
    void time; void tall; this.eye.value.set(eye.x, eye.z); for (const t of this.tree) choose(t, eye);
    // A point of the snow costs more than one of anything else. So what stands on it is drawn first, then the snow from near to far, and nothing is worked out that something hides.
    for (const o of this.solid.children) { if (!o.visible) continue; const { center, radius } = (o as Mesh).geometry.boundingSphere!; o.renderOrder = 2 + Math.max(0, center.distanceTo(eye) - radius) / 1000; }
    // It goes along in whole steps of the land, so its points always lie on the same places.
    const { area: LAND, cell: CELL } = this.land.ground;
    this.middle.value.set(LAND.x + Math.round((eye.x - LAND.x) / CELL) * CELL, LAND.z + Math.round((eye.z - LAND.z) / CELL) * CELL);
  }
  /** Before the picture: puts new tracks on the graphics card. */
  render(renderer: WebGPURenderer) {
    this.tracks.render(renderer);
    // A wide land has hundreds of megabytes of points, which a phone cannot keep twice. A piece gets to the card when it is first seen, so a few are asked after each time.
    for (let n = Math.min(8, this.twice.length); n--;) { const a = this.twice.shift()!; if (!letGo(renderer, a)) this.twice.push(a); }
  }
}
