import { BufferAttribute, type BufferGeometry } from 'three';
import type { Level } from './lod';

const CELL = 0.02;
const cellOf = (x: number, y: number, z: number) => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;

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
    // Hair can stand further off the skin than one cell.
    for (let reach = 1; reach <= 3 && nearest < 0; reach++) for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) for (let c = -reach; c <= reach; c++) {
      for (const k of cells.get(cellOf(x + a * CELL, y + b * CELL, z + c * CELL)) ?? []) {
        const d = (p!.getX(k) - x) ** 2 + (p!.getY(k) - y) ** 2 + (p!.getZ(k) - z) ** 2;
        if (d < best) { best = d; nearest = k; }
      }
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
