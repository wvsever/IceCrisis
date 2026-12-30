// Timing-only observations. Never import historical pass/fail results into current coverage.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const sha=/^[a-f0-9]{40}$/, run=/^[1-9][0-9]{0,15}$/;
const artifactName='arctic-browser-calibration-v1';
const workflowPath='.github/workflows/arctic-leap-game.yml';
const key=t=>JSON.stringify([t.project,t.file,t.listFile,t.titles]);
const identity=t=>t&&typeof t.project==='string'&&typeof t.file==='string'&&t.file.startsWith('e2e/')
  &&typeof t.listFile==='string'&&Array.isArray(t.titles)&&t.titles.length&&t.titles.every(x=>typeof x==='string');
export function calibrationWeights(report) {
  const values=new Map();
  if(report===null) return values;
  if(!report||report.version!==1||!run.test(report.runId)||!sha.test(report.head)
      ||!Number.isSafeInteger(report.attempt)||report.attempt<1||!Array.isArray(report.samples)||report.samples.length>5000)
    throw new Error('Invalid calibration identity');
  for(const s of report.samples) {
    if(!identity(s.test)||!Number.isSafeInteger(s.seconds)||s.seconds<1||s.seconds>900||values.has(key(s.test)))
      throw new Error('Invalid or duplicate calibration sample');
    values.set(key(s.test),s.seconds);
  }
  return values;
}
export function calibrationDigest(report) {
  return report===null?null:createHash('sha256').update(JSON.stringify(report)).digest('hex');
}
export function collect({runId,head,attempt,groups}) {
  const samples=[], seen=new Set();
  for(const {selected,observations} of groups) {
    if(!Array.isArray(selected)||!Array.isArray(observations)) throw new Error('Invalid timing inputs');
    const expected=new Set(selected.map(key));
    if(expected.size!==selected.length||observations.length!==selected.length) throw new Error('Incomplete timing observations');
    for(const o of observations) {
      const k=key(o.test);
      if(!expected.delete(k)||seen.has(k)||!Number.isFinite(o.milliseconds)||o.milliseconds<0)
        throw new Error('Unexpected or invalid timing observation');
      seen.add(k);
      // Skipped, expected-failure and other non-passed cases never suppress fallback estimates.
      if(o.status==='passed') samples.push({test:o.test,seconds:Math.max(1,Math.min(900,Math.ceil(o.milliseconds/1000)))});
    }
    if(expected.size) throw new Error('Missing timing observation');
  }
  samples.sort((a,b)=>key(a.test)<key(b.test)?-1:key(a.test)>key(b.test)?1:0);
  const report={version:1,runId,head,attempt,samples};
  calibrationWeights(report);
  return report;
}
// Only successful recent runs in this repository can supply automatic timing
// data. Never use a fork, the current run, an expired or oversized artifact.
export function candidateRuns(runs,repository,currentRun,now) {
  const cutoff=now-14*86400000;
  return runs.filter(s=>run.test(String(s.id))&&String(s.id)!==currentRun
    &&s.repository?.full_name===repository&&s.head_repository?.full_name===repository
    &&s.path===workflowPath&&s.status==='completed'&&s.conclusion==='success'
    &&sha.test(s.head_sha)&&Number.isSafeInteger(s.run_attempt)&&s.run_attempt>0
    &&Number.isFinite(Date.parse(s.updated_at))&&Date.parse(s.updated_at)>=cutoff&&Date.parse(s.updated_at)<=now)
    .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at)||Number(b.id)-Number(a.id)).slice(0,16);
}
export function usableArtifact(artifacts) {
  const matches=artifacts.filter(a=>a.name===artifactName&&a.expired===false
    &&Number.isSafeInteger(a.id)&&a.id>0&&Number.isSafeInteger(a.size_in_bytes)
    &&a.size_in_bytes>0&&a.size_in_bytes<=1048576);
  return matches.length===1?matches[0]:null;
}
export async function selectCandidate(runs,repository,currentRun,now,listArtifacts) {
  const candidates=candidateRuns(runs,repository,currentRun,now);
  // Probe at most four candidates at a time; choose by deterministic ordering,
  // not network completion order. Older branches often have no calibration.
  for(let i=0;i<candidates.length;i+=4) {
    const group=candidates.slice(i,i+4);
    const results=await Promise.all(group.map(async s=>usableArtifact(await listArtifacts(s.id))));
    const index=results.findIndex(a=>a!==null);
    if(index!==-1) return {runId:String(group[index].id),artifactId:String(results[index].id)};
  }
  return null;
}
export function validateSource(report,source,runId,repository) {
  calibrationWeights(report);
  if(report.runId!==runId||String(source.id)!==runId||source.head_sha!==report.head
    ||source.run_attempt!==report.attempt||source.repository?.full_name!==repository
    ||source.path!=='.github/workflows/arctic-leap-game.yml'||source.status!=='completed'||source.conclusion!=='success')
    throw new Error('Calibration must come from the pinned successful game QA run and attempt');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [mode,input,output]=process.argv.slice(2);
  const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
  if(mode==='collect') {
    const regular=['4','5'].includes(process.env.PROFILE)?3:2;
    const groups=[];
    for(let i=1;i<=regular;i++) groups.push({selected:read(input+'/sharding/selected-'+i+'.json'),observations:read(input+'/timing/observations-regular-'+i+'.json')});
    for(let i=1;i<=2;i++) groups.push({selected:read(input+'/sharding/crossing-'+i+'.json'),observations:read(input+'/timing/observations-crossing-'+i+'.json')});
    const report=collect({runId:process.env.GITHUB_RUN_ID,head:process.env.HEAD_SHA,attempt:Number(process.env.GITHUB_RUN_ATTEMPT),groups});
    fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  } else if(mode==='select') {
    const requested=process.env.CALIBRATION_REQUEST??'', repo=process.env.GITHUB_REPOSITORY;
    let selected=null, reason='disabled';
    if(requested==='off') {
      // Explicitly disable historical timing reuse.
    } else if(requested&&requested!=='auto') {
      if(!run.test(requested)) throw new Error('Calibration request must be a run ID, auto or off');
      selected={runId:requested}; reason='explicit';
    } else {
      reason='no-usable-recent-history';
      try {
        const get=async path=>{
          const response=await fetch(process.env.GITHUB_API_URL+'/repos/'+repo+path,{headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(8000)});
          if(!response.ok) throw new Error('Actions API HTTP '+response.status);
          return response.json();
        };
        const listing=await get('/actions/workflows/arctic-leap-game.yml/runs?status=success&per_page=50');
        selected=await selectCandidate(listing.workflow_runs,repo,process.env.GITHUB_RUN_ID,Date.now(),
          async id=>(await get('/actions/runs/'+id+'/artifacts?name='+artifactName+'&per_page=10')).artifacts);
        if(selected) reason='automatic';
      } catch(error) {
        console.warn('Automatic calibration discovery unavailable:',error.message);
        reason='history-unavailable';
      }
    }
    fs.appendFileSync(process.env.GITHUB_OUTPUT,'run_id='+(selected?.runId??'')+'\nreason='+reason+'\n');
  } else if(mode==='validate-source') {
    const id=process.env.CALIBRATION_RUN, repo=process.env.GITHUB_REPOSITORY;
    if(!run.test(id)) throw new Error('Invalid pinned run ID');
    const response=await fetch(process.env.GITHUB_API_URL+'/repos/'+repo+'/actions/runs/'+id,{headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(15000)});
    if(!response.ok) throw new Error('Calibration source HTTP '+response.status);
    validateSource(read(input),await response.json(),id,repo);
  } else throw new Error('Unknown calibration command');
}
