import { describe, expect, it } from 'vitest';
import { TerrainResidency, terrainLocalPosition, type ResidentTile, type TerrainTile } from '../../land/terrain-residency.ts';

const roots: TerrainTile[] = [{ id: 'root', errorMetres: 8, children: [
  { id: 'west', errorMetres: 1 }, { id: 'east', errorMetres: 1 },
] }];
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
function fixture(maxTiles = 3, maxConcurrent = 2) {
  const requests = new Map<string, { resolve: (resource: ResidentTile<string>) => void; reject: (error: Error) => void; signal: AbortSignal }>();
  const disposed: string[] = [];
  const stream = new TerrainResidency({ roots, maxTiles, maxConcurrent, load: (tile, signal) =>
    new Promise<ResidentTile<string>>((resolve, reject) => requests.set(tile.id, { resolve, reject, signal })) });
  const finish = async (id: string) => {
    requests.get(id)!.resolve({ value: id, dispose: () => { disposed.push(id); } });
    await settle();
  };
  return { stream, requests, disposed, finish };
}
const near = (tile: TerrainTile) => tile.errorMetres * 10;
const far = () => 0;

describe('terrain residency', () => {
  it('retains the parent until all siblings arrive; switches without overlap', async () => {
    const { stream, finish, disposed } = fixture();
    expect(stream.update(near).missingRoots).toEqual(['root']);
    await settle();
    await finish('root');
    expect(stream.update(near).visible.map(x => x.value)).toEqual(['root']);
    await settle();
    await finish('west');
    expect(stream.update(near).visible.map(x => x.value)).toEqual(['root']);
    await finish('east');
    expect(stream.update(near).visible.map(x => x.value)).toEqual(['west', 'east']);
    expect(stream.update(far).visible.map(x => x.value)).toEqual(['root']);
    expect(disposed.sort()).toEqual(['east', 'west']);
    stream.dispose();
    expect(disposed.sort()).toEqual(['east', 'root', 'west']);
  });
  it('does not request a partial sibling group that cannot fit', async () => {
    const { stream, requests, finish } = fixture(2);
    expect(stream.update(near).pendingCount).toBe(1);
    await settle(); await finish('root');
    expect(stream.update(near).visible.map(x => x.value)).toEqual(['root']);
    expect([...requests.keys()]).toEqual(['root']);
    stream.dispose();
  });
  it('aborts obsolete requests and disposes resources returned after cancellation', async () => {
    const { stream, requests, finish, disposed } = fixture(3, 1);
    stream.update(near); await settle(); await finish('root');
    stream.update(near); await settle();
    expect(requests.has('east')).toBe(false);
    expect(stream.update(far).pendingCount).toBe(1);
    expect(requests.get('west')!.signal.aborted).toBe(true);
    await finish('west');
    expect(disposed).toEqual(['west']);
    expect(stream.update(far).pendingCount).toBe(0);
    stream.dispose();
  });
  it('reports load errors, retains coarse coverage and retries explicitly', async () => {
    const { stream, requests, finish } = fixture(3, 1);
    stream.update(near); await settle(); await finish('root');
    stream.update(near); await settle();
    requests.get('west')!.reject(new Error('bad hash')); await settle();
    const cover = stream.update(near);
    expect(cover.failures.get('west')).toBeInstanceOf(Error);
    expect(cover.visible.map(x => x.value)).toEqual(['root']);
    await settle(); await finish('east');
    stream.retryFailed(); stream.update(near); await settle(); await finish('west');
    expect(stream.update(near).visible.map(x => x.value)).toEqual(['west', 'east']);
    stream.dispose();
  });
  it('disposes late results after shutdown and allows repeated disposal', async () => {
    const { stream, finish, disposed } = fixture();
    stream.update(near); await settle();
    stream.dispose(); stream.dispose();
    await finish('root'); await finish('west');
    expect(disposed.sort()).toEqual(['root', 'west']);
    expect(() => stream.update(near)).toThrow('disposed');
  });
  it('rejects invalid hierarchy and budgets', () => {
    const load = async () => ({ value: '', dispose() {} });
    expect(() => new TerrainResidency({ roots, maxTiles: 0, maxConcurrent: 1, load })).toThrow();
    expect(() => new TerrainResidency({ roots: [...roots, ...roots], maxTiles: 3, maxConcurrent: 1, load })).toThrow();
  });
  it('subtracts the large world origin before float32 conversion', () => {
    const local = terrainLocalPosition([1e9 + 0.125, 12, -1e9 - 0.25], [1e9, 10, -1e9]);
    expect(Array.from(new Float32Array(local))).toEqual([0.125, 2, -0.25]);
  });
});
