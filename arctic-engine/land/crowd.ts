/**
 * Thousands of pieces of a few shapes that stand still all over a landscape, such as broken ice along a shore. Each shape as an `InstancedMesh` of its own is a draw
 * of its own, and is drawn whole wherever you look. Here all shapes with one material are one draw, and of it only the squares of land that the camera sees.
 * The meshes stay for shadows, mirrors and maps, on the layer `SHADE` that no camera of a game sees.
 */
import { BufferAttribute, BufferGeometry, Frustum, InstancedMesh, Matrix4, Sphere, type Camera, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { StorageInstancedBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import { SHADE } from '../contracts/layers.ts';
import { canDrawRuns, setRuns, type Run } from '../gpu/three-internals.ts';

/** Metres on each side of a square. */
const SQUARE = 32;
const frustum = new Frustum(), look = new Matrix4(), one = new Matrix4();
/** The place of a square along a line that visits neighbours after each other (Morton), so that what is in the picture falls in few runs. */
const line = (x: number, z: number) => { let n = 0; for (let b = 0; b < 10; b++) n |= ((x >> b) & 1) << (2 * b) | ((z >> b) & 1) << (2 * b + 1); return n; };
const indexed = (g: BufferGeometry) => { const o = new BufferGeometry(); for (const [name, a] of Object.entries(g.attributes)) o.setAttribute(name, a); return o.setIndex(g.index ?? new BufferAttribute(Uint32Array.from({ length: g.attributes.position!.count }, (_, n) => n), 1)); };
interface Shape { start: number; corners: number; /** The first copy in each square, and after the last one. */ from: number[] }

export class Crowd {
  readonly mesh: InstancedMesh; readonly squares: Sphere[]; private readonly shapes: Shape[] = []; private shown = '';
  /** `meshes`: with the same material, and their copies where they stay. Null where the renderer can only draw them as they are. */
  static of(renderer: WebGPURenderer, meshes: readonly InstancedMesh[]): Crowd | null { return canDrawRuns(renderer) && meshes.length ? new Crowd(meshes) : null; }
  constructor(meshes: readonly InstancedMesh[]) {
    const all = meshes.map((m) => { m.updateWorldMatrix(true, false); if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); return Array.from({ length: m.count }, (_, n) => { m.getMatrixAt(n, one); const at = one.clone().premultiply(m.matrixWorld), round = m.geometry.boundingSphere!.clone().applyMatrix4(at); return { at, round, key: line(Math.floor(round.center.x / SQUARE) + 512, Math.floor(round.center.z / SQUARE) + 512) }; }); });
    const keys = [...new Set(all.flat().map(({ key }) => key))].sort((a, b) => a - b), place = new Map(keys.map((k, n) => [k, n])), total = all.reduce((sum, l) => sum + l.length, 0), places = new StorageInstancedBufferAttribute(new Float32Array(total * 16), 16);
    this.squares = keys.map(() => new Sphere()); const geometry = mergeGeometries(meshes.map((m) => indexed(m.geometry))); if (!geometry) throw new Error('These shapes do not know the same about their corners');
    let start = 0, copy = 0; all.forEach((list, k) => {
      const corners = meshes[k]!.geometry.index?.count ?? meshes[k]!.geometry.attributes.position!.count, from = new Array<number>(keys.length + 1).fill(0); list.sort((a, b) => a.key - b.key);
      let square = 0; for (const { at, round, key } of list) { const n = place.get(key)!; while (square <= n) from[square++] = copy; at.toArray(places.array, copy++ * 16); this.squares[n]!.union(round); } while (square <= keys.length) from[square++] = copy;
      this.shapes.push({ start, corners, from }); start += corners;
    });
    const [first] = meshes, mesh = this.mesh = new InstancedMesh(geometry, first!.material, 0); mesh.instanceMatrix = places; mesh.count = total; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = first!.receiveShadow; mesh.renderOrder = first!.renderOrder; mesh.name = first!.name; mesh.userData.mirrored = false;
    for (const m of meshes) m.layers.set(SHADE); this.choose(null);
  }
  /** Only what this camera sees from now on; all of it without one. */
  choose(camera: Camera | null) {
    if (camera) { camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(look.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth); }
    const seen = this.squares.map((s) => !camera || frustum.intersectsSphere(s)), shown = seen.map(Number).join(''); if (shown === this.shown) return; this.shown = shown;
    const all: Run[] = []; for (const { start, corners, from } of this.shapes) for (let n = 0; n < seen.length; n++) {
      if (!seen[n]) continue; const begin = from[n]!; while (n + 1 < seen.length && seen[n + 1]) n++; const copies = from[n + 1]! - begin; if (copies) all.push([start, corners, begin, copies]);
    }
    setRuns(this.mesh, all); this.mesh.visible = all.length > 0;
  }
}
/** Takes meshes together by material, and adds what is drawn in their place to the scene. Empty where they stay as they are. */
export function crowds(renderer: WebGPURenderer, meshes: readonly InstancedMesh[], scene: Object3D): Crowd[] {
  const kinds = new Map<unknown, InstancedMesh[]>(); for (const m of meshes) { const l = kinds.get(m.material); if (l) l.push(m); else kinds.set(m.material, [m]); }
  return [...kinds.values()].flatMap((l) => { const c = Crowd.of(renderer, l); if (!c) return []; scene.add(c.mesh); return [c]; });
}
