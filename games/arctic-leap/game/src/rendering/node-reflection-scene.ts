import {
  BufferGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Matrix4, Mesh, MeshStandardMaterial,
  Scene, Vector3, type Object3D, type PerspectiveCamera,
} from 'three';
import type { Level } from './lod';

export const REFLECTION_PROXY_LIMIT = 32;
export const REFLECTION_SOURCE_TRIANGLES = 12000;

/** Clip a convex triangle against world water height. Preserve winding and
 * never create a vertex below the plane. No closing cap: the submerged
 * underside must not be visible from the mirror camera. */
export function clipAboveWater(triangle: readonly Vector3[]): Vector3[] {
  const polygon: Vector3[] = [];
  for (let i = 0; i < triangle.length; i++) {
    const a = triangle[i]!, b = triangle[(i + 1) % triangle.length]!;
    if (a.y >= 0) polygon.push(a.clone());
    if ((a.y >= 0) !== (b.y >= 0)) {
      const cut = a.clone().lerp(b, a.y / (a.y - b.y));
      cut.y = 0;
      polygon.push(cut);
    }
  }
  return polygon;
}

/** Separate static reflection proxies, made from authored coarse geometry.
 * Skinning, instancing, particles, water, flags with changing geometry and
 * shader injection are not copied. The source root remains caller-owned. */
export function reflectionProxyGeometry(root: Object3D, excluded?: Object3D): BufferGeometry | null {
  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const positions: number[] = [];
  let remaining = REFLECTION_SOURCE_TRIANGLES;
  root.traverseVisible(object => {
    if (!(object instanceof Mesh) || !object.geometry || remaining <= 0 ||
        object.type === 'SkinnedMesh' || object.type === 'InstancedMesh') return;
    for (let parent: Object3D | null = object; parent; parent = parent.parent) {
      if (parent === excluded) return;
      if (parent === root) break;
    }
    const original = object.geometry;
    const levels = original.userData.levels as readonly Level[] | undefined;
    const geometry = levels?.at(-1)?.geometry ?? original;
    const position = geometry.getAttribute('position'), index = geometry.getIndex();
    if (!position || position.itemSize < 3) return;
    const count = index?.count ?? position.count;
    const start = Math.max(0, geometry.drawRange.start);
    const end = Math.min(count, start + geometry.drawRange.count);
    const triangles = Math.floor((end - start) / 3);
    // Do not sample scattered triangles or create holes in a too-expensive mesh.
    if (triangles <= 0 || triangles > remaining) return;
    remaining -= triangles;
    for (let i = start; i + 2 < end; i += 3) {
      const vertices = [i, i + 1, i + 2].map(j =>
        new Vector3().fromBufferAttribute(position, index ? index.getX(j) : j).applyMatrix4(object.matrixWorld));
      const clipped = clipAboveWater(vertices);
      for (let j = 1; j + 1 < clipped.length; j++) {
        const tri = [clipped[0]!, clipped[j]!, clipped[j + 1]!];
        if (tri[1]!.clone().sub(tri[0]!).cross(tri[2]!.clone().sub(tri[0]!)).lengthSq() < 1e-14) continue;
        for (const point of tri) {
          const local = point.clone().applyMatrix4(inverse);
          positions.push(local.x, local.y, local.z);
        }
      }
    }
  });
  if (!positions.length) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

type Proxy = { source: Object3D; mesh: Mesh; waterRow: readonly number[] };
const waterRow = (matrix: Matrix4) => [matrix.elements[1], matrix.elements[5], matrix.elements[9], matrix.elements[13]];

/** Owns only the separate proxy graph and its material/geometry. Borrow the
 * sky and environment from the main scene; never render the main graph into
 * its own water texture. Proxies follow translation/yaw but are disabled if
 * a root changes its vertical transform (the baked clip would be invalid). */
export class NodeReflectionScene {
  readonly scene = new Scene();
  private readonly sky: Mesh;
  private readonly sun: DirectionalLight;
  private readonly proxies: Proxy[] = [];
  private readonly material = new MeshStandardMaterial({ color: 0xc3e0ee, roughness: 0.8, side: DoubleSide });
  private disposed = false;

  constructor(source: Scene, sky: Mesh, sun: DirectionalLight) {
    this.scene.environment = source.environment;
    this.scene.fogNode = source.fogNode;
    this.sky = sky.clone(false);
    this.sun = new DirectionalLight(sun.color, sun.intensity);
    this.scene.add(this.sky, this.sun, this.sun.target);
  }

  add(sources: readonly Object3D[], excluded?: Object3D) {
    if (this.disposed) throw Error('Reflection proxy scene disposed');
    for (const source of sources) {
      if (this.proxies.length >= REFLECTION_PROXY_LIMIT) break;
      if (this.proxies.some(proxy => proxy.source === source)) continue;
      const geometry = reflectionProxyGeometry(source, excluded);
      if (!geometry) continue;
      const mesh = new Mesh(geometry, this.material);
      mesh.matrixAutoUpdate = false;
      this.proxies.push({ source, mesh, waterRow: waterRow(source.matrixWorld) });
      this.scene.add(mesh);
    }
  }

  update(camera: PerspectiveCamera, sun: DirectionalLight) {
    this.sky.position.copy(camera.position);
    this.sky.position.y *= -1;
    this.sun.position.copy(sun.position);
    this.sun.target.position.copy(sun.target.position);
    for (const { source, mesh, waterRow: expected } of this.proxies) {
      source.updateWorldMatrix(true, false);
      mesh.visible = source.visible && waterRow(source.matrixWorld).every((v, i) => Math.abs(v! - expected[i]!) < 1e-6);
      mesh.matrix.copy(source.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
    }
  }

  get diagnostics() {
    return { proxies: this.proxies.length, visibleProxies: this.proxies.filter(p => p.mesh.visible).length,
      triangles: this.proxies.reduce((n, p) => n + p.mesh.geometry.getAttribute('position').count / 3, 0) };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const { mesh } of this.proxies) mesh.geometry.dispose();
    this.material.dispose();
    this.scene.clear();
    this.scene.environment = null;
    this.scene.fogNode = null;
    this.proxies.length = 0;
  }
}
