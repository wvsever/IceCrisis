/** Node-only operations for opt-in Playwright captures. Keep the game TS
 * configuration browser-oriented, as with runtime-evidence.mjs. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

export { mkdir, readFile, writeFile, join };
export const environment = process.env;
export function checkoutHead() {
  return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

/** Independently resolve immutable Factory selection, rather than trusting the build claim. */
export async function resolveCaptureStage(stage, selectionCommit, gameCommit) {
  const { selectStaticBear } = await import('../static-bear.mjs');
  const { default: factory } = await import('../../../../3d-factory/polar_bear_stages.cjs');
  const { fileURLToPath } = await import('node:url');
  const repo = fileURLToPath(new URL('../../../../', import.meta.url));
  return selectStaticBear({ stage, commit: selectionCommit, gameCommit, read: factory.gitReader(repo) }).receipt;
}

/** Node worker only; maxRSS is the lifetime high-water mark, not a browser or session peak. */
export function captureWorkerResources() {
  const { maxRSS, userCPUTime, systemCPUTime } = process.resourceUsage();
  return { rssBytes: process.memoryUsage.rss(), lifetimePeakRssBytes: maxRSS * 1024,
    userCpuMicros: userCPUTime, systemCpuMicros: systemCPUTime };
}
