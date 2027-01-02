/** The surface of the water, in tiles: with fine points near the camera, where live waves have a shape, and coarse ones elsewhere. */
import { Box3, BufferAttribute, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Vector3, Vector4, type Camera, type Material } from 'three';
import type { Node } from 'three/webgpu';
import { abs, attribute, Fn, positionGeometry, round, select, uniform, vec2 } from 'three/tsl';
import type { Shore } from './water.ts';

/** The land with its channel, in tiles of `TILE` metres, with a point every `STEP` metres. */
const X = -188, Z = -152, COLUMNS = 32, ROWS = 25, TILE = 12, STEP = 1.5, FINE = 0.3, NEAR = 6;
/** The lowest and the highest that the water ever gets, with some room, in metres. */
const LOW = -6, HIGH = 10;
const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((t, n) => t === b[n]);
const frustum = new Frustum(), view = new Matrix4(), box = new Box3();
const rim = uniform(new Vector4());
/** Where the coarse squares lie, and whether a place is among the fine ones. */
export const SQUARES = { x: X, z: Z, step: STEP, fine: (p: Node<'vec2'>) => p.x.greaterThan(rim.x).and(p.y.greaterThan(rim.y)).and(p.x.lessThan(rim.z)).and(p.y.lessThan(rim.w)) };

/** Where a point of a tile lies in the world, on the plane. */
export const tilePlace = Fn(() => {
  const tile = attribute<'vec4'>('tile', 'vec4'), p = tile.xy.add(positionGeometry.xz.mul(tile.zw)).toVar(), corner = rim.xy;
  // Around the fine tiles the points move to where the coarse ones have theirs, so there is no gap.
  const snapped = round(p.sub(corner).div(STEP)).mul(STEP).add(corner).toVar(), on = (a: Node<'float'>, low: Node<'float'>, high: Node<'float'>) => abs(a.sub(low)).lessThan(0.02).or(abs(a.sub(high)).lessThan(0.02));
  return vec2(select(on(p.y, rim.y, rim.w), snapped.x, p.x), select(on(p.x, rim.x, rim.z), snapped.y, p.y));
});

function tiles(cells: number, most: number, material: Material) {
  const g = new InstancedBufferGeometry(), n = cells + 1, at = new Float32Array(n * n * 3), up = new Float32Array(n * n * 3), index: number[] = [];
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 3) { at[k] = i / cells; at[k + 2] = j / cells; up[k + 1] = 1; }
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) { const a = j * n + i; index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  const tile = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
  g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('normal', new BufferAttribute(up, 3)); g.setAttribute('tile', tile); g.setIndex(index); g.boundingBox = new Box3(new Vector3(-750, -2, -750), new Vector3(750, 3, 750)); g.computeBoundingSphere();
  const mesh = new Mesh(g, material); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  return { mesh, fill(list: readonly (readonly number[])[]) { list.forEach((t, k) => tile.set(t, k * 4)); g.instanceCount = list.length; tile.needsUpdate = true; } };
}

export class SeaTiles {
  readonly root = new Group();
  private readonly coarse; private readonly fine; private around: readonly (readonly number[])[] = []; private close: readonly (readonly number[])[] = []; private shown: (readonly (readonly number[])[])[] = [[], []]; private readonly wet: (readonly number[])[] = []; private column = -99; private row = -99;
  /** `reach`: how far the sea goes, in metres. */
  constructor(material: Material, shore: Shore, fine: boolean, reach = 750) {
    const x1 = X + COLUMNS * TILE, z1 = Z + ROWS * TILE, { data, width, height } = shore.map.image as { data: Uint8Array; width: number; height: number };
    // Under land that nobody can look below there is no water. Near the outer edge the ice ends, and the sea begins.
    const water = (i: number, j: number) => {
      if (Math.min(i, j, COLUMNS - 1 - i, ROWS - 1 - j) < 5) return true;
      const u0 = Math.floor(((i * TILE - 1) / shore.w) * width), u1 = Math.ceil((((i + 1) * TILE + 1) / shore.w) * width), v0 = Math.floor(((j * TILE - 1) / shore.h) * height), v1 = Math.ceil((((j + 1) * TILE + 1) / shore.h) * height);
      for (let v = v0; v < Math.min(v1, height); v += 2) for (let u = u0; u < Math.min(u1, width); u += 2) if (data[(v * width + u) * 4 + 1]) return true;
      return false;
    };
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLUMNS; i++) if (water(i, j)) this.wet.push([X + i * TILE, Z + j * TILE, TILE, TILE]);
    this.coarse = tiles(TILE / STEP, COLUMNS * ROWS + 4, material); this.fine = fine ? tiles(TILE / FINE, NEAR * NEAR, material) : null; this.root.add(this.coarse.mesh); if (this.fine) this.root.add(this.fine.mesh);
    // Four large sheets around it.
    this.wet.push([-reach, -reach, 2 * reach, Z + reach], [-reach, z1, 2 * reach, reach - z1], [-reach, Z, X + reach, z1 - Z], [x1, Z, reach - x1, z1 - Z]); this.aim(0, 0);
  }
  aim(x: number, z: number) {
    const i = Math.round((x - X) / TILE) - NEAR / 2, j = Math.round((z - Z) / TILE) - NEAR / 2; if (i === this.column && j === this.row) return;
    this.column = i; this.row = j; if (!this.fine) { this.coarse.fill(this.shown[0] = this.around = this.wet); return; }
    const x0 = X + i * TILE, z0 = Z + j * TILE, near = (t: readonly number[]) => t[2] === TILE && t[3] === TILE && t[0]! >= x0 && t[0]! < x0 + NEAR * TILE && t[1]! >= z0 && t[1]! < z0 + NEAR * TILE;
    rim.value.set(x0, z0, x0 + NEAR * TILE, z0 + NEAR * TILE); this.fine.fill(this.shown[1] = this.close = this.wet.filter(near)); this.coarse.fill(this.shown[0] = this.around = this.wet.filter((t) => !near(t)));
  }
  /** Only the tiles that this camera sees from now on: every point of the others would be worked out for nothing. After `aim`. */
  look(camera: Camera) {
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const seen = ([x, z, w, d]: readonly number[]) => { box.min.set(x!, LOW, z!); box.max.set(x! + w!, HIGH, z! + d!); return frustum.intersectsBox(box); }, around = this.around.filter(seen), close = this.close.filter(seen);
    if (!same(around, this.shown[0]!)) this.coarse.fill(this.shown[0] = around); if (!same(close, this.shown[1]!)) this.fine?.fill(this.shown[1] = close);
  }
}
