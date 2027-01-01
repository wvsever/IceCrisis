import { Frustum, Group, InstancedMesh, Matrix4, type Material, type PerspectiveCamera } from 'three';
import { IndirectStorageBufferAttribute, StorageInstancedBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { NativeCompaction } from '../../../../../arctic-engine/gpu/compute/native-compaction.ts';
import { NativeInstanceGather } from '../../../../../arctic-engine/gpu/compute/native-instance-gather.ts';
import { PACK_SHAPES, type PackFloe } from '../world/pack';
import { packGeometry, packInstanceData } from './pack-ice';
import { NativeFrustum } from './native-frustum';
import { NativePackLod } from './native-pack-lod';

function drawBin(shape: number, simple: boolean, count: number, material: Material) {
  const geometry = packGeometry(shape, simple);
  const matrices = new StorageInstancedBufferAttribute(count, 16);
  const appearance = new StorageInstancedBufferAttribute(count, 2);
  const indirect = new IndirectStorageBufferAttribute(
    new Uint32Array([geometry.index!.count, 0, 0, 0, 0]), 5);
  geometry.setAttribute('aPack', appearance);
  geometry.setIndirect(indirect);
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix = matrices;
  mesh.frustumCulled = false;
  return { mesh, matrices, appearance, indirect };
}
type DrawBin = ReturnType<typeof drawBin>;
interface NativeBatch {
  readonly frustum: NativeFrustum;
  readonly lod: NativePackLod;
  readonly near: NativeCompaction;
  readonly far: NativeCompaction;
  readonly gather: NativeInstanceGather;
}
interface Batch {
  readonly source: ReturnType<typeof packInstanceData>;
  readonly bins: readonly [DrawBin, DrawBin];
  native?: NativeBatch;
}

/** DEV candidate for a single camera view, using the real pack geometry and
 * ordinary Three mesh/material pipeline. The CPU PackIce remains the fallback.
 * Add group to the intended scene, render once with zero-count indirect
 * commands, then prepare() to borrow the initialized GPU attribute buffers.
 * Never use for reflection or shadow passes, or enable motion-vector history
 * based on CPU instance arrays: those need independent qualification.
 * Material and renderer are borrowed; all mesh geometry is owned here. */
export class NativePackIce {
  readonly group = new Group();
  private readonly batches: Batch[];
  private readonly frustum = new Frustum();
  private readonly seen = new Matrix4();
  private disposed = false;
  private preparing = false;
  private prepared = false;

  constructor(floes: readonly PackFloe[], material: Material) {
    this.batches = Array.from({ length: PACK_SHAPES }, (_, shape) => floes.filter(f => f.shape === shape)).flatMap((mine, shape) => {
      if (!mine.length) return [];
      const source = packInstanceData(mine);
      const bins = [drawBin(shape, false, mine.length, material), drawBin(shape, true, mine.length, material)] as const;
      for (const bin of bins) this.group.add(bin.mesh);
      return [{ source, bins }];
    });
  }

  async prepare(compute: NativeCompute, renderer: WebGPURenderer, device: GPUDevice, prefix: string) {
    if (this.disposed || this.prepared || this.preparing) throw new Error('Native pack preparation unavailable');
    this.preparing = true;
    try {
      for (const [i, batch] of this.batches.entries()) {
        const { source, bins } = batch, name = prefix + ':' + i;
        const cleanups: (() => void)[] = [];
        try {
          const frustum = await NativeFrustum.create(compute, device, name + ':frustum', source.spheres);
          cleanups.push(() => frustum.dispose());
          const lod = await NativePackLod.create(compute, device, name + ':lod', source.spheres, frustum.visibility);
          cleanups.push(() => lod.dispose());
          const near = await NativeCompaction.create(compute, device, name + ':near', lod.nearMask, source.spheres.length);
          cleanups.push(() => near.dispose());
          const far = await NativeCompaction.create(compute, device, name + ':far', lod.farMask, source.spheres.length);
          cleanups.push(() => far.dispose());
          const gather = await NativeInstanceGather.create(compute, renderer, device, name + ':gather',
            source.matrices, source.looks, [
              { compact: near, ...bins[0] }, { compact: far, ...bins[1] },
            ]);
          cleanups.push(() => gather.dispose());
          batch.native = { frustum, lod, near, far, gather };
        } catch (error) {
          for (const cleanup of cleanups.reverse()) cleanup();
          throw error;
        }
      }
      this.prepared = true;
    } catch (error) {
      this.releaseNative();
      throw error;
    } finally { this.preparing = false; }
  }

  /** Queue the entire visibility/LOD/gather chain before Three renders.
   * No GPU readback or CPU instance data updates. */
  look(camera: PerspectiveCamera) {
    if (!this.prepared || this.disposed) throw new Error('Native pack not prepared');
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    for (const batch of this.batches) {
      const { frustum, lod, near, far, gather } = batch.native!;
      frustum.dispatch(this.frustum); lod.dispatch(camera.position);
      near.dispatch(); far.dispatch(); gather.dispatch();
    }
  }

  private releaseNative() {
    for (const batch of this.batches) {
      if (!batch.native) continue;
      const { gather, far, near, lod, frustum } = batch.native;
      gather.dispose(); far.dispose(); near.dispose(); lod.dispose(); frustum.dispose();
      batch.native = undefined;
    }
  }

  dispose() {
    if (this.preparing) throw new Error('Cannot dispose during native pack preparation');
    if (this.disposed) return;
    this.disposed = true; this.releaseNative();
    for (const { bins } of this.batches) for (const { mesh, indirect } of bins) {
      mesh.removeFromParent(); mesh.dispose(); mesh.geometry.dispose(); indirect.dispose();
    }
    this.group.removeFromParent();
  }
}
