import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { nativeWebGPU } from './native-webgpu';

test.use(nativeWebGPU);

test('PRG-13 raster motion and reactive coverage execute on native WebGPU',async({page},info)=>{
  const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
  try {
    await server.listen();
    const address=server.httpServer?.address();
    if(!address || typeof address==='string') throw Error('Missing fixture address');
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+address.port+'/e2e/fixtures/ar09-raster-motion.html');
    await page.waitForFunction(()=> 'rasterMotionWitness' in window);
    const result=await page.evaluate(async()=>{
      const w=window as unknown as {rasterMotionWitness():Promise<{status:string;actual:string;results:{motion:number[];coverage:number[]}[];errors:string[]}>};
      return w.rasterMotionWitness();
    });
    await info.attach('prg13-raster-motion-witness',{body:JSON.stringify(result,null,2),contentType:'application/json'});
    expect(result.actual).toBe('webgpu');
    expect(result.status).toBe('rendered');
    // Orthographic world delta .5 over a 2-unit-wide viewport = .25 UV.
    // Previous deformation +.125 reduces the delta to .375 => .1875 UV.
    const expected=[
      {motion:[0.625,0.5,0.75],coverage:[1,0.25,1]},
      {motion:[0.59375,0.5,0.75],coverage:[1,0.25,1]},
      {motion:[0.625,0.5,0.75],coverage:[1,0.25,0]},
      {motion:[0.5,0.5,0],coverage:[0,1,0]},
    ];
    expect(result.results).toHaveLength(expected.length);
    for(const [i,e] of expected.entries()) for(const field of ['motion','coverage'] as const){
      const sample=result.results[i]![field];
      expect(sample).toHaveLength(4);
      for(let k=0;k<3;k++) expect(Math.abs(sample[k]!-255*e[field][k]!)).toBeLessThanOrEqual(2);
      expect(sample[3]).toBe(255);
    }
    expect(result.errors).toEqual([]);
    expect(errors).toEqual([]);
  } finally {await server.close();}
});
