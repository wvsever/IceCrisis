// Repository-local demand is a scheduling signal, not an account-wide runner lease.
// Each workflow freezes its choice once; matrix jobs must not independently query live load.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const workflow='.github/workflows/arctic-leap-game.yml';
const activeStatuses=['queued','in_progress','pending','requested','waiting'];
const profiles=[2,3,4,5];
export function chooseProfile(request,otherRuns) {
  if(typeof request!=='string') throw new Error('Invalid runner profile request');
  if(['2','3','4','5'].includes(request)) return {version:1,profile:Number(request),reason:'explicit',otherActiveGameRuns:null};
  if(request!=='auto') throw new Error('Browser runner profile must be auto, 2, 3, 4 or 5');
  if(otherRuns===null) return {version:1,profile:3,reason:'workload-unavailable',otherActiveGameRuns:null};
  if(!Number.isSafeInteger(otherRuns)||otherRuns<0) throw new Error('Invalid active run count');
  const profile=otherRuns>=8?2:otherRuns>=4?3:otherRuns>=2?4:5;
  return {version:1,profile,reason:'repository-game-demand',otherActiveGameRuns:otherRuns};
}
export function countActive(listings,repo,currentRun) {
  if(!Array.isArray(listings)||listings.length!==activeStatuses.length||!/^[1-9][0-9]*$/.test(currentRun))
    throw new Error('Incomplete workload observation');
  const ids=new Set();
  let saturated=false;
  for(const listing of listings) {
    if(!listing||!Array.isArray(listing.workflow_runs)||!Number.isSafeInteger(listing.total_count)
       ||listing.total_count<listing.workflow_runs.length) throw new Error('Malformed run listing');
    if(listing.total_count>listing.workflow_runs.length) {
      // The exact count is unknown, but a full 20-item page exceeds the highest threshold.
      if(listing.workflow_runs.length<20) throw new Error('Unexpected truncated run listing');
      saturated=true;
    }
    for(const run of listing.workflow_runs) {
      if(!Number.isSafeInteger(run.id)||run.id<=0||run.repository?.full_name!==repo||run.path!==workflow)
        throw new Error('Unexpected run identity');
      // A run can change status between concurrent API requests. Count it once.
      if(String(run.id)!==currentRun&&activeStatuses.includes(run.status)) ids.add(run.id);
    }
  }
  return saturated?Math.max(8,ids.size):ids.size;
}
export function validateDecision(decision,profile) {
  if(!decision||decision.version!==1||!profiles.includes(profile)||decision.profile!==profile)
    throw new Error('Frozen profile mismatch');
  const expected=decision.reason==='explicit'?chooseProfile(String(profile),null):
    chooseProfile('auto',decision.otherActiveGameRuns);
  if(JSON.stringify(expected)!==JSON.stringify(decision)) throw new Error('Invalid frozen workload decision');
  return decision;
}
export async function resolveProfile(request,repo,currentRun,listRuns) {
  if(request!=='auto') return chooseProfile(request,null);
  try {
    const listings=await Promise.all(activeStatuses.map(status=>listRuns(status)));
    return chooseProfile(request,countActive(listings,repo,currentRun));
  } catch(error) {
    console.warn('Automatic workload observation unavailable:',error.message);
    return chooseProfile(request,null);
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {PROFILE_REQUEST,GITHUB_REPOSITORY,GITHUB_RUN_ID,GITHUB_API_URL,GH_TOKEN,GITHUB_OUTPUT,GITHUB_STEP_SUMMARY}=process.env;
  const decision=await resolveProfile(PROFILE_REQUEST??'auto',GITHUB_REPOSITORY,GITHUB_RUN_ID,async status=>{
    const url=GITHUB_API_URL+'/repos/'+GITHUB_REPOSITORY+'/actions/workflows/arctic-leap-game.yml/runs?status='+status+'&per_page=20';
    const response=await fetch(url,{headers:{Authorization:'Bearer '+GH_TOKEN,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw new Error('Actions API HTTP '+response.status);
    return response.json();
  });
  const matrix=Array.from({length:decision.profile},(_,i)=>i+1);
  fs.appendFileSync(GITHUB_OUTPUT,'profile='+decision.profile+'\nmatrix='+JSON.stringify(matrix)+'\nreport='+JSON.stringify(decision)+'\n');
  if(GITHUB_STEP_SUMMARY) fs.appendFileSync(GITHUB_STEP_SUMMARY,
    '## Browser runner allocation\n\nProfile: '+decision.profile+'; reason: '+decision.reason+
    '; other active repository Game QA runs (observed lower bound): '+(decision.otherActiveGameRuns??'unavailable')+
    '. This is not a measurement of account-wide available runners.\n');
}
