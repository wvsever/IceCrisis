import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

if (process.env.GPU_CI_BACKEND === 'webgpu') test('AR-05 native spectral evolution and two-axis inverse FFT match an independent DFT', async ({ browser },info) => {
  const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
  const page=await browser.newPage(), errors=[];
  let result;
  try {
    await server.listen();
    const address=server.httpServer?.address();
    if(!address||typeof address==='string') throw Error('No fixture TCP address');
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+address.port+'/gpu-ci/fixtures/ocean-fft.html');
    await page.waitForFunction(()=>window.oceanFftResult!==undefined,undefined,{timeout:90000});
    result=await page.evaluate(()=>window.oceanFftResult);
    expect(result.status,JSON.stringify(result)).toBe('executed');
    expect(result.actual).toBe('webgpu');
    expect(result.validation).toBeNull();
    expect(result.errors).toEqual([]);
    expect(errors).toEqual([]);
    expect(result.cases).toHaveLength(6);
    for (const c of result.cases) {
      expect(c.maxHeight).toBeGreaterThan(0);
      expect(c.maxHeight).toBeLessThan(c.bound);
      expect(c.maxImaginary).toBeLessThan(1e-6);
      const context=JSON.stringify(c);
      // FFT alone retains the original micrometre gate. Animated evolution
      // includes native WGSL f32 trig; 10 micrometres is an explicit absolute
      // prototype error budget, not permission to hide transform regressions.
      expect(c.samples,context).toHaveLength(6);
      expect(c.maxFftError,context).toBeLessThan(1e-6);
      expect(c.maxEvolutionError,context).toBeLessThan(c.t===0 ? 1e-6 : 1e-5);
      expect(c.maxError,context).toBeLessThan(c.t===0 ? 1e-6 : 1e-5);
      expect(Math.abs(c.mean)).toBeLessThan(1e-6);
      expect(c.surface.texels,context).toBe(1024);
      expect(c.surface.maxNormalError,context).toBeLessThan(2e-6);
      expect(c.surface.maxUnitError,context).toBeLessThan(2e-6);
      expect(c.surface.maxMapHeightError,context).toBe(0);
      expect(c.surface.minNormalY,context).toBeGreaterThan(0);
    }
    for (let i=0;i<6;i+=3) {
      expect(result.cases[i+1].maxReplayDelta).toBeGreaterThan(1e-5);
      expect(result.cases[i+2].maxReplayDelta).toBe(0);
      expect(result.cases[i+1].surface.maxMapReplayDelta).toBeGreaterThan(1e-5);
      expect(result.cases[i+2].surface.maxMapReplayDelta).toBe(0);
    }
    expect(result.beforeRelease).toMatchObject({reservedBytes:81936,peakReservedBytes:81936,resourceCount:6,submissions:6,uncapturedErrors:0});
    expect(result.afterRelease).toMatchObject({reservedBytes:0,resourceCount:0});
  } finally {
    const path=info.outputPath('ar05-ocean-fft.json');
    await mkdir(dirname(path),{recursive:true});
    await writeFile(path,JSON.stringify({head:process.env.HEAD_SHA??null,requested:'webgpu',browser:browser.version(),
      environment:'software CI; logical buffer reservations and CPU submission only, not GPU timings or VRAM',result,errors},null,2));
    await page.close();
    await server.close();
  }
});
