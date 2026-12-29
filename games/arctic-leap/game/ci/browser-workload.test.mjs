import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseProfile,countActive,validateDecision,resolveProfile} from './browser-workload.mjs';
const repo='owner/repo';
const record=(id,status='queued')=>({id,status,repository:{full_name:repo},path:'.github/workflows/arctic-leap-game.yml'});
const listing=(workflow_runs,total_count=workflow_runs.length)=>({workflow_runs,total_count});
const empty=()=>listing([]);
test('auto demand thresholds are monotonic and explicit profiles override observation',()=>{
  for(const [count,profile] of [[0,5],[1,5],[2,4],[3,4],[4,3],[7,3],[8,2],[50,2]])
    assert.equal(chooseProfile('auto',count).profile,profile);
  for(const n of [2,3,4,5]) assert.equal(chooseProfile(String(n),999).profile,n);
  assert.equal(chooseProfile('auto',null).profile,3);
  assert.throws(()=>chooseProfile('6',0));
  assert.throws(()=>chooseProfile('auto',-1));
});
test('deduplicate state transitions, count fork workload, exclude current and completed',()=>{
  const lists=[listing([record(1),record(2)]),listing([record(2,'in_progress'),{...record(3,'in_progress'),head_repository:{full_name:'fork/repo'}}]),
    listing([record(4,'completed')]),empty(),empty()];
  assert.equal(countActive(lists,repo,'1'),2);
  assert.throws(()=>countActive(lists.slice(1),repo,'1'));
  assert.throws(()=>countActive([listing([{...record(1),path:'other.yml'}]),empty(),empty(),empty(),empty()],repo,'1'));
});
test('bounded listing and API failure never fabricate low demand',async()=>{
  const many=Array.from({length:20},(_,i)=>record(i+1));
  assert.ok(countActive([listing(many,100),empty(),empty(),empty(),empty()],repo,'1')>=8);
  assert.throws(()=>countActive([listing([record(1)],100),empty(),empty(),empty(),empty()],repo,'1'));
  const failed=await resolveProfile('auto',repo,'1',async()=>{throw new Error('unavailable');});
  assert.equal(failed.reason,'workload-unavailable');
  assert.equal(failed.profile,3);
  const explicit=await resolveProfile('5',repo,'1',async()=>{throw new Error('should not query');});
  assert.equal(explicit.reason,'explicit');
  assert.equal(explicit.profile,5);
});
test('final gate rejects changed profile or inconsistent decision',()=>{
  for(const decision of [chooseProfile('auto',4),chooseProfile('auto',null),chooseProfile('2',null)])
    assert.deepEqual(validateDecision(decision,decision.profile),decision);
  assert.throws(()=>validateDecision(chooseProfile('auto',4),5));
  assert.throws(()=>validateDecision({...chooseProfile('auto',4),otherActiveGameRuns:0},3));
  assert.throws(()=>validateDecision({...chooseProfile('auto',null),reason:'explicit'},3));
});
