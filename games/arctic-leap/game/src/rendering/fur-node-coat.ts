import { MeshStandardMaterial, type Camera, type Object3D, type SkinnedMesh } from 'three';
import { NodeCoatSkin, hasNodeGroom } from './fur-node-skin';
import { NodeCoatShell } from './fur-node-shell';
import { NodeCoatLock } from './fur-node-lock';
import type { Quality } from './quality';
import type { Weathering } from './fur-weather';
import type { Picture } from './fur';

/** Opt-in character material composition for a qualified node renderer.
 * This owner does not select a backend, advance animation or modify simulation.
 * The caller owns model assets. Call use() after the existing Detail.use()
 * on each pass to map lock LODs. Dispose before releasing original assets.
 */
export class NodeBearCoat {
  readonly skin: NodeCoatSkin;
  readonly shell: NodeCoatShell;
  readonly locks: readonly NodeCoatLock[];
  private disposed = false;

  static install(model: Object3D, quality: Quality['fur']): NodeBearCoat | null {
    const skins: SkinnedMesh[] = [], locks: SkinnedMesh[] = [];
    model.traverse(object => {
      const mesh = object as SkinnedMesh;
      if (!mesh.isSkinnedMesh || !(mesh.material instanceof MeshStandardMaterial)) return;
      if (mesh.material.name === 'bear-fur') locks.push(mesh);
      else if (hasNodeGroom(mesh.geometry)) skins.push(mesh);
    });
    if (!skins.length) return null;
    if (skins.length !== 1) throw Error('Ambiguous authored bear coat skin');
    return new NodeBearCoat(skins[0]!, locks, quality);
  }

  private constructor(private readonly body: SkinnedMesh, lockMeshes: SkinnedMesh[], quality: Quality['fur']) {
    this.original = body.material as MeshStandardMaterial;
    const skin = new NodeCoatSkin(this.original, body.geometry);
    const locks: NodeCoatLock[] = [];
    let shell: NodeCoatShell | undefined;
    try {
      shell = new NodeCoatShell(body, this.original, quality);
      for (const mesh of lockMeshes) locks.push(new NodeCoatLock(mesh, body.geometry));
      body.material = skin.material;
    } catch (error) {
      for (const lock of locks.reverse()) lock.dispose();
      shell?.dispose();
      skin.dispose();
      throw error;
    }
    this.skin = skin;
    this.shell = shell;
    this.locks = locks;
  }
  private readonly original: MeshStandardMaterial;

  weather(sample: Weathering): void {
    this.skin.weather(sample);
    this.shell.weather(sample);
    for (const lock of this.locks) lock.weather(sample);
  }

  use(picture: Picture, camera?: Camera): void {
    if (this.disposed) return;
    for (const lock of this.locks) lock.syncGeometry();
    this.shell.use(picture, camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const lock of this.locks) lock.dispose();
    this.shell.dispose();
    if (this.body.material === this.skin.material) this.body.material = this.original;
    this.skin.dispose();
  }
}
