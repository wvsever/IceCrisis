import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { lanes, reconcileReceipts } from './reconcile-backends.mjs';

const head = process.env.HEAD_SHA, receipts = {}, readErrors = [];
for (const lane of lanes) {
  const key = lane.backend + '/' + lane.suite;
  const path = join('gpu-evidence', 'arctic-leap-software-' + lane.backend + '-' + head, lane.file);
  try { receipts[key] = JSON.parse(readFileSync(path, 'utf8')); }
  catch (error) { readErrors.push(key + ': ' + error.message); }
}
const report = reconcileReceipts(head, receipts, process.env.MATRIX_RESULT);
report.problems.push(...readErrors);
if (readErrors.length) report.status = 'failed';
mkdirSync('gpu-reconciliation', { recursive: true });
writeFileSync('gpu-reconciliation/backend-reconciliation.json', JSON.stringify(report, null, 2) + '\n');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,
  '## Cross-backend software evidence reconciliation\n\n' +
  '- Head: ' + head + '\n- Result: ' + report.status +
  '\n- Canonical pose parity (ticks 0 and 60): ' + report.canonicalProjectionParity +
  '\n- Deterministic effects pool parity: ' + report.effectsPoolParity + '\n- Verified lane receipts: ' + report.inventory.length + '/3' +
  '\n- Qualification gaps: ' + report.inventory.reduce((sum, lane) => sum + lane.gaps.length, 0) +
  '\n- ' + report.scope + '\n');
if (report.status !== 'verified') {
  console.error(JSON.stringify(report.problems, null, 2));
  process.exitCode = 1;
}
