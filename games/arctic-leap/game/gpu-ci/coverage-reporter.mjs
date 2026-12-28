import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

/** Report actual execution outcomes, including tests which never ran. A green
 * capability suite must not conceal skipped mandatory probes. */
export default class CoverageReporter {
  onBegin(_config, suite) { this.suite = suite; }
  onEnd(result) {
    const tests = (this.suite?.allTests() ?? []).map(test => ({
      name: test.titlePath().join(' > '),
      outcome: test.outcome(),
      attempts: test.results.map(attempt => ({
        status: attempt.status,
        annotations: attempt.annotations ?? test.annotations,
      })),
      annotations: test.annotations,
    }));
    const incomplete = tests.length === 0 || tests.some(test =>
      test.outcome !== 'expected' || test.attempts.length !== 1 ||
      test.attempts[0].status !== 'passed');
    const gaps = tests.flatMap(test => [...test.annotations, ...test.attempts.flatMap(a => a.annotations)]
      .filter(annotation => annotation.type === 'coverage-gap')
      .map(annotation => ({ test: test.name, reason: annotation.description })));
    const coverage = {
      schema: 1, head: process.env.HEAD_SHA ?? null,
      requested: process.env.GPU_CI_BACKEND,
      environment: 'software CPU runner',
      suiteStatus: result.status,
      mandatoryProbesComplete: !incomplete && result.status === 'passed',
      gaps: [...new Map(gaps.map(gap => [JSON.stringify(gap), gap])).values()],
      tests,
    };
    mkdirSync('gpu-ci-results', { recursive: true });
    writeFileSync('gpu-ci-results/coverage.json', JSON.stringify(coverage, null, 2) + '\n');
    if (process.env.GITHUB_STEP_SUMMARY) {
      const counts = Object.fromEntries(['passed', 'failed', 'skipped', 'timedOut', 'interrupted'].map(status => [
        status, tests.filter(test => test.attempts.at(-1)?.status === status).length,
      ]));
      appendFileSync(process.env.GITHUB_STEP_SUMMARY,
        '## Software graphics capability coverage\n\n' +
        '- Requested: ' + coverage.requested + '\n' +
        '- Head: ' + coverage.head + '\n' +
        '- Mandatory probes complete: ' + coverage.mandatoryProbesComplete + '\n' +
        '- Outcomes: ' + JSON.stringify(counts) + '\n' +
        '- No execution: ' + tests.filter(test => test.attempts.length === 0).length + '\n' +
        '- Explicit game qualification gaps: ' + coverage.gaps.length + '\n' +
        '- Not physical GPU performance or integrated game qualification.\n');
    }
    if (incomplete && result.status === 'passed') return { status: 'failed' };
  }
}
