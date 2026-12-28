import { Frustum, Group, type InstancedMesh, type Matrix4 } from 'three';
import type { IcePiece } from '../world/decoration';
import { brashResources, brokenIce, iceVariant } from './brash-ice';

export interface IceCell {
  readonly x: number;
  readonly z: number;
  readonly variant: number;
  readonly pieces: IcePiece[];
}

/**
 * Partition an already quality-thinned list. Never consume a random number or
 * regenerate the plan. Cells use rest coordinates; sway stays inside the
 * conservative animated bounds of each batch. No per-frame cell migration.
 */
export function partitionIce(pieces: readonly IcePiece[], cellSize: number): IceCell[] {
  if (!Number.isFinite(cellSize) || cellSize <= 0) throw new RangeError('Invalid brash cell size');
  const cells = new Map<string, IceCell>();
  for (const piece of pieces) {
    const x = Math.floor(piece.x / cellSize), z = Math.floor(piece.z / cellSize), variant = iceVariant(piece);
    const key = `${x}:${z}:${variant}`;
    let cell = cells.get(key);
    if (!cell) { cell = { x, z, variant, pieces: [] }; cells.set(key, cell); }
    cell.pieces.push(piece);
  }
  return [...cells.values()].sort((a, b) => a.x - b.x || a.z - b.z || a.variant - b.variant);
}

/** Counts are potential main-view submission counts, not measured GPU work. */
export interface IceVisibility {
  batches: number;
  instances: number;
  triangles: number;
}

/**
 * Standalone owner for decorative ice. Each cell has its own instance buffers,
 * but a family shares one geometry/material. Renderer frustum culling remains
 * active. Do not separately dispose the group's shared resources.
 */
export class SpatialBrash {
  readonly group = new Group();
  readonly batches: readonly ReturnType<typeof brokenIce>[];
  private readonly resources = new Map<number, ReturnType<typeof brashResources>>();
  private disposed = false;

  constructor(pieces: readonly IcePiece[], cellSize: number, factory = brashResources) {
    this.batches = partitionIce(pieces, cellSize).map(cell => {
      let resources = this.resources.get(cell.variant);
      if (!resources) {
        resources = factory(cell.variant);
        this.resources.set(cell.variant, resources);
      }
      const batch = brokenIce(cell.variant, cell.pieces, resources);
      batch.update(0);
      this.group.add(batch.mesh);
      return batch;
    });
  }

  /** Refresh every cell when game time changes; visibility is pass-specific. */
  update(time: number) {
    if (this.disposed) return;
    for (const batch of this.batches) batch.update(time);
  }

  /** Diagnostic only: a conservative sphere test using the supplied view-projection. */
  visibility(viewProjection: Matrix4, coordinateSystem?: Parameters<Frustum['setFromProjectionMatrix']>[1]): IceVisibility {
    const result = { batches: 0, instances: 0, triangles: 0 };
    if (this.disposed) return result;
    this.group.updateWorldMatrix(true, true);
    const frustum = new Frustum().setFromProjectionMatrix(viewProjection, coordinateSystem);
    for (const { mesh } of this.batches) {
      if (!frustum.intersectsObject(mesh)) continue;
      result.batches++;
      result.instances += mesh.count;
      result.triangles += (mesh.geometry.index!.count / 3) * mesh.count;
    }
    return result;
  }

  /** Exact typed-array byte lengths of owned geometry/index/instance buffers.
   * Not GPU allocation, driver overhead, texture memory or residency. */
  bufferBytes(): { geometry: number; instances: number; total: number } {
    if (this.disposed) return { geometry: 0, instances: 0, total: 0 };
    const seen = new Set<ArrayBufferLike>();
    const bytes = (array: ArrayBufferView) => {
      if (seen.has(array.buffer)) return 0;
      seen.add(array.buffer);
      return array.buffer.byteLength;
    };
    let geometry = 0, instances = 0;
    for (const resource of this.resources.values()) {
      const g = resource.geometry;
      if (g.index) geometry += bytes(g.index.array);
      for (const attribute of Object.values(g.attributes)) geometry += bytes(attribute.array);
    }
    for (const { mesh } of this.batches) {
      instances += bytes(mesh.instanceMatrix.array);
      if (mesh.instanceColor) instances += bytes(mesh.instanceColor.array);
    }
    return { geometry, instances, total: geometry + instances };
  }

  get meshes(): readonly InstancedMesh[] { return this.batches.map(batch => batch.mesh); }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const { mesh } of this.batches) mesh.dispose();
    this.group.clear();
    this.group.removeFromParent();
    for (const { geometry, material } of this.resources.values()) { geometry.dispose(); material.dispose(); }
    this.resources.clear();
  }
}
