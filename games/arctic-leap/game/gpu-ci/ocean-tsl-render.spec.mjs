import { expect,test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir,writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

if(process.env.GPU_CI_BACKEND==='webgpu') test('AR-05 Three-owned spectral FFT drives a real ocean material without host handoff',async({browser},info)=>{
  const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
  const page=await browser.newPage(),errors=[],frames=[];
  let status,disposed;
  try {
    await server.listen();
    const address=server.httpServer?.address();
    if(!address||typeof address==='string') throw Error('No fixture TCP address');
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.goto('http://127.0.0.1:'+address.port+'/gpu-ci/fixtures/ocean-tsl-render.html');
    await page.waitForFunction(()=>window.oceanRenderStatus!==undefined,undefined,{timeout:90000});
    status=await page.evaluate(()=>window.oceanRenderStatus);
    expect(status.status,JSON.stringify(status)).toBe('ready');
    expect(status.actual).toBe('webgpu');
    expect(status.initial).toMatchObject({reservedBytes:98632,resourceCount:24,tslDispatches:0,uncapturedErrors:0});
    const draw=async(state,profile,time,name)=>{
      const r=await page.evaluate(({state,profile,time})=>window.drawOcean(state,profile,time),{state,profile,time});
      frames.push(r);
      expect(r.draws).toBeGreaterThan(0);
      expect(r.reservedBytes).toBe(98632);
      expect(r.errors).toBe(0);
      if(r.numerical) {
        expect(r.numerical.maxDftError,JSON.stringify(r)).toBeLessThan(time===0?1e-6:1e-5);
        expect(r.numerical.maxMapError,JSON.stringify(r)).toBeLessThan(2e-6);
        expect(r.numerical.maxImaginary).toBeLessThan(1e-6);
        expect(r.numerical.maxHeight).toBeGreaterThan(0);
        expect(r.numerical.maxHeight).toBeLessThan(r.numerical.bound);
      }
      if(name) await page.locator('#ocean-capture').screenshot({path:info.outputPath(name+'.png')});
      return r;
    };
    for(const profile of ['daylight','night']) {
      const analytic=await draw('analytic',profile,0,profile+'-analytic');
      const hashes=[];
      for(const state of ['calm','rough']) {
        const a=await draw(state,profile,0,profile+'-'+state+'-initial');
        const paused=await draw(state,profile,0);
        expect(paused.hash).toBe(a.hash);
        expect(paused.dispatches).toBe(0);
        const b=await draw(state,profile,3.75,profile+'-'+state+'-animated');
        expect(b.dispatches).toBe(12);
        expect(b.hash).not.toBe(a.hash);
        const c=await draw(state,profile,0);
        expect(c.dispatches).toBe(12);
        expect(c.hash).toBe(a.hash);
        expect(a.hash).not.toBe(analytic.hash);
        hashes.push(a.hash);
      }
      expect(hashes[0]).not.toBe(hashes[1]);
    }
    disposed=await page.evaluate(()=>window.oceanRenderDispose());
    expect(disposed).toMatchObject({phase:'disposed',reservedBytes:0,resourceCount:0});
    expect(errors).toEqual([]);
  } finally {
    const path=info.outputPath('ar05-tsl-spectral-render.json');
    await mkdir(dirname(path),{recursive:true});
    await writeFile(path,JSON.stringify({head:process.env.HEAD_SHA??null,requested:'webgpu',browser:browser.version(),
      environment:'software CI; isolated ocean material, not gameplay or physical GPU qualification',status,frames,disposed,errors},null,2));
    await page.close();
    await server.close();
  }
});
