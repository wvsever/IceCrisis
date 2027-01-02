import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { capture, packageProducer, readBuild, parseArguments, planCases, packageIdentityProblems } from '../capture.mjs';

const COMMIT = 'a'.repeat(40), OTHER = 'b'.repeat(40);
let dist;
before(async () => { dist = await mkdtemp(join(tmpdir(), 'af-dist-')); });
after(() => rm(dist, { recursive: true, force: true }));

test('--no-build refuses a page from another commit or without a record, before anything starts', async () => {
  const previous = process.env.AF_COMMIT, out = join(dist, 'out');
  process.env.AF_COMMIT = COMMIT;
  // No package exists, so any later step would fail with another message.
  const run = () => capture({ package: join(dist, 'none'), out, dist, 'no-build': true, backend: 'webgpu' });
  try {
    await assert.rejects(run(), /--no-build: .* has no af-build\.json/);
    for (const [text, expected] of [[`{"commit":"${OTHER}"}`, `was built from ${OTHER}, not ${COMMIT}`], ['null', 'was built from undefined']]) {
      await writeFile(join(dist, 'af-build.json'), text);
      await assert.rejects(run(), e => e.message.includes(expected));
    }
    await assert.rejects(readFile(out), { code: 'ENOENT' });
    await writeFile(join(dist, 'af-build.json'), `{"commit":"${COMMIT}","workingTreeDirty":true}`);
    assert.equal((await readBuild(COMMIT, dist)).workingTreeDirty, true);
  } finally { if (previous === undefined) delete process.env.AF_COMMIT; else process.env.AF_COMMIT = previous; }
});

test('the producer of a package covers every descriptor', () => {
  const d = (commit, ...limitations) => ({ producer: { commit }, limitations }), assets = (...list) => new Map(list.map((descriptor, i) => [i, { descriptor }]));
  assert.deepEqual(packageProducer({ scene: d(COMMIT), assets: assets(d(COMMIT, 'Artistic.')) }), { commits: [COMMIT], workingTreeDirty: false });
  const dirty = 'Built from a worktree with uncommitted changes, so the recorded commit does not identify the exact input.';
  assert.deepEqual(packageProducer({ scene: d(COMMIT), assets: assets(d(OTHER), d(COMMIT, dirty)) }), { commits: [COMMIT, OTHER], workingTreeDirty: true });
});

test('exact scene revision and malformed case selection are rejected early', () => {
  const args = ['--package', 'pkg', '--out', 'out'];
  const revision = 'r-' + 'a'.repeat(32);
  assert.equal(parseArguments([...args, '--scene-revision', revision])['scene-revision'], revision);
  assert.throws(() => parseArguments([...args, '--scene-revision', 'latest']), /exact r- revision/);
  const scene = { cameras: [{id: 'front'}], lightingProfiles: [{id: 'day'}] };
  assert.deepEqual(planCases(scene, {cases: 'front:day'}), [{id: 'front--day', camera: 'front', profile: 'day'}]);
  assert.throws(() => planCases(scene, {cases: 'front:day:extra'}), /Malformed/);
});

test('browser package receipt must match the verified package identity', () => {
  const expected = {manifestSha256: 'a'.repeat(64), scene: {sceneId: 'AF-LANDSCAPE-006', revision: 'r-' + 'b'.repeat(32), contentSha256: 'c'.repeat(64), fileSha256: 'd'.repeat(64)}};
  assert.deepEqual(packageIdentityProblems(expected, structuredClone(expected)), []);
  assert.equal(packageIdentityProblems(expected, null).length, 5);
  assert.deepEqual(packageIdentityProblems(expected, {...expected, manifestSha256: 'e'.repeat(64)}), ['wrong package manifest SHA-256']);
  assert.deepEqual(packageIdentityProblems(expected, {...expected, scene: {...expected.scene, revision: 'r-' + 'f'.repeat(32)}}), ['wrong package scene revision']);
});

test('shared scene capture is explicit and opt-in', () => {
  const args = ['--package', 'pkg', '--out', 'out'];
  assert.equal(parseArguments(args)['reuse-scene'], undefined);
  assert.equal(parseArguments([...args, '--reuse-scene'])['reuse-scene'], true);
});

test('volume cloud capture requires explicit WebGPU selection', () => {
  const args = ['--package', 'pkg', '--out', 'out'];
  assert.equal(parseArguments(args)['cloud-model'], undefined);
  assert.equal(parseArguments([...args, '--cloud-model', 'volume'])['cloud-model'], 'volume');
  assert.throws(() => parseArguments([...args, '--cloud-model', 'unknown']), /Unknown cloud model/);
  assert.throws(() => parseArguments([...args, '--backend', 'webgl2', '--cloud-model', 'volume']), /Volume clouds require WebGPU/);
});

test('aurora curtain capture is explicit and requires WebGPU', () => {
  const args = ['--package', 'pkg', '--out', 'out'];
  assert.equal(parseArguments(args)['aurora-model'], undefined);
  assert.equal(parseArguments([...args, '--aurora-model', 'curtain'])['aurora-model'], 'curtain');
  assert.throws(() => parseArguments([...args, '--aurora-model', 'unknown']), /Unknown aurora model/);
  assert.throws(() => parseArguments([...args, '--backend', 'webgl2', '--aurora-model', 'curtain']), /Aurora curtains require WebGPU/);
});
