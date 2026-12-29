import { mkdirSync, writeFileSync, appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { inspectRequired } from './coverage-contract.mjs';

// Read both Playwright attachment forms without losing file-backed receipts.
function witness(attachment) {
  try { return { name: attachment.name, body: attachment.body ? attachment.body.toString('utf8') : readFileSync(attachment.path, 'utf8') }; }
  catch { return { name: attachment.name, body: null }; }
}
function domainArtifacts(root) {
  const found = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith('.')) found.push(...domainArtifacts(path));
    else if (entry.isFile() && ['ocean-wave.json', 'ice-material.json', 'node-composition.json'].includes(entry.name)) found.push(witness({ name: entry.name, path }));
  }
  return found;
}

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
        witnesses: attempt.attachments.filter(a => a.contentType === 'application/json').map(witness),
      })),
      annotations: test.annotations,
    }));
    mkdirSync('gpu-ci-results', { recursive: true });
    const artifacts = this.kind === 'capability' ? domainArtifacts('gpu-ci-results') : [];
    const missing = inspectRequired({ suite: this.kind, backend: process.env.GPU_CI_BACKEND,
      head: process.env.HEAD_SHA, tests, artifacts });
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
      tests, artifacts,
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
