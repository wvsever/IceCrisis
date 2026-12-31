'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const stage=require('../../../games/arctic-leap/factory/polar_bear_stages.cjs');
const {resolve}=require('./model-review.cjs');
const sha=stage.sha256, commit='a'.repeat(40), candidateRevision='b'.repeat(64);
function fixture(change){
  const files=new Map(), dir=stage.stageRoot('DEV')+'integration/'+candidateRevision;
  const put=(name,bytes)=>{const p=dir+'/'+name;files.set(p,Buffer.from(bytes));return {path:p,commit,sha256:sha(files.get(p))}};
  const source=put('master.blend','BLENDER fixture'),runtime=put('model.glb','fixture'),levels=put('model.levels','fixture levels');
  const candidate=put('candidate.json',JSON.stringify({id:'polar-bear-cub',revision:candidateRevision,dependencies:[],source:{path:'master.blend',sha256:source.sha256},runtime:{path:'model.glb',sha256:runtime.sha256}}));
  const report=put('levels.json',JSON.stringify({identity:{assetId:'polar-bear-cub',sourceRevision:candidateRevision,sourceMasterSHA256:source.sha256,sourceRuntimeSHA256:runtime.sha256,derivedLevelsSHA256:levels.sha256}}));
  const record={schemaVersion:1,id:'polar-bear-cub',stage:'DEV',source,runtime,dependencies:[candidate,levels,report],rigVersion:'1',animationVersion:'1',exporter:'fixture',commands:['not executed'],author:'fixture',license:'fixture',provenance:'fixture',changedRegions:['fixture']};
  if(change)change(record,files);
  record.revision=stage.revisionOf(record);
  files.set(stage.recordPath('DEV',record.revision),Buffer.from(JSON.stringify(record)));
  files.set(stage.stageRoot('DEV')+'manifest.json',Buffer.from(JSON.stringify({schemaVersion:1,id:'polar-bear-cub',stage:'DEV',revision:record.revision})));
  return {revision:record.revision,read:(_,p)=>files.get(p)};
}
test('exact selected identity, without claiming technical qualification',()=>{
  const f=fixture();assert.equal(resolve(commit,f.revision,commit,f.read,()=>{}).candidateRevision,candidateRevision);
});
test('wrong revision, missing levels, changed bytes and unreachable input fail closed',()=>{
  const f=fixture();assert.throws(()=>resolve(commit,'c'.repeat(64),commit,f.read,()=>{}));
  const no=fixture(r=>r.dependencies=r.dependencies.filter(x=>!x.path.endsWith('model.levels')));
  assert.throws(()=>resolve(commit,no.revision,commit,no.read,()=>{}),/same-snapshot/);
  const bad=fixture((r,files)=>files.set(r.runtime.path,Buffer.from('different')));
  assert.throws(()=>resolve(commit,bad.revision,commit,bad.read,()=>{}),/hash mismatch/);
  assert.throws(()=>resolve(commit,f.revision,commit,f.read,()=>{throw Error('not reachable')}));
});
