import { expect, type Browser, type TestInfo } from '@playwright/test';
import { mkdir, writeFile, join } from './visual-capture-io.mjs';
import { runVisualCapture } from './visual-capture';
import type { CaptureCase, CaptureSettings } from './visual-capture-contract';

/** Dedicated bounded qualification route, not a change to the ordinary Frost catalogue. */
export async function compareDaylightPreviews(browser: Browser, baseURL: string, info: TestInfo, settings: CaptureSettings, out: string) {
  const views = ['left', 'face', 'left'] as const;
  const cases: CaptureCase[] = views.map((view, i) => ({ id: 'preview-' + i, tick: 0, hud: false, diagnosticView: view }));
  await mkdir(out, { recursive: true });
  const run = (directory: string, config: CaptureSettings, selection: CaptureCase[]) =>
    runVisualCapture(browser, {settings:config, baseURL, outputDir:join(out,directory), cases:selection, tape:()=>[]});
  const freshStart = performance.now();
  const fresh: Awaited<ReturnType<typeof run>>[] = [];
  for (const item of cases) fresh.push(await run('fresh-' + item.id, {...settings, diagnosticView:item.diagnosticView},
    [{id:item.id,tick:0,hud:false}]));
  const freshMs = performance.now() - freshStart;
  const reusedStart = performance.now();
  const reused = await run('reused', {...settings, diagnosticView:'left', diagnosticPreviewBatch:true}, cases);
  const reusedMs = performance.now() - reusedStart;
  const matches = reused.captures.map((item, i) => {
    const baseline = fresh[i]!, other = baseline.captures[0]!;
    const binding = (frame: typeof item.frame) => frame.bearProvenance && {...frame.bearProvenance, readiness:null};
    return {id:item.id, samePixels:item.sha256===other.sha256, sameState:item.stateSha256===other.stateSha256,
      sameCamera:JSON.stringify(item.frame.camera)===JSON.stringify(other.frame.camera),
      sameModel:reused.assets.digest===baseline.assets.digest && !!binding(item.frame) && !!binding(other.frame) &&
        JSON.stringify(binding(item.frame))===JSON.stringify(binding(other.frame)),
      sameAnimation:JSON.stringify(item.frame.animation)===JSON.stringify(other.frame.animation),
      reusedSha256:item.sha256, freshSha256:other.sha256};
  });
  const report = {schema:1, freshMs, reusedMs, freshContexts:3, reusedContexts:1, matches};
  await writeFile(join(out,'preview-batch-comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
  await info.attach('preview-batch-comparison.json',{path:join(out,'preview-batch-comparison.json'),contentType:'application/json'});
  console.log('[vpt-preview-comparison] ' + JSON.stringify(report));
  expect(reused.previewBatch?.cameraRedraws).toBe(2);
  expect(matches).toHaveLength(3);
  expect(reused.captures[0]!.sha256).toBe(reused.captures[2]!.sha256);
  for(const match of matches) expect(match).toMatchObject({samePixels:true,sameState:true,sameCamera:true,sameModel:true,sameAnimation:true});
}
