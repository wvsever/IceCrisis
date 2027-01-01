import test from 'node:test';
import assert from 'node:assert/strict';
import {collect,calibrationWeights,calibrationDigest,validateSource,candidateRuns,usableArtifact,selectCandidate} from './browser-calibration.mjs';
import {plan} from './browser-shards.mjs';
const t=(file,title)=>({file:'e2e/'+file+'.spec.ts',listFile:file+'.spec.ts',project:'',titles:[title]});
const a=t('page','test a'), b=t('page','test b'), p=t('playthrough','crosses all ten floes, catches fish and falls in once, with the models of the game'), q=t('playthrough','crosses all ten floes, catches fish and falls in once, with temporary shapes');
const meta={runId:'1234',head:'a'.repeat(40),attempt:1};
const obs=(test,milliseconds,status='passed')=>({test,milliseconds,status});
const source={id:1234,head_sha:meta.head,run_attempt:1,repository:{full_name:'owner/repo'},path:'.github/workflows/arctic-leap-game.yml',status:'completed',conclusion:'success'};
test('collect bounded observations, exclude skipped cases and use exact identity',()=>{
  const report=collect({...meta,groups:[{selected:[a,b],observations:[obs(a,900001),obs(b,0,'skipped')]}]});
  assert.equal(report.samples.length,1);
  assert.equal(report.samples[0].seconds,900);
  assert.equal(calibrationWeights(report).size,1);
  assert.equal(calibrationDigest(report),calibrationDigest(report));
  assert.equal(plan([a,b,p,q],2,report).sourceRun,'1234');
  assert.equal(plan([a,b,p,q],2,report).calibrationDigest,calibrationDigest(report));
  assert.equal(plan([a,b,p,q],2).calibrationDigest,null);
});
test('reject incomplete, duplicate, foreign or malformed observations',()=>{
  for(const observations of [[obs(a,1)],[obs(a,1),obs(a,2)],[obs(a,1),obs(p,1)],[obs(a,-1),obs(b,1)]])
    assert.throws(()=>collect({...meta,groups:[{selected:[a,b],observations}]}));
  assert.throws(()=>calibrationWeights({...meta,version:1,samples:[{test:a,seconds:901}]}));
});
test('validate only pinned successful same-repository workflow and attempt',()=>{
  const report=collect({...meta,groups:[{selected:[a],observations:[obs(a,1000)]}]});
  validateSource(report,source,'1234','owner/repo');
  for(const change of [{conclusion:'failure'},{run_attempt:2},{head_sha:'b'.repeat(40)},{path:'other.yml'},{repository:{full_name:'other/repo'}}])
    assert.throws(()=>validateSource(report,{...source,...change},'1234','owner/repo'));
});

test('automatic candidates exclude forks, current, failed, stale and foreign runs',()=>{
  const now=Date.parse('2026-12-29T10:00:00Z');
  const recent={...source,head_repository:source.repository,updated_at:'2026-12-29T09:00:00Z'};
  const runs=[recent,{...recent,id:1235,head_repository:{full_name:'fork/repo'}},
    {...recent,id:1236,conclusion:'failure'},{...recent,id:1237,updated_at:'2026-12-01T10:00:00Z'},
    {...recent,id:1238,path:'other.yml'},{...recent,id:1239},
    {...recent,id:1240,updated_at:'2026-12-29T09:30:00Z'}];
  assert.deepEqual(candidateRuns(runs,'owner/repo','1239',now).map(r=>r.id),[1240,1234]);
});
test('automatic selection chooses newest usable artifact, not first response',async()=>{
  const now=Date.parse('2026-12-29T10:00:00Z');
  const recent={...source,head_repository:source.repository,updated_at:'2026-12-29T09:00:00Z'};
  const runs=[recent,{...recent,id:1235,updated_at:'2026-12-29T09:30:00Z'},
    {...recent,id:1236,updated_at:'2026-12-29T09:45:00Z'}];
  const artifact={id:77,name:'arctic-browser-calibration-v1',expired:false,size_in_bytes:1000};
  assert.equal(usableArtifact([{...artifact,expired:true}]),null);
  assert.equal(usableArtifact([{...artifact,size_in_bytes:1048577}]),null);
  assert.equal(usableArtifact([artifact,artifact]),null);
  assert.deepEqual(await selectCandidate(runs,'owner/repo','9999',now,async id=>id===1236?[]:[artifact]),{runId:'1235',artifactId:'77'});
  assert.equal(await selectCandidate(runs,'owner/repo','9999',now,async()=>[]),null);
});
