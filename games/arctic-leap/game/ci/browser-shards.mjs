// Calibrated from successful hosted run 52398034460; estimates, not cached results.
// A skipped backend case still incurs discovery/worker overhead; its 5s weight is a
// scheduling estimate, never a substitute for actually executing the test.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { calibrationWeights, calibrationDigest } from './browser-calibration.mjs';
const weights = new Map([
  ['volume survives mute, pause, restart, exit and reload',14],
  ['proxy front, side, rear and gameplay-distance comparison',2],
  ['daylight atmosphere evidence at the starting floe',37],
  ['fur material renders under five fixed illumination and camera conditions',19],
  ['synthetic node base coat: webgl',2],
  ['synthetic node base coat: webgpu',5],
  ['canonical polar bear node coat: webgl',7],
  ['canonical polar bear node coat: webgpu',5],
  ['synthetic node fur lock and shadow: webgl',3],
  ['synthetic node fur lock and shadow: webgpu',5],
  ['jump, miss, swim, climb out and jump again',81],
  ['pause, focus loss, restart and exit',30],
  ['the mouse is captured, aims, and is released by pausing',16],
  ['awkward input: held keys, mixed mouse buttons and a refused capture',30],
  ['medium graphics draw the scene without shader errors, and the choice is kept',18],
  ['high graphics draw the scene without shader errors, and the choice is kept',24],
  ['a jump and a splash with every effect stay within the drawing budget',155],
  ['sound starts only after Start, and M mutes without dropping held keys',26],
  ['the game plays without sound where the browser has none',12],
  ['without ?debug nothing is measured or exposed',10],
  ['the built page carries the content policy and uses relative paths',15],
  ['the content policy lets textures inside a model through, and nothing from outside',1],
  ['GPU-06 isolated daylight illumination: webgl',5],
  ['GPU-06 isolated daylight illumination: webgpu',5],
  ['HUD exposes authoritative score, progress and charge without relying on colour',49],
  ['playable WebGL 2 context loss freezes simulation, restores drawing and releases sessions',46],
  ['VP-06 daylight scenery from two gameplay bearings on low',46],
  ['VP-06 daylight scenery from two gameplay bearings on high',97],
  ['GPU-02 shared TSL graph on actual webgl2',3],
  ['GPU-02 shared TSL graph on actual webgpu',5],
  ['the playable game consumes identical tick inputs across low and medium quality',122],
  ['the playable game replays a deliberate miss, swim and climb from its original spawn',124],
  ['the playable game catches one fish, scores once and ignores repeated snaps',90],
]);
const independentFiles = new Set(['e2e/graphics.spec.ts', 'e2e/input.spec.ts', 'e2e/page.spec.ts', 'e2e/runtime-replay.spec.ts', 'e2e/sound.spec.ts']);
const prefix = 'crosses all ten floes, catches fish and falls in once, with ';
const crossings = [prefix+'the models of the game',prefix+'temporary shapes'];
const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const key = t => JSON.stringify([t.project,t.file,t.listFile,t.titles]);
const title = t => t.titles.at(-1);
const replay = t => t.file === 'e2e/playthrough.spec.ts' && crossings.includes(title(t));
export function selector(t) {
  if (!t || typeof t.file !== 'string' || !/^e2e\/.+\.spec\.[cm]?[jt]sx?$/.test(t.file)
      || typeof t.listFile !== 'string' || !t.listFile || t.listFile.startsWith('/')
      || t.listFile.split('/').some(part => !part || part === '.' || part === '..')
      || !(t.file === t.listFile || t.file.endsWith('/' + t.listFile))
      || typeof t.project !== 'string' || !Array.isArray(t.titles) || !t.titles.length
      || [t.file,t.listFile,t.project,...t.titles].some(x => typeof x !== 'string' || /[\r\n›>]/.test(x))
      || /[\[\]]/.test(t.project) || t.titles.some(x => !x.trim()))
    throw new Error('Unrepresentable test identity: '+JSON.stringify(t));
  return (t.project ? '['+t.project+'] › ' : '') + [t.listFile,...t.titles].join(' › ');
}
function canonical(tests) {
  if (!Array.isArray(tests) || !tests.length) throw new Error('Empty browser inventory');
  const seen = new Set();
  for (const t of tests) {
    selector(t);
    if (seen.has(key(t))) throw new Error('Duplicate browser identity: '+key(t));
    seen.add(key(t));
  }
  return [...tests].sort((a,b)=>cmp(key(a),key(b)));
}
// Two shards with indivisible groups and asymmetric fixed work. Greedy is a
// deterministic upper bound; bounded subset-sum improves it without changing
// coverage or creating another runner. On oversized inventories use greedy.
export function balance(seconds,fixed) {
  if(seconds.length<2 || seconds.some(n=>!Number.isSafeInteger(n)||n<=0)
      || fixed.length!==2 || fixed.some(n=>!Number.isSafeInteger(n)||n<0))
    throw new Error('Invalid shard weights');
  const loads=[...fixed], assignment=[];
  for(const n of seconds) {
    const i=loads[0]<=loads[1]?0:1;
    assignment.push(i); loads[i]+=n;
  }
  // With very asymmetric fixed work, greedy can put every regular group on one
  // shard. Move the smallest group, with a stable tie break, to the empty one.
  if(!assignment.includes(0)||!assignment.includes(1)) {
    const from=assignment[0], to=1-from;
    let j=0;
    for(let i=1;i<seconds.length;i++) if(seconds[i]<seconds[j]) j=i;
    assignment[j]=to; loads[from]-=seconds[j]; loads[to]+=seconds[j];
  }
  const total=seconds.reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(total)||total>120000||seconds.length*(total+1)>2000000)
    return {assignment,loads};
  // Each sum records the first group that reached it. Descending iteration
  // prevents reusing a group; predecessor sums retain their first witness.
  const prev=new Int32Array(total+1).fill(-1);
  prev[0]=-2;
  for(let i=0;i<seconds.length;i++) {
    const n=seconds[i];
    for(let sum=total;sum>=n;sum--)
      if(prev[sum]===-1&&prev[sum-n]!==-1) prev[sum]=i;
  }
  let best=Math.max(...loads), chosen=-1;
  for(let sum=1;sum<total;sum++) {
    if(prev[sum]===-1) continue;
    const cost=Math.max(fixed[0]+sum,fixed[1]+total-sum);
    if(cost<best) { best=cost; chosen=sum; }
  }
  if(chosen===-1) return {assignment,loads};
  const improved=new Array(seconds.length).fill(1);
  let sum=chosen;
  while(sum>0) {
    const i=prev[sum];
    improved[i]=0; sum-=seconds[i];
  }
  return {assignment:improved,loads:[fixed[0]+chosen,fixed[1]+total-chosen]};
}

// Preserve a deterministic feasible upper bound and refine it with bounded
// branch-and-bound. The bound is on search nodes, not wall-clock time, so all
// runners produce the same plan. A capped search never worsens the seed.
export function balanceThree(seconds,fixed) {
  if(seconds.length<3||seconds.some(n=>!Number.isSafeInteger(n)||n<=0)||
     fixed.length!==3||fixed.some(n=>!Number.isSafeInteger(n)||n<0)||
     !Number.isSafeInteger(seconds.reduce((a,b)=>a+b,0)+fixed.reduce((a,b)=>a+b,0)))
    throw new Error('Invalid three-lane weights');
  const loads=[...fixed], assignment=[];
  for(const [j,n] of seconds.entries()) {
    const i=j<3?j:loads.indexOf(Math.min(...loads));
    assignment.push(i); loads[i]+=n;
  }
  let best={assignment:[...assignment],loads:[...loads]}, cost=Math.max(...loads);
  if(seconds.length>64) return best;
  const total=loads.reduce((a,b)=>a+b,0), lower=Math.ceil(total/3);
  const current=[...fixed], counts=[0,0,0], path=[];
  let nodes=0;
  function search(index) {
    if(++nodes>50000||cost===lower||Math.max(...current)>=cost) return;
    if(counts.filter(n=>!n).length>seconds.length-index) return;
    if(index===seconds.length) {
      cost=Math.max(...current);
      best={assignment:[...path],loads:[...current]};
      return;
    }
    const seen=new Set(), n=seconds[index];
    const lanes=[0,1,2].sort((a,b)=>current[a]-current[b]||a-b);
    for(const lane of lanes) {
      const signature=current[lane]+':'+(counts[lane]>0);
      if(seen.has(signature)) continue;
      seen.add(signature);
      if(current[lane]+n>=cost) continue;
      current[lane]+=n; counts[lane]++; path.push(lane);
      search(index+1);
      path.pop(); counts[lane]--; current[lane]-=n;
      if(nodes>50000||cost===lower) break;
    }
  }
  search(0);
  return best;
}

export function profileLayout(profile) {
  if(![2,3,4,5].includes(profile)) throw new Error('Browser runner profile must be 2, 3, 4 or 5');
  // Four runners: dedicate one lane to the canonical crossing and pack
  // the shorter proxy crossing with a third independently balanced regular lane.
  const regular=profile>=4?3:2;
  return {regular,crossingLanes:profile===2?[1,2]:profile===3?[3,2]:profile===4?[4,3]:[4,5]};
}

export function plan(tests,profile=2,calibration=null) {
  const observed=calibrationWeights(calibration);
  const estimate=t=>observed.get(key(t))??weights.get(title(t))??60;
  const layout=profileLayout(profile);
  const all=canonical(tests);
  const fixed=crossings.map(name=>all.filter(t=>replay(t)&&title(t)===name));
  if(fixed.some(x=>x.length!==1)) throw new Error('Exactly one mandatory crossing of each kind required');
  const crossingSeconds=[observed.get(key(fixed[0][0]))??447,observed.get(key(fixed[1][0]))??147];
  const fixedLoads=Array.from({length:layout.regular},(_,i)=>i===0?31:0), groups=new Map();
  for(const [index,lane] of layout.crossingLanes.entries()) {
    if(lane<=layout.regular) fixedLoads[lane-1]+=crossingSeconds[index];
  }
  for(const t of all.filter(t=>!replay(t))) {
    // Only reviewed independent top-level tests are split. If a reviewed file
    // introduces nested suites, keep the entire file together conservatively.
    const canSplit=independentFiles.has(t.file)&&all.filter(x=>x.file===t.file&&x.project===t.project).every(x=>x.titles.length===1);
    const group=canSplit ? key(t) : JSON.stringify([t.project,t.file]);
    if(!groups.has(group)) groups.set(group,[]);
    groups.get(group).push(t);
  }
  const ranked=[...groups].map(([group,items])=>({group,items,seconds:items.reduce((n,t)=>n+estimate(t),0)}))
    .sort((a,b)=>b.seconds-a.seconds||cmp(a.group,b.group));
  if(ranked.length<layout.regular) throw new Error('Not enough independent regular groups');
  let assignment,loads;
  if(layout.regular===2) ({assignment,loads}=balance(ranked.map(g=>g.seconds),fixedLoads));
  else ({assignment,loads}=balanceThree(ranked.map(g=>g.seconds),fixedLoads));
  const shards=Array.from({length:layout.regular},()=>[]);
  for(let i=0;i<ranked.length;i++) shards[assignment[i]].push(...ranked[i].items);
  if(shards.some(s=>!s.length)) throw new Error('Empty regular shard');
  const estimatedSeconds=[...loads,...new Array(profile-layout.regular).fill(0)];
  for(const [index,lane] of layout.crossingLanes.entries()) {
    if(lane>layout.regular) estimatedSeconds[lane-1]=crossingSeconds[index];
  }
  return {version:3,profile,crossingLanes:layout.crossingLanes,sourceRun:calibration?.runId??'52398034460',calibrationDigest:calibrationDigest(calibration),unknownTestSeconds:60,estimatedSeconds,
    fixedCrossings:fixed.map(x=>x[0]),regular:shards.map(canonical)};
}
// Comparative estimates are scheduling advice only. They are not a hosted
// benchmark and do not account for queue wait, browser startup or retries.
export function compareProfiles(tests,calibration=null) {
  const profiles=[];
  for(const profile of [2,3,4,5]) {
    const p=plan(tests,profile,calibration);
    profiles.push({profile,estimatedLaneSeconds:p.estimatedSeconds,
      estimatedCriticalPathSeconds:Math.max(...p.estimatedSeconds),
      estimatedWorkSeconds:p.estimatedSeconds.reduce((a,b)=>a+b,0)});
  }
  return {version:1,calibrationDigest:calibrationDigest(calibration),profiles,
    note:'Test and simulation estimates only; no queue, provisioning, build, artifact or final-gate latency included.'};
}
export function verify(p,selected,shard,kind='regular') {
  const layout=profileLayout(p.profile);
  if(!['regular','crossing'].includes(kind)) throw new Error('Invalid selection kind');
  if(kind==='regular'&&(!Number.isInteger(shard)||shard<1||shard>layout.regular)) throw new Error('Invalid regular shard');
  if(kind==='crossing'&&![1,2].includes(shard)) throw new Error('Invalid crossing');
  const expected=kind==='crossing'?[p.fixedCrossings[shard-1]]:p.regular[shard-1];
  if(JSON.stringify(canonical(expected).map(key))!==JSON.stringify(canonical(selected).map(key)))
    throw new Error('Selected Playwright tests differ from planned shard');
}
// Verify all lanes independently at the final gate, including re-computation
// from each lane's complete discovery rather than trusting its reported plan.
export function verifyRun(profile,read,calibration=null) {
  const layout=profileLayout(profile);
  const expected=plan(read('discovery-1.json'),profile,calibration);
  for(let lane=1;lane<=profile;lane++) {
    const actual=read('plan-'+lane+'.json');
    if(JSON.stringify(actual)!==JSON.stringify(expected)||
       JSON.stringify(plan(read('discovery-'+lane+'.json'),profile,calibration))!==JSON.stringify(expected))
      throw new Error('Inconsistent complete inventory or plan on lane '+lane);
    if(lane<=layout.regular) {
      verify(expected,read('preflight-'+lane+'.json'),lane);
      verify(expected,read('selected-'+lane+'.json'),lane);
    }
    const crossing=layout.crossingLanes.indexOf(lane)+1;
    if(crossing) verify(expected,read('crossing-'+crossing+'.json'),crossing,'crossing');
  }
  return expected;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [mode,input,output,shardText,list,profileText,calibrationFile]=process.argv.slice(2), shard=Number(shardText);
  const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
  if(mode==='plan') {
    const profile=Number(profileText??2), layout=profileLayout(profile);
    if(!Number.isInteger(shard)||shard<1||shard>profile) throw new Error('Invalid lane');
    const p=plan(read(input),profile,calibrationFile?read(calibrationFile):null);
    fs.writeFileSync(output,JSON.stringify(p,null,2)+'\n');
    if(shard<=layout.regular) fs.writeFileSync(list,p.regular[shard-1].map(selector).join('\n')+'\n');
    console.log('Estimated lane seconds (not measured):',p.estimatedSeconds);
  } else if(mode==='compare') {
    const report=compareProfiles(read(input),shardText?read(shardText):null);
    fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
    if(process.env.GITHUB_STEP_SUMMARY) {
      const lines=['## Estimated browser profile comparison','','| Runners | Critical path (s) | Test work (s) |','| ---: | ---: | ---: |',...report.profiles.map(p=>'| '+p.profile+' | '+p.estimatedCriticalPathSeconds+' | '+p.estimatedWorkSeconds+' |'),'',report.note,''];
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,lines.join('\n')+'\n');
    }
  } else if(mode==='verify') verify(read(input),read(output),shard,list??'regular');
  else if(mode==='verify-run') verifyRun(Number(output),name=>read(input+'/'+name),shardText?read(shardText):null);
  else throw new Error('Unknown command');
}
