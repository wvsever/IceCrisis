import { AR01_TEST, AR01_WITNESS, validAr01Receipt } from './ar01-receipt-contract.mjs';
import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

if (process.env.GPU_CI_BACKEND === 'webgpu') test(AR01_TEST, async ({ browser }, info) => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const page = await browser.newPage();
  const errors = [];
  let result;
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + address.port + '/gpu-ci/fixtures/native-compute.html');
    await page.waitForFunction(() => window.nativeComputeResult !== undefined, undefined, { timeout: 90000 });
    result = await page.evaluate(() => window.nativeComputeResult);
    expect(result.status, JSON.stringify(result)).toBe('executed');
    expect(result.actual).toBe('webgpu');
    expect(result.native).toEqual([17, 20, 23, 26]);
    expect(result.tsl).toEqual([7, 11, 15, 19]);
    expect(result.validation).toBeNull();
    expect(result.errors).toEqual([]);
    expect(errors).toEqual([]);
    expect(result.beforeRelease).toMatchObject({ reservedBytes: 76, peakReservedBytes: 76, submissions: 1, tslDispatches: 2, uncapturedErrors: 0 });
    expect(result.afterRelease).toMatchObject({ reservedBytes: 16, resourceCount: 1 });
    expect(result.afterLoss).toMatchObject({ phase: 'lost', reservedBytes: 0, resourceCount: 0 });
    expect(result.staleRejected).toBe(true);
    expect(result.replacementDevice).toBe(true);
    expect(result.replacement).toMatchObject({ phase: 'ready', reservedBytes: 0, resourceCount: 0 });
    expect(result.fallbackCompute).toBe(false);
    expect(result.schedule.value).toBe(159);
    expect(result.schedule.order).toEqual(['add','multiply']);
    expect(result.scheduleValidation).toBeNull();
    expect(result.schedule.afterRuns.submissions).toBe(3);
    expect(result.residentValidation).toBeNull();
    expect(result.resident.first.values).toEqual([2581,3245,3189,2589]);
    expect(result.resident.replay.values).toEqual(result.resident.first.values);
    expect(result.resident.alternate.values).toEqual([3221,2557,2613,3213]);
    expect(result.scheduleDisposed.reservedBytes).toBe(0);
    expect(result.beforeRelease.profiling.encoded).toMatchObject({ directDispatches: 1, indirectDispatches: 1 });
    expect(result.beforeRelease.profiling.workloads).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'native:gpu-generated indirect and copy', submissions: 1, cpuSubmission: expect.objectContaining({ samples: 1 }) }),
      expect.objectContaining({ label: 'tsl:tsl-affine', submissions: 2, cpuSubmission: expect.objectContaining({ samples: 2 }) }),
      expect.objectContaining({ label: 'compile:initialize', compilations: 1, shaderDiagnostics: expect.objectContaining({ samples: 1 }), pipelineCreation: expect.objectContaining({ samples: 1 }) }),
    ]));
    expect(result.storageTextureValidation).toBeNull();
    expect(result.storageTexture).toEqual({values:[30,33,36,39],order:['store','sample'],
      textureBytes:16,textures:1,allocatedDelta:48,submissions:2,releasedDelta:0,remainingTextures:0,
      pool:{reused:true,values:[30,33,36,39],submissions:2,reservedDelta:16,trimmedDelta:0,
        report:{idleTextures:1,idleBytes:16,activeTextures:0,hits:1,misses:1,evictions:0}}});
    expect(result.profileValidation).toBeNull();
    expect(result.profileAfter).toMatchObject({ reservedBytes: 4, resourceCount: 1, submissions: 1,
      profiling: { encoded: { directDispatches: 1, indirectDispatches: 0 } } });
    if (result.profileTimestampSupported) {
      expect(['available', 'discarded']).toContain(result.profileProbe.status);
      if (result.profileProbe.status === 'available') expect(result.profileProbe.elapsedMs).toBeGreaterThan(0);
      else expect(result.profileProbe.elapsedMs).toBeNull();
    } else expect(result.profileProbe).toEqual({ status: 'unsupported', elapsedMs: null });
    expect(result.draw.order).toEqual(['initialize','draw','zero','draw-empty']);
    expect(result.draw.direct).toEqual([255,0,0,255]);
    expect(result.draw.indexed).toEqual([255,0,0,255]);
    expect(result.draw.zeroInstances).toEqual([0,0,0,255]);
    expect(result.afterDraw).toMatchObject({ reservedBytes:16, resourceCount:1, submissions:5 });
    if (process.env.HEAD_SHA) expect(validAr01Receipt({head:process.env.HEAD_SHA,requested:'webgpu',browser:browser.version(),result,errors},process.env.HEAD_SHA,'webgpu')).toBe(true);
  } finally {
    const path = info.outputPath('ar01-native-compute.json');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested: 'webgpu',
      browser: browser.version(), environment: 'software CI; native pass and isolated probe timestamps where available, CPU submission separately, logical reservations not VRAM or hardware performance', result, errors }, null, 2));
    await info.attach(AR01_WITNESS, { path, contentType: 'application/json' });
    await page.close();
    await server.close();
  }
});
