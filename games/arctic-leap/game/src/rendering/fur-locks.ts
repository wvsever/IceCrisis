import { BufferAttribute, type BufferGeometry } from 'three';
import type { Level } from './lod';

const CELL = 0.02;
const cellKey = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
const cellOf = (x: number, y: number, z: number) => cellKey(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL));

/**
 * Tells the shader how each corner of the loose locks lies in the coat, as the attribute `furLock`:
 * the way from root (0) to tip (1), and the height above the skin as a share of the height at which the hair stands there.
 */
export function measureLocks(locks: BufferGeometry, skin: BufferGeometry): void {
  if (locks.attributes.furLock) return;
  const { position: p, normal: n, uv1, uv2 } = skin.attributes, { position: q, uv } = locks.attributes, cells = new Map<number, number[]>();
  for (let i = 0; i < p!.count; i++) {
    const key = cellOf(p!.getX(i), p!.getY(i), p!.getZ(i)), cell = cells.get(key);
    if (cell) cell.push(i); else cells.set(key, [i]);
  }
  const measured = new Float32Array(q!.count * 2), ends = [0, 0], many = [0, 0];
  for (let i = 0; i < q!.count; i++) {
    const x = q!.getX(i), y = q!.getY(i), z = q!.getZ(i);
    let nearest = -1, best = Infinity;
    // A vertex in the first occupied ring need not be the closest: it may be on
    // the opposite side of the query cell. Search each ring only once and stop
    // early only if the unsearched space cannot contain a closer root.
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL);
    for (let reach = 0; reach <= 3; reach++) {
      for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (let c = -reach; c <= reach; c++) {
        if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== reach) continue;
        for (const k of cells.get(cellKey(cx + a, cy + b, cz + c)) ?? []) {
          const d = (p!.getX(k) - x) ** 2 + (p!.getY(k) - y) ** 2 + (p!.getZ(k) - z) ** 2;
          if (d < best || (d === best && k < nearest)) { best = d; nearest = k; }
        }
      }
      const outside = Math.max(0, Math.min(
        x - (cx - reach) * CELL, (cx + reach + 1) * CELL - x,
        y - (cy - reach) * CELL, (cy + reach + 1) * CELL - y,
        z - (cz - reach) * CELL, (cz + reach + 1) * CELL - z,
      ));
      if (best < outside * outside) break;
    }
    let height = 1;
    if (nearest >= 0) {
      const k = nearest, nx = n!.getX(k), ny = n!.getY(k), nz = n!.getZ(k), stand = Math.max(0.002, uv1!.getX(k) * nx + uv1!.getY(k) * ny + uv2!.getX(k) * nz);
      height = ((x - p!.getX(k)) * nx + (y - p!.getY(k)) * ny + (z - p!.getZ(k)) * nz) / stand;
    }
    const v = uv!.getY(i), end = v < 0.5 ? 0 : 1;
    ends[end]! += height;
    many[end]!++;
    measured.set([v, height], i * 2);
  }
  // Which way the picture runs along the lock differs between exports; the root is the end at the skin.
  if (ends[0]! / (many[0]! || 1) > ends[1]! / (many[1]! || 1)) for (let i = 0; i < measured.length; i += 2) measured[i] = 1 - measured[i]!;
  const attribute = new BufferAttribute(measured, 2);
  for (const geometry of new Set([locks, ...((locks.userData.levels as Level[] | undefined) ?? []).map((l) => l.geometry)])) geometry.setAttribute('furLock', attribute);
}
