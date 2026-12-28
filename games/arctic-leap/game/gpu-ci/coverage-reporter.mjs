import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

/** Report actual execution outcomes, including tests which never ran. A green
 * capability suite must not conceal skipped mandatory probes. */
export default class CoverageReporter {
  constructor(options = {}) { this.kind = options.suite ?? 'capability'; }
  onBegin(_config, suite) { this.suite = suite; }
  onEnd(result) {
    const tests = (this.suite?.allTests() ?? []).map(test => ({
      name: test.titlePath().join(' > '),
      outcome: test.outcome(),
      attempts: test.results.map(attempt => ({
        status: attempt.status,
        annotations: attempt.annotations ?? test.annotations,
        witnesses: attempt.attachments.filter(a => a.contentType === 'application/json' && a.body).map(a => ({
          name: a.name, body: a.body.toString('utf8'),
        })),
      })),
      annotations: test.annotations,
    }));
    // Explicit fixture inventory: accidental removal, filtering or skipped
    // backend cases must not produce a successful strict fixture lane.
    const expected = this.kind === 'tsl-fixtures' ? [
      ['shader-foundation.spec.ts', 'GPU-02 shared TSL graph on actual webgl2', 'shader-backend-witness'],
      ['shader-foundation.spec.ts', 'GPU-02 shared TSL graph on actual webgpu', 'shader-backend-witness'],
      ['fur-node-skin.spec.ts', 'synthetic node base coat: webgl', 'backend-status'],
      ['fur-node-skin.spec.ts', 'synthetic node base coat: webgpu', 'backend-status'],
    ] : [];
    const missing = expected.filter(([file, title, witness]) => !tests.some(test =>
      test.name.includes(file) && test.name.endsWith(' > ' + title) &&
      test.attempts.some(attempt => attempt.witnesses.some(a => a.name === witness))));
    const incomplete = missing.length > 0 || tests.length === 0 || tests.some(test =>
      test.outcome !== 'expected' || test.attempts.length !== 1 ||
      test.attempts[0].status !== 'passed');
    const gaps = tests.flatMap(test => [...test.annotations, ...test.attempts.flatMap(a => a.annotations)]
      .filter(annotation => annotation.type === 'coverage-gap')
      .map(annotation => ({ test: test.name, reason: annotation.description })));
    const coverage = {
      schema: 1, suite: this.kind, missingRequiredWitnesses: missing, head: process.env.HEAD_SHA ?? null,
      requested: process.env.GPU_CI_BACKEND,
      environment: 'software CPU runner',
      suiteStatus: result.status,
      mandatoryProbesComplete: !incomplete && result.status === 'passed',
      gaps: [...new Map(gaps.map(gap => [JSON.stringify(gap), gap])).values()],
      tests,
    };
    mkdirSync('gpu-ci-results', { recursive: true });
    writeFileSync(this.kind === 'capability' ? 'gpu-ci-results/coverage.json' : 'gpu-ci-results/tsl-fixture-coverage.json', JSON.stringify(coverage, null, 2) + '\n');
    if (process.env.GITHUB_STEP_SUMMARY) {
      const counts = Object.fromEntries(['passed', 'failed', 'skipped', 'timedOut', 'interrupted'].map(status => [
        status, tests.filter(test => test.attempts.at(-1)?.status === status).length,
      ]));
      appendFileSync(process.env.GITHUB_STEP_SUMMARY,
        '## Software graphics ' + this.kind + ' coverage\n\n' +
        '- Requested: ' + coverage.requested + '\n' +
        '- Head: ' + coverage.head + '\n' +
        '- Mandatory probes complete: ' + coverage.mandatoryProbesComplete + '\n' +
        '- Outcomes: ' + JSON.stringify(counts) + '\n' +
        '- No execution: ' + tests.filter(test => test.attempts.length === 0).length + '\n' +
        '- Missing required witnesses: ' + missing.length + '\n' +
        '- Explicit game qualification gaps: ' + coverage.gaps.length + '\n' +
        '- Not physical GPU performance or integrated game qualification.\n');
    }
    if (incomplete && result.status === 'passed') return { status: 'failed' };
  }
}
