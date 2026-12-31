// Repository-local demand is a scheduling signal, not an account-wide runner lease.
// Each workflow freezes its choice once; matrix jobs must not independently query live load.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const workflow=".github/workflows/arctic-leap-game.yml";
const activeStatuses=["queued","in_progress","pending","requested","waiting"];
const profiles=[2,3,4,5];
const pageSize=100;
// These pressure thresholds are provisional policy knobs, not measured runner capacity.
export function chooseProfile(request,demand) {
  if(typeof request!=='string') throw new Error('Invalid runner profile request');
  if(['2','3','4','5'].includes(request)) return {version:2,profile:Number(request),reason:'explicit',otherActiveGameRuns:null,otherActiveRepositoryRuns:null,repositoryListingTruncated:null};
  if(request!=='auto') throw new Error('Browser runner profile must be auto, 2, 3, 4 or 5');
  if(demand===null) return {version:2,profile:3,reason:'workload-unavailable',otherActiveGameRuns:null,otherActiveRepositoryRuns:null,repositoryListingTruncated:null};
  const {otherActiveGameRuns:games,otherActiveRepositoryRuns:all,repositoryListingTruncated:truncated}=demand;
  if(!Number.isSafeInteger(games)||games<0||!Number.isSafeInteger(all)||all<games||typeof truncated!=='boolean') throw new Error('Invalid repository workload observation');
  const gameProfile=games>=8?2:games>=4?3:games>=2?4:5;
  const nonGame=all-games;
  // Severe repository-wide pressure can consume the same hosted-runner pool
  // even when few Game QA runs are visible. A truncated observation is a
  // lower bound, not evidence that runners are available. Preserve the full
  // two-lane test inventory; explicit operator overrides remain available.
  const repositoryCap=truncated||nonGame>=24?2:nonGame>=12?3:nonGame>=6?4:5;
  const profile=Math.min(gameProfile,repositoryCap);
  return {version:2,profile,reason:profile<gameProfile?'repository-wide-pressure':'repository-game-demand',
    otherActiveGameRuns:games,otherActiveRepositoryRuns:all,repositoryListingTruncated:truncated};
}
export function countRepositoryDemand(listings,repo,currentRun) {
  if(!Array.isArray(listings)||listings.length!==activeStatuses.length||!/^[1-9][0-9]*$/.test(currentRun))
    throw new Error('Incomplete workload observation');
  const paths=new Map();
  const active=new Set();
  let truncated=false;
  for(const listing of listings) {
    if(!listing||!Array.isArray(listing.workflow_runs)||!Number.isSafeInteger(listing.total_count)
       ||listing.total_count<listing.workflow_runs.length||listing.workflow_runs.length>pageSize)
      throw new Error('Malformed run listing');
    if(listing.total_count>listing.workflow_runs.length) {
      if(listing.workflow_runs.length!==pageSize) throw new Error('Unexpected truncated run listing');
      truncated=true;
    }
    for(const run of listing.workflow_runs) {
      if(!Number.isSafeInteger(run.id)||run.id<=0||run.repository?.full_name!==repo||
        typeof run.path!=='string'||!run.path.startsWith('.github/workflows/')||
        (!activeStatuses.includes(run.status)&&run.status!=='completed'))
        throw new Error('Unexpected run identity or state');
      if(paths.has(run.id)&&paths.get(run.id)!==run.path) throw new Error('Conflicting workflow identity');
      paths.set(run.id,run.path);
      // A run can change status between concurrent API requests. Count it once.
      if(String(run.id)!==currentRun&&activeStatuses.includes(run.status)) active.add(run.id);
    }
  }
  return {otherActiveGameRuns:[...active].filter(id=>paths.get(id)===workflow).length,
    otherActiveRepositoryRuns:active.size,repositoryListingTruncated:truncated};
}
export function validateDecision(decision,profile) {
  if(!decision||decision.version!==2||!profiles.includes(profile)||decision.profile!==profile)
    throw new Error('Frozen profile mismatch');
  const expected=decision.reason==='explicit'?chooseProfile(String(profile),null):
    chooseProfile('auto',decision.reason==='workload-unavailable'?null:decision);
  if(JSON.stringify(expected)!==JSON.stringify(decision)) throw new Error('Invalid frozen workload decision');
  return decision;
}
export async function resolveProfile(request,repo,currentRun,listRuns) {
  if(request!=='auto') return chooseProfile(request,null);
  try {
    const listings=await Promise.all(activeStatuses.map(status=>listRuns(status)));
    return chooseProfile(request,countRepositoryDemand(listings,repo,currentRun));
  } catch(error) {
    console.warn('Automatic workload observation unavailable:',error.message);
    return chooseProfile(request,null);
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {PROFILE_REQUEST,GITHUB_REPOSITORY,GITHUB_RUN_ID,GITHUB_API_URL,GH_TOKEN,GITHUB_OUTPUT,GITHUB_STEP_SUMMARY}=process.env;
  const decision=await resolveProfile(PROFILE_REQUEST??'auto',GITHUB_REPOSITORY,GITHUB_RUN_ID,async status=>{
    const url=GITHUB_API_URL+'/repos/'+GITHUB_REPOSITORY+'/actions/runs?status='+status+'&per_page='+pageSize;
    const response=await fetch(url,{headers:{Authorization:'Bearer '+GH_TOKEN,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw new Error('Actions API HTTP '+response.status);
    return response.json();
  });
  const matrix=Array.from({length:decision.profile},(_,i)=>i+1);
  fs.appendFileSync(GITHUB_OUTPUT,'profile='+decision.profile+'\nmatrix='+JSON.stringify(matrix)+'\nreport='+JSON.stringify(decision)+'\n');
  if(GITHUB_STEP_SUMMARY) fs.appendFileSync(GITHUB_STEP_SUMMARY,
    '## Browser runner allocation\n\nProfile: '+decision.profile+'; reason: '+decision.reason+
    '; other active repository Game QA runs (observed lower bound): '+(decision.otherActiveGameRuns??'unavailable')+
    '; all other active repository workflow runs (observed lower bound, including Game QA): '+(decision.otherActiveRepositoryRuns??'unavailable')+
    '; truncated listing: '+(decision.repositoryListingTruncated??'unavailable')+
    '. These are workflow observations, not a measurement of account-wide available runners.\n');
}
