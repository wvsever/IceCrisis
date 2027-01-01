import test from 'node:test';
import assert from 'node:assert/strict';
import { createCaptureStageResolver } from './visual-capture-io.mjs';

const selection = 'a'.repeat(40), game = 'b'.repeat(40), other = 'c'.repeat(40);

test('reuses the exact immutable receipt without sharing mutable objects', async () => {
  let calls = 0;
  const resolve = createCaptureStageResolver(async () => {
    calls++;
    return { assets: { bear: 'digest' } };
  });
  const first = await resolve('DEV', selection, game);
  first.assets.bear = 'changed';
  const second = await resolve('DEV', selection, game);
  assert.deepEqual(second, { assets: { bear: 'digest' } });
  assert.equal(calls, 1);
  second.assets.bear = 'also changed';
  assert.equal((await resolve('DEV', selection, game)).assets.bear, 'digest');
});

test('stage and both exact commit identities participate in cache identity', async () => {
  let calls = 0;
  const resolve = createCaptureStageResolver(async (stage, selectionCommit, gameCommit) => {
    calls++;
    return { stage, selectionCommit, gameCommit };
  });
  const keys = [
    ['DEV', selection, game],
    ['TST', selection, game],
    ['TST', other, game],
    ['TST', other, selection],
    ['DEV', selection, game],
  ];
  for (const [stage, selectionCommit, gameCommit] of keys)
    assert.deepEqual(await resolve(stage, selectionCommit, gameCommit), { stage, selectionCommit, gameCommit });
  assert.equal(calls, keys.length, 'cache is bounded to one selection');
});

test('failed resolution is never cached, and failed replacement drops old key', async () => {
  let calls = 0, fail = false;
  const resolve = createCaptureStageResolver(async () => {
    calls++;
    if (fail) throw Error('missing immutable asset');
    return { ok: true };
  });
  await resolve('DEV', selection, game);
  fail = true;
  await assert.rejects(resolve('DEV', other, game), /missing immutable asset/);
  await assert.rejects(resolve('DEV', other, game), /missing immutable asset/);
  fail = false;
  await resolve('DEV', selection, game);
  assert.equal(calls, 4);
});

test('rejects mutable refs and release stages before invoking the resolver', async () => {
  const resolve = createCaptureStageResolver(async () => assert.fail('resolver must not be invoked'));
  for (const args of [['PRD', selection, game], ['DEV', 'main', game], ['DEV', selection, 'HEAD'], ['DEV', null, game]])
    await assert.rejects(resolve(...args), /exact immutable/);
});
