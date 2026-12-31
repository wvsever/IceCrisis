import { afterEach, expect, it, vi } from 'vitest';
import { readBytes } from '../../assets/models.ts';

afterEach(() => { vi.unstubAllGlobals(); });
const answer = (response: Response) => vi.stubGlobal('fetch', async () => response);

it('joins the parts in order and tells the size of each', async () => {
  answer(new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1, 2, 3])); c.enqueue(new Uint8Array([4])); c.enqueue(new Uint8Array([5, 6])); c.close(); } })));
  const sizes: number[] = []; expect([...new Uint8Array(await readBytes('models/a.glb', (n) => sizes.push(n)))]).toEqual([1, 2, 3, 4, 5, 6]); expect(sizes).toEqual([3, 1, 2]);
});
it('names a file that is not there', async () => {
  answer(new Response('', { status: 404 })); await expect(readBytes('models/a.glb')).rejects.toThrow('models/a.glb: 404');
});
