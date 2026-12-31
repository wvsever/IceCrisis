import type { Course } from '../src/simulation/course';
import type { CaptureSettings, CaptureCase } from './visual-capture-contract';
import { divergence, requireGameplayBackend } from './replay-contract';
import { verifyCaptureReplayWitness, type CaptureReplayWitness, type ReplayCaptureCheckpoint } from './capture-replay-witness';
import { requireExactHead } from './runtime-evidence.mjs';

export interface MatchedReplayReceipt {
  status: string;
  checkout: string;
  commit: string;
  settings: CaptureSettings;
  browser: string;
  userAgent: string;
  host: { platform: string; architecture: string };
  stageManifestSha256: string;
  courseProfile: string;
  build: { status: string; commit: string; digest: string; lockfileSha256: string };
  assets: { digest: string };
  courseSha256: string;
  tapeSha256: string;
  replayWitness: CaptureReplayWitness;
  captures: readonly (ReplayCaptureCheckpoint & CaptureCase & {
    frame: ReplayCaptureCheckpoint['frame'] & {
      context: string; graphics: { backend: string; phase: string; gpuFailure?: unknown; lastDeviceLoss?: unknown };
    };
  })[];
}

const hex = (value: string) => /^[a-f0-9]{64}$/.test(value);
function equal(a: unknown, b: unknown, path: string) {
  const mismatch = divergence(a, b, path, 0);
  if (mismatch) throw Error('Matched replay mismatch: ' + mismatch);
}
function casesOf(cases: readonly CaptureCase[]) {
  return cases.map(({ id, tick, hud, diagnosticView }) => ({ id, tick, hud, ...(diagnosticView ? { diagnosticView } : {}) }));
}

/** Compare one complete independently requested case inventory, on the same
 * build, seed, model, browser and capture configuration, changing only backend.
 * Regenerate the course at expectedHead with a matching Node runtime before
 * calling; do not supply a course read from either archived receipt.
 * This is recorded simulation consistency, not artifact/device authentication.
 */
export function compareMatchedCaptureReplays(expectedHead: string, independentlyGenerated: Course,
    expectedCases: readonly CaptureCase[], webgl: MatchedReplayReceipt, webgpu: MatchedReplayReceipt) {
  if (!expectedCases.length || expectedCases.length > 64 ||
      new Set(expectedCases.map(c => c.id)).size !== expectedCases.length)
    throw Error('Missing or duplicate independent capture cases');
  for (const [receipt, backend] of [[webgl, 'webgl2'], [webgpu, 'webgpu']] as const) {
    if (receipt.status !== 'captured' || receipt.settings.backend !== backend)
      throw Error('Missing successful requested backend capture: ' + backend);
    requireExactHead(expectedHead, receipt.checkout);
    requireExactHead(expectedHead, receipt.commit);
    requireExactHead(expectedHead, receipt.build.commit);
    if (receipt.build.status !== 'hashed-static-build' ||
        ![receipt.build.digest, receipt.build.lockfileSha256, receipt.assets.digest,
          receipt.stageManifestSha256, receipt.settings.model.sha256, receipt.settings.model.revision].every(hex))
      throw Error('Missing matched replay build or model binding');
    if (!receipt.browser || !receipt.userAgent || !receipt.host.platform || !receipt.host.architecture)
      throw Error('Missing matched replay environment');
    equal(casesOf(receipt.captures), casesOf(expectedCases), 'case inventory');
    for (const capture of receipt.captures) {
      const { graphics, context } = capture.frame;
      requireGameplayBackend(backend, graphics.backend, context, graphics.phase);
      if (graphics.gpuFailure || graphics.lastDeviceLoss) throw Error('Failed or lost capture backend');
    }
    verifyCaptureReplayWitness(receipt.settings.seed, independentlyGenerated, receipt.replayWitness, receipt);
    equal(receipt.courseProfile, receipt.replayWitness.profile, 'course profile');
  }
  const { backend: glBackend, ...glSettings } = webgl.settings;
  const { backend: gpuBackend, ...gpuSettings } = webgpu.settings;
  equal(glSettings, gpuSettings, 'settings');
  for (const key of ['browser', 'userAgent', 'host', 'stageManifestSha256', 'courseProfile', 'courseSha256', 'tapeSha256'] as const)
    equal(webgl[key], webgpu[key], key);
  for (const key of ['digest', 'lockfileSha256'] as const) equal(webgl.build[key], webgpu.build[key], 'build.' + key);
  equal(webgl.assets.digest, webgpu.assets.digest, 'assets.digest');
  equal(webgl.replayWitness, webgpu.replayWitness, 'replayWitness');
  for (let i = 0; i < expectedCases.length; i++)
    equal(webgl.captures[i]!.frame.state, webgpu.captures[i]!.frame.state, 'checkpoint.' + expectedCases[i]!.id);
  return { schema: 1, disposition: 'matching-recorded-capture-replays', checkout: expectedHead,
    buildDigest: webgl.build.digest, seed: webgl.settings.seed, backends: [glBackend, gpuBackend],
    cases: casesOf(expectedCases), ticks: webgl.replayWitness.tape.length,
    limitations: ['Recorded simulation consistency only; verify original artifacts and trusted run provenance separately',
      'Not visual parity, full catalogue coverage, physical GPU qualification or artistic acceptance'] };
}
