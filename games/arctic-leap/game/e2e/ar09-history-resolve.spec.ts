import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { nativeWebGPU } from './native-webgpu';

test.use(nativeWebGPU);

test('PRG-13 history resolve computes HDR clipping and rejection on actual native WebGPU', async ({page}) => {
  const server = await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Missing fixture address');
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:'+address.port+'/e2e/fixtures/ar09-history-resolve.html');
    await page.waitForFunction(() => 'historyWitness' in window);
    const cases = [
      {depth:10.1,valid:1,match:1,reactive:0,colour:[1.2,4.8,9.6],weight:0.8},
      {depth:9.5,valid:1,match:1,reactive:0,colour:[2,4,8],weight:0},
      {depth:10.5,valid:1,match:1,reactive:0,colour:[2,4,8],weight:0},
      {depth:10,valid:0,match:1,reactive:0,colour:[2,4,8],weight:0},
      {depth:10,valid:1,match:0,reactive:0,colour:[2,4,8],weight:0},
      {depth:10,valid:1,match:1,reactive:0.5,colour:[1.6,4.4,8.8],weight:0.4},
      {depth:10,valid:1,match:1,reactive:1,colour:[2,4,8],weight:0},
    ];
    const observed = await page.evaluate(async inputs => {
      const w = window as unknown as { historyWitness(c:unknown):Promise<{actual:string;results:{colour:number[];weight:number[]}[];errors:string[]}> };
      return w.historyWitness(inputs);
    }, cases.map(({depth,valid,match,reactive}) => ({depth,valid,match,reactive})));
    expect(observed.actual).toBe('webgpu');
    expect(observed.results).toHaveLength(cases.length);
    for (const [i,c] of cases.entries()) {
      const sample = observed.results[i]!;
      for (let k=0;k<3;k++) {
        expect(Math.abs(sample.colour[k]!-c.colour[k]!/16*255)).toBeLessThanOrEqual(2);
        expect(Math.abs(sample.weight[k]!-c.weight*255)).toBeLessThanOrEqual(2);
      }
    }
    expect(observed.errors).toEqual([]);
    expect(errors).toEqual([]);
  } finally { await server.close(); }
});
