import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { glacier } from '../src/sim/glacier';
import { ALONG, behind, stretches, WALL } from '../src/view/nature-front';

const file = readFileSync(new URL('../public/ice/glacier-front.glb', import.meta.url));
const front = async () => stretches((await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, '')).scene);

it('the broken front stands only inside ice that the rules know, never in the way', async () => {
  const { mass } = glacier(), sunk: number[][] = [];
  const within = (m: typeof mass, p: number[]) => { const cell = p.map((v, a) => { const l = m.lines[a]!; let c = -1; while (c + 1 < l.length && l[c + 1]! <= v) c++; return c; }) as [number, number, number]; return m.solid(...cell); };
  let corners = 0, lowest = Infinity;
  for (const g of await front()) { const p = g.attributes.position!; for (let n = 0; n < p.count; n++) { const at = [p.getX(n), p.getY(n), p.getZ(n)]; corners++; lowest = Math.min(lowest, at[2]!); if (Math.abs(at[0]!) < 61.9 && at[1]! > -7.9 && at[1]! < 21.9 && !within(mass, at)) sunk.push(at); } }
  expect(corners).toBeGreaterThan(20000); expect(sunk.slice(0, 5)).toEqual([]); expect(lowest).toBeGreaterThanOrEqual(WALL);
});

it('what the front hides is covered by it along the whole shore', async () => {
  const seen = new Set<number>(); for (const g of await front()) { const p = g.attributes.position!; for (let n = 0; n < p.count; n++) if (p.getY(n) > 8) seen.add(Math.round(p.getX(n) / 4)); }
  for (let x = ALONG[0] + 8; x < ALONG[1] - 8; x += 4) if (behind([x, 12, WALL])) expect(seen.has(Math.round(x / 4)), `no ice at x ${x}`).toBe(true);
  expect(behind([0, 2, WALL])).toBe(false); expect(behind([6, 9, WALL])).toBe(false); expect(behind([20, 9, WALL])).toBe(true);
});
