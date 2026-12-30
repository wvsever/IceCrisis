/** Animation-only wall-clock observability. This reporter never controls the
 * simulated clock, rendering quality, capture schedule or PNG acquisition.
 * API step timings overlap when nested; they are not exclusive phase totals. */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function stepBucket(title) {
  // Playwright public API step titles only: do not log arbitrary argument
  // contents or selectors. Keep stable categories across browser versions.
  const key = String(title).trim().toLowerCase();
  if (/^(page|locator|elementhandle)\.screenshot\b/.test(key)) return 'screenshot';
  if (/^(page|frame|jshandle|elementhandle)\.(evaluate|evaluatehandle)\b/.test(key)) return 'evaluate';
  if (/^(page|frame)\.waitforfunction\b/.test(key)) return 'wait-for-function';
  if (/^(page|frame)\.goto\b/.test(key)) return 'navigation';
  if (/^(browser|browsercontext)\.(newcontext|newpage|close)\b/.test(key)) return 'browser-lifecycle';
  if (/^apirequestcontext\./.test(key)) return 'http';
  return 'other-api';
}

export function recordApiStep(buckets, step) {
  if (step.category !== 'pw:api') return;
  const name = stepBucket(step.title);
  const duration = Number(step.duration);
  if (!Number.isFinite(duration) || duration < 0) return;
  const bucket = buckets[name] ??= { count: 0, totalMs: 0, maxMs: 0, failed: 0 };
  bucket.count++;
  bucket.totalMs += duration;
  bucket.maxMs = Math.max(bucket.maxMs, duration);
  if (step.error) bucket.failed++;
}

export default class AnimationTimingReporter {
  constructor(options = {}) {
    this.outputDir = options.outputDir ?? 'test-results/visual-animation';
    this.traceProfile = options.traceProfile ?? 'unknown';
    this.pending = new Map();
    this.tests = [];
  }
  onTestBegin(_test, result) {
    this.pending.set(result, Object.create(null));
  }
  onStepEnd(_test, result, step) {
    const buckets = this.pending.get(result);
    if (buckets) recordApiStep(buckets, step);
  }
  onTestEnd(test, result) {
    const buckets = this.pending.get(result) ?? Object.create(null);
    this.pending.delete(result);
    const item = { test: test.title, retry: result.retry, status: result.status,
      durationMs: result.duration, apiSteps: buckets };
    this.tests.push(item);
    const screenshot = buckets.screenshot;
    const evaluate = buckets.evaluate;
    console.log('[animation timing] ' + JSON.stringify({
      test: item.test, status: item.status, durationMs: item.durationMs,
      screenshotCount: screenshot?.count ?? 0, screenshotApiMs: screenshot?.totalMs ?? 0,
      evaluateCount: evaluate?.count ?? 0, evaluateApiMs: evaluate?.totalMs ?? 0,
      traceProfile: this.traceProfile,
    }));
  }
  async onEnd(result) {
    const report = { schema: 1, status: result.status, traceProfile: this.traceProfile,
      backend: process.env.GPU_CI_BACKEND ?? null, animationProfile: process.env.VPT_ANIMATION_PROFILE ?? 'full',
      expectedHead: process.env.HEAD_SHA ?? null, tests: this.tests,
      limitations: ['Wall-clock Playwright API durations; nested calls may overlap.',
        'Evaluate includes replay, readback and other browser operations; not isolated GPU timing.',
        'Not a frame-rate benchmark, image-equivalence check or speedup claim.'] };
    // Report even on test timeout. stdout summaries survive if report writing
    // fails; keep failure transparent without overriding test status.
    try {
      await mkdir(this.outputDir, { recursive: true });
      await writeFile(join(this.outputDir, 'animation-timing.json'), JSON.stringify(report,null,2)+'\n', { flag:'wx' });
    } catch (error) {
      console.error('[animation timing] cannot write report: ' + String(error));
    }
  }
}
