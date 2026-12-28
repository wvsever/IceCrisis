import { writeFile } from 'node:fs/promises';

/** Node-side Playwright helper: write the report and bind it to the CI environment. */
export async function writeRuntimeEvidence(path, evidence) {
  await writeFile(path, JSON.stringify({
    ...evidence,
    commit: process.env.HEAD_SHA ?? null,
    host: { platform: process.platform, architecture: process.arch },
  }, null, 2), 'utf8');
}
