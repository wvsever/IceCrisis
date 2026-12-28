import test from 'node:test';
import assert from 'node:assert/strict';
import { requiredProbes, inspectRequired } from './coverage-contract.mjs';

const head = 'a'.repeat(40), backend = 'webgpu';
const record = (name, value) => ({ name, body: JSON.stringify(value) });
const fixture = () => ({
  suite: 'tsl-fixtures', backend, head,
  tests: requiredProbes('tsl-fixtures', backend).map(r => ({
    name: r.file + ' > ' + r.title, outcome: 'expected',
    attempts: [{ status: 'passed', witnesses: r.witnesses.map(w =>
      record(w.name, w.array ? [{ actual: w.actual }] : { actual: w.actual, status: w.status })) }],
  })),
});
test('all mandatory TSL witnesses validate', () => assert.deepEqual(inspectRequired(fixture()), []));
test('missing test, duplicate test, skipped test, wrong backend and invalid JSON fail closed', () => {
  for (const mutate of [
    x => x.tests.pop(),
    x => x.tests.push(x.tests[0]),
    x => { x.tests[0].attempts[0].status = 'skipped'; },
    x => { x.tests[0].attempts[0].witnesses[0].body = '{"actual":"webgpu","status":"rendered"}'; },
    x => { x.tests[0].attempts[0].witnesses[0].body = '{'; },
    x => { x.head = null; },
    x => { x.tests[0].attempts.push(x.tests[0].attempts[0]); },
  ]) {
    const input = fixture(); mutate(input);
    assert.ok(inspectRequired(input).length > 0);
  }
});
test('capability inventory includes both lifecycle probes and domain fixtures', () => {
  const rows = requiredProbes('capability', backend);
  assert.equal(rows.length, 9);
  for (const file of ['gpu01-session.spec.mjs', 'ocean-wave.spec.mjs', 'brash-spatial.spec.mjs'])
    assert.ok(rows.some(r => r.file === file));
  assert.ok(inspectRequired({ suite: 'capability', backend, head, tests: [] }).length === 9);
});
