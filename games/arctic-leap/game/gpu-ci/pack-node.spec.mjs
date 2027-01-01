import { expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const requested = process.env.GPU_CI_BACKEND;
test('native pack ice retains near and far instance selection on actual backend', async ({page,browser},info) => {
  const outDir = await mkdtemp(join(tmpdir(),'arctic-pack-')); let server;
  try {
    await build({configFile:false, resolve: { dedupe: ['three'] },publicDir:false,base:'/',build:{outDir,target:'es2022',rollupOptions:{input:resolve('gpu-ci/fixtures/pack-node.html')}}});
    server = await preview({configFile:false,publicDir:false,base:'/',build:{outDir},preview:{host:'127.0.0.1',port:0,strictPort:true}});
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Fixture server has no TCP address');
    const origin = 'http://127.0.0.1:'+address.port, errors=[], external=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    page.on('request',r=>{const url=new URL(r.url());if(!['data:','blob:'].includes(url.protocol)&&url.origin!==origin)external.push(r.url());});
    await page.goto(origin+'/gpu-ci/fixtures/pack-node.html?backend='+requested);
    await page.waitForFunction(()=>window.packResult!==undefined);
    const status=await page.evaluate(()=>window.packResult);
    await info.attach('backend-status',{body:JSON.stringify(status),contentType:'application/json'});
    expect(status.status,status.reason).toBe('ready'); expect(status.actual).toBe(requested);
    const frames=[];
    for(const yaw of [0,Math.PI,0]){
      const frame=await page.evaluate(y=>window.drawPack(y),yaw);
      expect(frame.actual).toBe(requested); expect(frame.submitted).toBe(frame.selected.triangles);
      expect(frame.draws).toBeGreaterThan(0); expect(frame.triangles).toBeGreaterThanOrEqual(frame.submitted);
      expect(frame.distinctColors).toBeGreaterThan(1); frames.push(frame);
      await page.locator('canvas').screenshot({path:info.outputPath('pack-'+frames.length+'.png')});
    }
    expect(frames[0].selected.near).toBe(2); expect(frames[0].selected.far).toBe(1);
    expect(frames[1].selected.near).toBe(1); expect(frames[1].selected.far).toBe(0);
    expect(frames[0].digest).not.toBe(frames[1].digest); expect(frames[2]).toEqual(frames[0]);
    const nativeFrames = requested === 'webgpu' ? await page.evaluate(() => window.compareNativePack()) : [];
    if (requested === 'webgpu') {
      expect(nativeFrames).toHaveLength(6);
      for (const frame of nativeFrames) {
        expect(frame.foreground, JSON.stringify(frame)).toBeGreaterThan(0);
        // Allow minor raster/shader precision differences, not missing floes
        // or incorrect instance transforms/appearance. Record raw deltas.
        expect(frame.mismatch, JSON.stringify(frame)).toBeLessThan(320 * 180 * 0.001);
        expect(frame.meanDelta, JSON.stringify(frame)).toBeLessThan(0.1);
      }
      await page.locator('canvas').screenshot({path:info.outputPath('pack-native-indirect.png')});
    }
    const detailFrames=[];
    for (const strength of [0,1,1]) {
      const frame=await page.evaluate(s=>window.comparePackDetail(s),strength);
      expect(frame.actual).toBe(requested);
      expect(frame.submitted).toBe(frame.selected.triangles);
      detailFrames.push(frame);
      await page.locator('canvas').screenshot({path:info.outputPath('pack-detail-'+detailFrames.length+'.png')});
    }
    expect(detailFrames[0].selected).toEqual(detailFrames[1].selected);
    expect(detailFrames[0].digest).not.toBe(detailFrames[1].digest);
    expect(detailFrames[2]).toEqual(detailFrames[1]);
    await page.evaluate(()=>window.disposePack()); await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]); expect(external).toEqual([]);
    await info.attach('pack-node-evidence',{body:JSON.stringify({head:process.env.HEAD_SHA,requested,browser:browser.version(),frames,nativeFrames,detailFrames,errors,external},null,2),contentType:'application/json'});
  } finally {
    try{if(server)await new Promise((resolve,reject)=>server.httpServer.close(e=>e?reject(e):resolve()));}
    finally{await rm(outDir,{recursive:true,force:true});}
  }
});
