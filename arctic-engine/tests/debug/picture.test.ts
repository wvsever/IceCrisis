import { describe, expect, it } from 'vitest';
import { faults, look } from '../../debug/picture.ts';

const width = 160, height = 90, asked = { width, height, backend: 'webgpu' };
const paint = (colour: (x: number, y: number) => [number, number, number]) => { const data = new Uint8ClampedArray(width * height * 4); for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...colour(x, y), 255], (y * width + x) * 4); return { data, width, height }; };
const judge = (picture: ReturnType<typeof paint>, backend: string | null = 'webgpu', wanted = asked) => faults({ ...look(picture), width, height, backend }, wanted);
/** Something different at every point, the same each time. */
const scene = (x: number, y: number): [number, number, number] => [(x * 37 + y * 91) % 256, (x * 13 + y * 7) % 256, (x + y * 3) % 256];

describe('a captured picture', () => {
  it('passes when it shows a scene', () => { expect(judge(paint(scene))).toEqual([]); });
  it('fails when it is black, or any one colour', () => { for (const c of [[0, 0, 0], [255, 255, 255], [90, 140, 180]] as const) expect(judge(paint(() => [...c]))).toHaveLength(3); });
  it('fails when only the signs over a black canvas are there', () => { expect(judge(paint((x, y) => y < 12 ? scene(x, y) : [0, 0, 0])).join()).toMatch(/one colour.*fields/); });
  it('fails when it is only a sky that gets lighter', () => { expect(judge(paint((_, y) => [y, y * 2, 200]))).not.toEqual([]); });
  it('fails for another size or backend', () => {
    expect(judge(paint(scene), 'webgpu', { ...asked, width: 1280 }).join()).toMatch(/160x90, asked 1280x90/);
    expect(judge(paint(scene), 'webgl2').join()).toMatch(/webgl2, asked webgpu/); expect(judge(paint(scene), null)).toHaveLength(1);
  });
  it('can be handed to a page', () => { const alone = new Function(`return (${look.toString()})`)() as typeof look; expect(alone(paint(scene))).toEqual(look(paint(scene))); });
});
