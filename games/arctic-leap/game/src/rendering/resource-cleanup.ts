import { Material, Texture, type Mesh, type Object3D, type SkinnedMesh } from 'three';

type Disposable = { dispose(): void };

/** A teardown-local ledger, not a global cache. Identity is sufficient only
 * within one owning scene. Borrowed resources and separately owned domain
 * resources must keep their own explicit ownership contracts. */
export class SceneResourceCleanup {
  private readonly released = new Set<Disposable>();
  private readonly errors: unknown[] = [];

  /** A borrower excludes source-owned objects from scene-local release.
   * Keep the borrower active until all scene cleanup has completed. */
  constructor(private readonly protectedResource: (resource: Disposable) => boolean = () => false) {}

  run(action: () => void): void {
    try { action(); } catch (error) { this.errors.push(error); }
  }

  /** Mark before releasing: a throwing listener must not cause another attempt. */
  readonly release = (resource: Disposable): void => {
    if (this.released.has(resource) || this.protectedResource(resource)) return;
    this.released.add(resource);
    this.run(() => resource.dispose());
  };

  /** Release attached geometry, direct material texture slots and skeletons.
   * LOD geometry must also be registered by its owner via release().
   * Does not infer ownership of image sources, uniforms or render targets. */
  disposeGraph(root: Object3D): void {
    root.traverse(object => {
      const mesh = object as Partial<Mesh>;
      if (mesh.geometry) this.release(mesh.geometry);
      for (const material of mesh.material instanceof Material ? [mesh.material] : mesh.material ?? []) {
        for (const value of Object.values(material)) {
          if (value instanceof Texture) this.release(value);
        }
        this.release(material);
      }
      const skin = object as Partial<SkinnedMesh>;
      if (skin.isSkinnedMesh && skin.skeleton) this.release(skin.skeleton);
    });
  }

  throwIfFailed(): void {
    if (this.errors.length) throw new AggregateError(this.errors, 'Scene resource cleanup failed');
  }
}
