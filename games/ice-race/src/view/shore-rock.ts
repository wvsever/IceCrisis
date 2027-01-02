/** Broken rock along the stony banks. The ground there is drawn in cells of more than a metre, too coarse for a rock face at the water, so this stands in front of it. */
import { Vector3, type BufferGeometry } from 'three';
import { hewn } from '../../../../arctic-engine/land/hewn.ts';
import { rockSurface } from '../../../../arctic-engine/land/rocks.ts';
import type { Course } from '../sim/track.ts';
import { smooth } from '../../../../arctic-engine/core/rolling.ts';
import { hash } from '../../../../arctic-engine/core/scatter.ts';
import { creased } from './cliffs.ts';

/** Where the beds begin and end, as a part of the height of the bank above the water. The first lies under water. */
const ROWS = [[-0.5, 0], [0.14, 0], [0.2, 1], [0.46, 1], [0.54, 2], [0.95, 2]] as const;
/** No rock comes further than this over the edge of the channel, metres, unless the ground does already. What a boat can hit is in the rules, and does not know this rock. */
const OVER = 0.4;

/** The look of this rock, for `iceMaterial`. */
export const BANK = { light: 0x7d7c7a, deep: 0x2c2d2f, glow: 0, rough: 0.6, snow: 0.7, geology: rockSurface, bands: 0.3 } as const;

/** Which of two large shapes a stone gets, or the small one with few triangles; `by` is a number from 0 to 1. */
export const kindOf = (size: number, by: number) => (size < 0.6 ? 2 : by < 0.5 ? 0 : 1);
/** A small stone that lies in the ground: eight broken faces with sharp edges, without its bottom. */
export function small(seed: number): BufferGeometry {
  const g = hewn(Array.from({ length: 8 }, (_, n) => { const a = n * 2.4 + hash(seed, n) * 0.5, y = 0.96 - n * 0.24 + hash(seed, n, 1) * 0.1, r = Math.sqrt(Math.max(0, 1 - y * y)); return [new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), 0.6 + hash(seed, n, 2) * 0.2] as const; }), 0);
  const p = g.attributes.position!, all = g.index!.array, kept: number[] = [], a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let n = 0; n < all.length; n += 3) { a.fromBufferAttribute(p, all[n]!); b.fromBufferAttribute(p, all[n + 1]!); c.fromBufferAttribute(p, all[n + 2]!); if (Math.max(a.y, b.y, c.y) > -0.3 && b.sub(a).cross(c.sub(a)).length() > 1e-4) kept.push(all[n]!, all[n + 1]!, all[n + 2]!); }
  g.setIndex(kept); return g;
}

/** `bare` says how stony the bank is, 0 to 1, on each side of the channel; below a half nothing stands. */
export function rockyShore({ LENGTH, pointAt, bank }: Course, bare: (s: number, side: number) => number, height: (x: number, z: number) => number): BufferGeometry {
  const at: number[] = [], index: number[] = [], wide = ROWS.length + 2;
  for (const side of [1, -1]) {
    let row = -1;
    for (let u = 0, joint = 0; u < LENGTH; joint++) {
      const long = Math.min(LENGTH - u, 0.6 + 1.9 * hash(joint, side, 51) ** 1.5), jut = hash(joint, side, 52), turned = (hash(joint, side, 53) - 0.5) * 0.9, low = hash(joint, side, 60) < 0.28 ? 0.35 + hash(joint, side, 61) * 0.35 : 0, tip = (hash(joint, side, 62) - 0.5) * 0.5;
      for (const f of [0.06, 0.5, 0.94]) {
        const s = u + long * f, much = smooth(0.5, 0.62, bare(s, side)); if (much <= 0) { row = -1; continue; }
        const edge = bank(s, side).edge, place = (off: number, aside = 0) => pointAt(s + aside, side * (edge + off)), lie = (off: number) => { const p = place(off); return height(p.x, p.z); };
        const land = lie(2.2), lot = at.length / 3; let off = -1.8, here = lie(off), last = -9;
        ROWS.forEach(([part, bed], k) => {
          // As far in as the ground reaches this height, and then out to the face of the block.
          const y = part < 0 ? part : part * (land + 0.1) * (1 - low * part) + (hash(joint, bed, 54) - 0.5) * 0.4 * part + (f - 0.5) * tip * part + (hash(lot, k, 63) - 0.5) * 0.12; while (here < Math.min(y, land - 0.15) && off < 2) here = lie(off += 0.2);
          const out = 0.28 + (jut * 0.3 + hash(joint, bed, 55 + side) * 0.5 + (f - 0.5) * turned) + (hash(lot, k, 56) - 0.5) * 0.26, face = Math.max(last, Math.min(off - 0.28, Math.max(off - out, -OVER))); last = face - 0.12;
          const p = place(face + (1 - much) * 1.2, (hash(lot, k, 57) - 0.5) * 0.3 * long * 0.5); at.push(p.x, y - (1 - much) * 0.6, p.z);
        });
        // The top slopes back into the ground.
        const brow = last + 0.5 + hash(joint, side, 58) * 0.5, a = place(brow), b = place(brow + 1.3); at.push(a.x, lie(brow) + (low ? 0.03 : 0.05 + hash(joint, side, 59) * 0.3) + (f - 0.5) * tip - (1 - much) * 0.6, a.z, b.x, lie(brow + 1.3) - 0.35, b.z);
        if (row >= 0) for (let j = 0; j < wide - 1; j++) { const c = row + j, d = lot + j; if (side < 0) index.push(c, d, c + 1, c + 1, d, d + 1); else index.push(c, c + 1, d, c + 1, d + 1, d); }
        row = lot;
      }
      u += long;
    }
  }
  return creased(at, index, 0.5);
}
