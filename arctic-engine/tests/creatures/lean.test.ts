import { BufferAttribute } from 'three';
import { describe, expect, it } from 'vitest';
import { keptLean } from '../../creatures/lean.ts';

/** A flat strip of skin, seen from above, from `z` 0 to 0.14 at a height `y`, with hair that lies along z and is `long` at each z. */
function strip(y: number, long: (z: number) => number) {
  const rows = 15, at: number[] = [], up: number[] = [], hair: number[] = [], index: number[] = [];
  for (let r = 0; r < rows; r++) for (const x of [0, 0.01]) { const z = r * 0.01; at.push(x, y, z); up.push(0, 1, 0); hair.push(0, long(z) * 0.4, long(z) * 0.9); }
  for (let r = 0; r + 1 < rows; r++) { const a = r * 2; index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const position = new BufferAttribute(new Float32Array(at), 3), normal = new BufferAttribute(new Float32Array(up), 3);
  return { at, hair, kept: keptLean(position, normal, hair, index) };
}
/** Where the tips of the outermost layer end, row by row. */
const tips = ({ at, hair, kept }: ReturnType<typeof strip>, keep = true) => Array.from({ length: 15 }, (_, r) => at[r * 6 + 2]! + hair[r * 6 + 2]! * 1.25 * (keep ? kept[r * 2]! : 1));
const ordered = (z: number[]) => z.every((v, n) => !n || v > z[n - 1]!), cliff = (z: number) => (z < 0.05 ? 0.05 : z > 0.08 ? 0.012 : 0.05 - ((z - 0.05) / 0.03) * 0.038);

describe('hair that lies over shorter hair', () => {
  it('leans less, so that its layers do not fold over themselves', () => { const s = strip(0.1, cliff); expect(ordered(tips(s, false))).toBe(false); expect(ordered(tips(s))).toBe(true); });
  it('is left alone where nothing folds, and higher on the body', () => { expect([...strip(0.1, () => 0.05).kept].every((k) => k === 1)).toBe(true); expect([...strip(0.4, cliff).kept].every((k) => k === 1)).toBe(true); });
});
