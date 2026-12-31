'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveStage, revisionOf, recordPath, stageRoot, sha256 } = require('./polar_bear_stages.cjs');
const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40);
function fixture() {
  const files = new Map();
  const put = (commit, path, value) => files.set(commit + ':' + path, Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value)));
  const read = (commit, path) => files.get(commit + ':' + path);
  const file = (commit, path, content) => {
    const bytes = Buffer.from(content);
    put(commit, path, bytes);
    return { commit, path, sha256: sha256(bytes) };
  };
  const save = (commit, record) => {
    record.revision = revisionOf(record);
    put(commit, recordPath(record.stage, record.revision), record);
    put(commit, stageRoot(record.stage) + 'manifest.json', {schemaVersion:1,id:'polar-bear-cub',stage:record.stage,revision:record.revision});
    return record.revision;
  };
  const root = stageRoot('DEV') + 'integration/original/';
  const dev = {schemaVersion:1,id:'polar-bear-cub',stage:'DEV',source:file(A,root+'bear.blend','synthetic source'),runtime:file(A,root+'bear.glb','synthetic runtime'),dependencies:[],rigVersion:'1',animationVersion:'1',exporter:'Blender test',commands:['export'],author:'fixture',license:'test',provenance:'synthetic only',changedRegions:['rig']};
  save(B, dev);
  const checks = Object.fromEntries(['structural','sourceExport','integration','determinism'].map(gate => [gate,{status:'PASS',evidence:file(B,stageRoot('TST')+'evidence/'+gate+'.json',JSON.stringify({gate,status:'PASS',devRevision:dev.revision,gameCommit:B,backend:'webgpu',settings:'test profile'}))}]));
  const tst = {schemaVersion:1,id:'polar-bear-cub',stage:'TST',development:{commit:B,revision:dev.revision},gameCommit:B,backend:'webgpu',settings:'test profile',checks};
  save(C,tst);
  return {put,read,file,save,dev,tst};
}
test('DEV and TST resolve exact synthetic byte references without claiming acceptance', () => {
  const f = fixture();
  assert.equal(resolveStage(f.read,'DEV',B).status,'VERIFIED_BYTES_ONLY');
  assert.equal(resolveStage(f.read,'TST',C).integrated.revision,f.dev.revision);
});
test('empty stage remains empty; populated PRD is rejected', () => {
  const f = fixture(), p = stageRoot('PRD')+'manifest.json';
  f.put(C,p,{schemaVersion:1,id:'polar-bear-cub',stage:'PRD',revision:null});
  assert.equal(resolveStage(f.read,'PRD',C).status,'EMPTY');
  f.put(C,p,{schemaVersion:1,id:'polar-bear-cub',stage:'PRD',revision:'a'.repeat(64)});
  assert.throws(()=>resolveStage(f.read,'PRD',C),/authority/);
});
test('tampered source bytes, missing bytes and invalid digest fail closed', () => {
  const f = fixture();
  f.put(A,f.dev.source.path,Buffer.from('different'));
  assert.throws(()=>resolveStage(f.read,'DEV',B),/hash mismatch/);
  const g = fixture();
  g.dev.source.path = stageRoot('DEV')+'integration/absent.blend';
  g.save(B,g.dev);
  assert.throws(()=>resolveStage(g.read,'DEV',B),/missing bytes/);
  g.dev.source.sha256='bad';
  g.save(B,g.dev);
  assert.throws(()=>resolveStage(g.read,'DEV',B),/invalid digest/);
});
test('stage identity, record revision and unsafe paths are rejected', () => {
  const f = fixture();
  f.put(B,stageRoot('DEV')+'manifest.json',{schemaVersion:1,id:'polar-bear-cub',stage:'TST',revision:f.dev.revision});
  assert.throws(()=>resolveStage(f.read,'DEV',B),/identity/);
  f.save(B,f.dev);
  f.put(B,recordPath('DEV',f.dev.revision),{...f.dev,author:'changed'});
  assert.throws(()=>resolveStage(f.read,'DEV',B),/revision mismatch/);
  f.dev.source.path=stageRoot('DEV')+'../bad.blend';
  f.save(B,f.dev);
  assert.throws(()=>resolveStage(f.read,'DEV',B),/unsafe/);
});
test('TST requires all technical gates and the exact DEV record', () => {
  const f = fixture();
  f.tst.checks.determinism.status='UNVERIFIED';
  f.save(C,f.tst);
  assert.throws(()=>resolveStage(f.read,'TST',C),/requires PASS/);
  f.tst.checks.determinism.status='PASS';
  f.tst.development.revision='0'.repeat(64);
  f.save(C,f.tst);
  assert.throws(()=>resolveStage(f.read,'TST',C),/missing record/);
});
test('duplicate dependencies, mismatched source/runtime and unknown fields fail', () => {
  const f = fixture();
  f.dev.dependencies=[f.dev.source];
  f.save(B,f.dev);
  assert.throws(()=>resolveStage(f.read,'DEV',B),/duplicate/);
  f.dev.dependencies=[];
  f.dev.runtime=f.file(A,stageRoot('DEV')+'integration/other/bear.glb','different');
  f.save(B,f.dev);
  assert.throws(()=>resolveStage(f.read,'DEV',B),/share integration/);
  f.dev.unknown=true;
  f.save(B,f.dev);
  assert.throws(()=>resolveStage(f.read,'DEV',B),/unexpected/);
});

test('TST evidence cannot be reused for a different build or backend', () => {
  const f = fixture();
  f.tst.gameCommit = A;
  f.save(C,f.tst);
  assert.throws(()=>resolveStage(f.read,'TST',C),/witness binding mismatch/);
});
