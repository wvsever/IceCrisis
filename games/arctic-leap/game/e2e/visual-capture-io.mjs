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

/** Keep at most one successful immutable selection receipt in this worker.
 * No GLB, levels, build bytes, browser state or failed resolution is cached.
 * Each capture still independently inventories its local build before and after
 * execution, validates the stage manifest, and hashes actual served responses.
 * Only the Git-backed immutable selection lookup is shared. */
export function createCaptureStageResolver(resolve) {
  let cached;
  return async (stage, selectionCommit, gameCommit) => {
    if (!['DEV', 'TST'].includes(stage) ||
        ![selectionCommit, gameCommit].every(id => typeof id === 'string' && /^[a-f0-9]{40}$/.test(id)))
      throw Error('Capture stage resolution requires exact immutable selection and game commits');
    const key = JSON.stringify([stage, selectionCommit, gameCommit]);
    if (cached?.key === key) return structuredClone(cached.receipt);
    // Drop a different key before invoking the resolver; a failed replacement
    // must not retain an older entry. Never cache a pending or failed promise.
    cached = undefined;
    const receipt = structuredClone(await resolve(stage, selectionCommit, gameCommit));
    cached = { key, receipt };
    return structuredClone(receipt);
  };
}

/** Independently resolve immutable Factory selection, rather than trusting the build claim. */
export const resolveCaptureStage = createCaptureStageResolver(async (stage, selectionCommit, gameCommit) => {
  const { selectStaticBear } = await import('../static-bear.mjs');
  const { default: factory } = await import('../../../../3d-factory/polar_bear_stages.cjs');
  const { fileURLToPath } = await import('node:url');
  const repo = fileURLToPath(new URL('../../../../', import.meta.url));
  return selectStaticBear({ stage, commit: selectionCommit, gameCommit, read: factory.gitReader(repo) }).receipt;
});

/** Node worker only; maxRSS is the lifetime high-water mark, not a browser or session peak. */
export function captureWorkerResources() {
  const { maxRSS, userCPUTime, systemCPUTime } = process.resourceUsage();
  return { rssBytes: process.memoryUsage.rss(), lifetimePeakRssBytes: maxRSS * 1024,
    userCpuMicros: userCPUTime, systemCpuMicros: systemCPUTime };
}
