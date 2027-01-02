import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { nativeWebGPU } from './native-webgpu';

test.use(nativeWebGPU);

test('AR-09 rigid motion reprojects actual native depth attachment',async({page},info)=>{
  const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
  try {
    await server.listen();
    const address=server.httpServer?.address();
    if(!address || typeof address==='string') throw Error('Missing AR-09 fixture address');
    const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+address.port+'/e2e/fixtures/ar09-rigid-depth.html');
    await page.waitForFunction(()=> 'rigidDepthWitness' in window);
    const result=await page.evaluate(async()=>{
      const w=window as unknown as {rigidDepthWitness():Promise<{status:string;actual?:string;reason?:string;
        results?:{lookup:number[];motionDepth:number[]}[];resetRejected?:boolean;samples?:number;
        generated?:{shaders:{language:string;stage:string;error:string|null}[]}}>};
      return w.rigidDepthWitness();
    });
    await info.attach('ar09-rigid-depth-witness',{body:JSON.stringify(result,null,2),contentType:'application/json'});
    const runner=globalThis as typeof globalThis & {process:{env:Record<string,string|undefined>}};
    if(result.status==='unsupported' && runner.process.env.GPU_CI_BACKEND!=='webgpu') test.skip(true,result.reason);
    expect(result.status).toBe('rendered');
    expect(result.actual).toBe('webgpu');
    expect(result.samples).toBe(0);
    expect(result.resetRejected).toBe(true);
    // Independent analytic expectations: near=1, far=5, surface distance=3
    // => native depth 0.5. Rigid world delta 0.5 in a 2-unit-wide viewport
    // => current-minus-previous UV velocity 0.25. Clear pixels have depth 1.
    const expected=[
      {lookup:[9/32,17/32,1],motionDepth:[0.625,0.5,0.5]},
      {lookup:[0,0,0],motionDepth:[0.5,0.5,1]},
    ];
    expect(result.results).toHaveLength(expected.length);
    for(const [i,e] of expected.entries()) {
      for(const field of ['lookup','motionDepth'] as const) {
        const observed=result.results![i]![field];
        expect(observed).toHaveLength(4);
        for(let c=0;c<3;c++) expect(Math.abs(observed[c]!-255*e[field][c]!)).toBeLessThanOrEqual(2);
        expect(observed[3]).toBe(255);
      }
    }
    expect(result.generated?.shaders.some(s=>s.language==='wgsl' && s.stage.includes('fragment') && s.error===null)).toBe(true);
    expect(errors).toEqual([]);
  } finally {await server.close();}
});
