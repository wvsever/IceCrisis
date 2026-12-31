import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseProfile,countRepositoryDemand,validateDecision,resolveProfile} from './browser-workload.mjs';
const repo='owner/repo';
const game='.github/workflows/arctic-leap-game.yml';
const artwork='.github/workflows/artwork-qa.yml';
const record=(id,status='queued',path=game)=>({id,status,repository:{full_name:repo},path});
const listing=(workflow_runs,total_count=workflow_runs.length)=>({workflow_runs,total_count});
const empty=()=>listing([]);
const demand=(games,others=0,truncated=false)=>({otherActiveGameRuns:games,otherActiveRepositoryRuns:games+others,repositoryListingTruncated:truncated});
test('existing game-demand thresholds and explicit overrides are preserved',()=>{
  for(const [count,profile] of [[0,5],[1,5],[2,4],[3,4],[4,3],[7,3],[8,2],[50,2]])
    assert.equal(chooseProfile('auto',demand(count)).profile,profile);
  for(const n of [2,3,4,5]) assert.equal(chooseProfile(String(n),demand(999,999,true)).profile,n);
  assert.equal(chooseProfile('auto',null).profile,3);
  assert.throws(()=>chooseProfile('6',demand(0)));
  assert.throws(()=>chooseProfile('auto',demand(-1)));
  assert.throws(()=>chooseProfile('auto',demand(3,-1)));
});
test('non-game contention selects two lanes only at severe pressure or truncated demand',()=>{
  for(const [games,others,profile] of [[0,5,5],[0,6,4],[1,11,4],[1,12,3],[2,12,3],[4,12,3],[0,23,3],[0,24,2],[1,66,2],[8,12,2]])
    assert.equal(chooseProfile('auto',demand(games,others)).profile,profile);
  assert.equal(chooseProfile('auto',demand(0,12)).reason,'repository-wide-pressure');
  assert.equal(chooseProfile('auto',demand(8,12)).reason,'repository-game-demand');
  assert.equal(chooseProfile('auto',demand(0,0,true)).profile,2);
  assert.equal(chooseProfile('auto',demand(0,24)).reason,'repository-wide-pressure');
  assert.deepEqual(validateDecision(chooseProfile('auto',demand(0,24)),2),chooseProfile('auto',demand(0,24)));
});
test('deduplicate state transitions, count fork and non-game demand, exclude current and completed',()=>{
  const lists=[listing([record(1),record(2),record(5,'queued',artwork)]),
    listing([record(2,'in_progress'),{...record(3,'in_progress'),head_repository:{full_name:'fork/repo'}}]),
    listing([record(4,'completed'),record(5,'pending',artwork)]),empty(),empty()];
  assert.deepEqual(countRepositoryDemand(lists,repo,'1'),demand(2,1));
  assert.throws(()=>countRepositoryDemand(lists.slice(1),repo,'1'));
  assert.throws(()=>countRepositoryDemand([listing([{...record(1),path:'invalid'}]),empty(),empty(),empty(),empty()],repo,'1'));
  assert.throws(()=>countRepositoryDemand([listing([{...record(2),repository:{full_name:'foreign/repo'}}]),empty(),empty(),empty(),empty()],repo,'1'));
  assert.throws(()=>countRepositoryDemand([listing([record(2)]),listing([record(2,'in_progress',artwork)]),empty(),empty(),empty()],repo,'1'));
});
test('bounded listing and API failure never fabricate low demand or a precise total',async()=>{
  const many=Array.from({length:100},(_,i)=>record(i+1,'queued',artwork));
  const result=countRepositoryDemand([listing(many,150),empty(),empty(),empty(),empty()],repo,'1');
  assert.deepEqual(result,demand(0,99,true));
  assert.equal(chooseProfile('auto',result).profile,2);
  assert.throws(()=>countRepositoryDemand([listing([record(1)],100),empty(),empty(),empty(),empty()],repo,'1'));
  const failed=await resolveProfile('auto',repo,'1',async()=>{throw new Error('unavailable');});
  assert.equal(failed.reason,'workload-unavailable');
  assert.equal(failed.profile,3);
  const explicit=await resolveProfile('5',repo,'1',async()=>{throw new Error('should not query');});
  assert.equal(explicit.reason,'explicit');
  assert.equal(explicit.profile,5);
  const resolved=await resolveProfile('auto',repo,'1',async status=>status==='queued'?listing(many,100):empty());
  assert.equal(resolved.profile,2);
  assert.equal(resolved.otherActiveRepositoryRuns,99);
});
test('final gate rejects changed profile or inconsistent decision',()=>{
  for(const decision of [chooseProfile('auto',demand(4)),chooseProfile('auto',demand(0,12)),chooseProfile('auto',null),chooseProfile('2',null)])
    assert.deepEqual(validateDecision(decision,decision.profile),decision);
  assert.throws(()=>validateDecision(chooseProfile('auto',demand(4)),5));
  assert.throws(()=>validateDecision({...chooseProfile('auto',demand(4)),otherActiveGameRuns:0},3));
  assert.throws(()=>validateDecision({...chooseProfile('auto',demand(0,12)),otherActiveRepositoryRuns:0},3));
  assert.throws(()=>validateDecision({...chooseProfile('auto',demand(4)),reason:'explicit'},3));
  assert.throws(()=>validateDecision({...chooseProfile('auto',null),otherActiveRepositoryRuns:3},3));
});
