/** View-dependent terrain residency. The package adapter supplies verified, immutable tiles and owns their decoding.
 * No game rules, network requests or renderer are embedded here. */
export interface TerrainTile {
  readonly id: string;
  /** Measured geometric error, in metres; the caller projects it for the current view. */
  readonly errorMetres: number;
  readonly children?: readonly TerrainTile[];
}
export interface ResidentTile<T> {
  readonly value: T;
  dispose(): void;
}
export interface TerrainCover<T> {
  readonly visible: readonly { tile: TerrainTile; value: T }[];
  readonly missingRoots: readonly string[];
  readonly failures: ReadonlyMap<string, unknown>;
  readonly residentCount: number;
  readonly pendingCount: number;
}
export interface TerrainResidencyOptions<T> {
  readonly roots: readonly TerrainTile[];
  /** Includes retained ancestors and in-flight requests. Not a byte budget. */
  readonly maxTiles: number;
  readonly maxConcurrent: number;
  /** Must verify immutable package identity and bytes before returning a resource. */
  readonly load: (tile: TerrainTile, signal: AbortSignal) => Promise<ResidentTile<T>>;
}

/** Keeps a complete coarse cover until every sibling of a finer cover is resident.
 * Call update each frame with the current projected error in pixels.
 * A tile's children must cover exactly its footprint; border continuity is a producer contract.
 */
export class TerrainResidency<T> {
  private readonly resident = new Map<string, ResidentTile<T>>();
  private readonly pending = new Map<string, AbortController>();
  private readonly failed = new Map<string, unknown>();
  private wanted = new Set<string>();
  private closed = false;
  private readonly options: TerrainResidencyOptions<T>;

  constructor(options: TerrainResidencyOptions<T>) {
    if (!Number.isSafeInteger(options.maxTiles) || options.maxTiles < options.roots.length ||
        !Number.isSafeInteger(options.maxConcurrent) || options.maxConcurrent < 1 || !options.roots.length)
      throw new Error('Invalid terrain residency budget');
    const ids = new Set<string>();
    const visit = (tile: TerrainTile) => {
      if (!tile.id || ids.has(tile.id) || !Number.isFinite(tile.errorMetres) || tile.errorMetres < 0)
        throw new Error('Invalid or duplicate terrain tile: ' + tile.id);
      ids.add(tile.id);
      for (const child of tile.children ?? []) {
        if (child.errorMetres > tile.errorMetres) throw new Error('Terrain error increases at ' + child.id);
        visit(child);
      }
    };
    options.roots.forEach(visit);
    this.options = options;
  }

  update(projectedError: (tile: TerrainTile) => number, pixelThreshold = 2): TerrainCover<T> {
    if (this.closed) throw new Error('Terrain residency disposed');
    if (!Number.isFinite(pixelThreshold) || pixelThreshold <= 0) throw new Error('Invalid terrain pixel threshold');
    const error = (tile: TerrainTile) => {
      const px = projectedError(tile);
      if (!Number.isFinite(px) || px < 0) throw new Error('Invalid projected error: ' + tile.id);
      return px;
    };
    // Plan a bounded hierarchy; reserve a complete sibling group before requesting any child.
    const planned = [...this.options.roots];
    const candidates = planned.map(tile => ({ tile, px: error(tile) }));
    const refined = new Set<string>();
    while (candidates.length) {
      candidates.sort((a, b) => b.px - a.px || a.tile.id.localeCompare(b.tile.id));
      const { tile, px } = candidates.shift()!;
      const children = tile.children ?? [];
      if (px <= pixelThreshold || !children.length || planned.length + children.length > this.options.maxTiles) continue;
      refined.add(tile.id);
      planned.push(...children);
      candidates.push(...children.map(child => ({ tile: child, px: error(child) })));
    }
    this.wanted = new Set(planned.map(tile => tile.id));
    for (const [id, controller] of this.pending) if (!this.wanted.has(id)) controller.abort();
    for (const [id, resource] of this.resident) if (!this.wanted.has(id)) {
      this.resident.delete(id);
      resource.dispose();
    }
    for (const id of this.failed.keys()) if (!this.wanted.has(id)) this.failed.delete(id);

    // Parents are earlier in the plan. Actual outstanding operations retain their slots even after abort.
    for (const tile of planned) {
      if (this.pending.size >= this.options.maxConcurrent ||
          this.pending.size + this.resident.size >= this.options.maxTiles) break;
      if (!this.resident.has(tile.id) && !this.pending.has(tile.id) && !this.failed.has(tile.id)) this.start(tile);
    }

    const visible: { tile: TerrainTile; value: T }[] = [];
    const missingRoots: string[] = [];
    const cover = (tile: TerrainTile) => {
      const resource = this.resident.get(tile.id);
      if (!resource) return;
      const children = tile.children ?? [];
      if (refined.has(tile.id) && children.every(child => this.resident.has(child.id))) children.forEach(cover);
      else visible.push({ tile, value: resource.value });
    };
    for (const root of this.options.roots) {
      if (!this.resident.has(root.id)) missingRoots.push(root.id);
      else cover(root);
    }
    return { visible, missingRoots, failures: new Map(this.failed), residentCount: this.resident.size, pendingCount: this.pending.size };
  }

  /** Failed tiles are not retried every frame. The caller may explicitly retry them. */
  retryFailed(): void { this.failed.clear(); }

  private start(tile: TerrainTile): void {
    const controller = new AbortController();
    this.pending.set(tile.id, controller);
    void Promise.resolve().then(() => this.options.load(tile, controller.signal)).then(resource => {
      if (this.closed || controller.signal.aborted || !this.wanted.has(tile.id)) resource.dispose();
      else this.resident.set(tile.id, resource);
    }, error => {
      if (!this.closed && !controller.signal.aborted && this.wanted.has(tile.id)) this.failed.set(tile.id, error);
    }).finally(() => { this.pending.delete(tile.id); });
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    for (const controller of this.pending.values()) controller.abort();
    for (const resource of this.resident.values()) resource.dispose();
    this.resident.clear();
    this.failed.clear();
    this.wanted.clear();
  }
}

/** Subtract in double precision before converting coordinates to GPU float32. */
export function terrainLocalPosition(world: readonly [number, number, number], origin: readonly [number, number, number]): [number, number, number] {
  return [world[0] - origin[0], world[1] - origin[1], world[2] - origin[2]];
}
