'use strict';
// ENV-01: read-only stage record contract. No production authorization or packaging.
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const ID = 'polar-bear-cub';
const ROOT = 'games/arctic-leap/';
const STAGES = { DEV: 'development', TST: 'test', PRD: 'production' };
const GATES = ['structural', 'sourceExport', 'integration', 'determinism'];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = message => { throw new Error(message); };
const check = (condition, message) => { if (!condition) fail(message); };
function keys(obj, expected, label) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj), label + ': expected object');
  check(Object.keys(obj).sort().join(',') === [...expected].sort().join(','), label + ': unexpected/missing fields');
}
function hex(value, n, label) {
  check(typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value), label + ': invalid digest');
}
function nonempty(value, label) {
  check(typeof value === 'string' && value.trim().length > 0, label + ': required text');
}
function stageRoot(stage) {
  check(Object.hasOwn(STAGES, stage), 'unknown stage');
  return ROOT + STAGES[stage] + '/assets/' + ID + '/';
}
function recordPath(stage, revision) {
  hex(revision, 64, 'revision');
  return stageRoot(stage) + (stage === 'DEV' ? 'integration/' : 'revisions/') + revision + '/stage.json';
}
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
function revisionOf(record) {
  const { revision, ...body } = record;
  return sha256(canonical(body));
}
function safePath(value) {
  check(typeof value === 'string' && value.startsWith(ROOT) &&
    value.split('/').every(part => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(part)), 'unsafe repository path');
}
function verifyFile(ref, read, label) {
  keys(ref, ['commit', 'path', 'sha256'], label);
  hex(ref.commit, 40, label + ' commit');
  hex(ref.sha256, 64, label + ' hash');
  safePath(ref.path);
  const bytes = read(ref.commit, ref.path);
  check(Buffer.isBuffer(bytes), label + ': missing bytes');
  check(sha256(bytes) === ref.sha256, label + ': byte hash mismatch');
  return bytes;
}
function jsonAt(read, commit, file) {
  const bytes = read(commit, file);
  check(Buffer.isBuffer(bytes), 'missing record: ' + file);
  return JSON.parse(bytes.toString('utf8'));
}
function verifyRecord(read, stage, commit, revision) {
  hex(commit, 40, 'record commit');
  const record = jsonAt(read, commit, recordPath(stage, revision));
  check(record && record.schemaVersion === 1 && record.id === ID && record.stage === stage, 'record identity mismatch');
  check(record.revision === revision && revisionOf(record) === revision, 'record revision mismatch');
  if (stage === 'PRD') fail('PRD authority not implemented');
  if (stage === 'DEV') {
    keys(record, ['schemaVersion','id','stage','revision','source','runtime','dependencies','rigVersion','animationVersion','exporter','commands','author','license','provenance','changedRegions'], 'DEV');
    for (const field of ['rigVersion','animationVersion','exporter','author','license','provenance']) nonempty(record[field], field);
    for (const field of ['commands','changedRegions']) {
      check(Array.isArray(record[field]) && record[field].length > 0, field + ': required array');
      record[field].forEach(value => nonempty(value, field));
    }
    const root = stageRoot('DEV') + 'integration/';
    for (const field of ['source','runtime']) {
      const ref = record[field];
      verifyFile(ref, read, field);
      check(ref.path.startsWith(root), field + ': must reference integrated DEV output');
      check(ref.path.endsWith(field === 'source' ? '.blend' : '.glb'), field + ': wrong extension');
    }
    check(record.source.commit === record.runtime.commit &&
      path.posix.dirname(record.source.path) === path.posix.dirname(record.runtime.path), 'source/runtime must share integration snapshot');
    check(Array.isArray(record.dependencies), 'dependencies: expected array');
    const seen = new Set([record.source.path, record.runtime.path]);
    for (const dep of record.dependencies) {
      verifyFile(dep, read, 'dependency');
      check(dep.path.startsWith(stageRoot('DEV')), 'dependency outside DEV bear lane');
      check(!seen.has(dep.path), 'duplicate dependency path');
      seen.add(dep.path);
    }
    return { stage, record, integrated: record };
  }
  keys(record, ['schemaVersion','id','stage','revision','development','gameCommit','backend','settings','checks'], 'TST');
  keys(record.development, ['commit','revision'], 'development reference');
  hex(record.gameCommit, 40, 'game commit');
  check(['webgpu','webgl2'].includes(record.backend), 'invalid backend');
  nonempty(record.settings, 'settings');
  keys(record.checks, GATES, 'TST technical gates');
  const dev = verifyRecord(read, 'DEV', record.development.commit, record.development.revision);
  for (const gate of GATES) {
    const evidence = record.checks[gate];
    keys(evidence, ['status','evidence'], gate);
    check(evidence.status === 'PASS', gate + ': nomination requires PASS');
    const witness = JSON.parse(verifyFile(evidence.evidence, read, gate + ' evidence').toString('utf8'));
    keys(witness, ['gate','status','devRevision','gameCommit','backend','settings'], gate + ' witness');
    check(witness.gate === gate && witness.status === 'PASS' &&
      witness.devRevision === dev.record.revision && witness.gameCommit === record.gameCommit &&
      witness.backend === record.backend && witness.settings === record.settings, gate + ': witness binding mismatch');
  }
  return { stage, record, integrated: dev.record };
}
function resolveStage(read, stage, commit) {
  hex(commit, 40, 'selection commit');
  const pointer = jsonAt(read, commit, stageRoot(stage) + 'manifest.json');
  keys(pointer, ['schemaVersion','id','stage','revision'], 'stage pointer');
  check(pointer.schemaVersion === 1 && pointer.id === ID && pointer.stage === stage, 'pointer identity mismatch');
  if (pointer.revision === null) return { stage, status: 'EMPTY' };
  if (stage === 'PRD') fail('PRD authority not implemented');
  return { ...verifyRecord(read, stage, commit, pointer.revision), status: 'VERIFIED_BYTES_ONLY' };
}
function gitReader(repo) {
  const git = args => execFileSync('git', ['--literal-pathspecs', '-C', repo, ...args], { maxBuffer: 512 * 1024 * 1024 });
  return (commit, file) => {
    hex(commit, 40, 'git commit');
    safePath(file);
    check(git(['cat-file','-t',commit]).toString().trim() === 'commit', 'not a commit');
    const entry = git(['ls-tree','--full-tree',commit,'--',file]).toString().trimEnd();
    check(/^100644 blob [a-f0-9]{40}\t/.test(entry) && entry.split('\t')[1] === file, 'not a regular committed file: ' + file);
    return git(['cat-file','blob',commit + ':' + file]);
  };
}
module.exports = { resolveStage, verifyRecord, revisionOf, recordPath, stageRoot, sha256, gitReader };
if (require.main === module) {
  try {
    const [stage, commit, repo = require('./factory_paths.cjs').ROOT] = process.argv.slice(2);
    const result = resolveStage(gitReader(repo), stage, commit);
    console.log(JSON.stringify({ stage: result.stage, status: result.status, revision: result.record?.revision ?? null }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
