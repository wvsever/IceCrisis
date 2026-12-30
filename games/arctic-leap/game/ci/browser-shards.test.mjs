import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,verify,selector,balance,balanceThree,profileLayout,verifyRun,compareProfiles} from './browser-shards.mjs';
const t=(file,title,project='')=>({file:'e2e/'+file+'.spec.ts',listFile:file+'.spec.ts',project,titles:Array.isArray(title)?title:[title]});
const prefix='crosses all ten floes, catches fish and falls in once, with ';
const fixtures=[
  t('playthrough',prefix+'the models of the game'),t('playthrough',prefix+'temporary shapes'),
  t('game','a jump and a splash with every effect stay within the drawing budget'),
  t('game','jump, miss, swim, climb out and jump again'),
  t('game','new game test'),t('new',['serial group','first']),t('new',['serial group','second']),
  t('other','new test'),t('third','new test')
];
test('deterministic partition covers every discovered test exactly once',()=>{
  const p=plan(fixtures);
  assert.deepEqual(p,plan([...fixtures].reverse()));
  const all=[...p.fixedCrossings,...p.regular.flat()];
  assert.equal(all.length,fixtures.length);
  assert.deepEqual(new Set(all.map(selector)),new Set(fixtures.map(selector)));
  assert.equal(p.fixedCrossings[0].titles[0],prefix+'the models of the game');
  assert.equal(p.fixedCrossings[1].titles[0],prefix+'temporary shapes');
  assert.ok(p.regular.some(s=>s.some(t=>t.titles[0].startsWith('a jump and a splash'))));
  assert.ok(p.regular.some(s=>s.filter(t=>t.file==='e2e/new.spec.ts').length===2));
});
test('selection verification rejects lost, extra and duplicated tests',()=>{
  const p=plan(fixtures);
  verify(p,[...p.regular[0]].reverse(),1);
  assert.throws(()=>verify(p,p.regular[0].slice(1),1));
  assert.throws(()=>verify(p,[...p.regular[0],p.regular[1][0]],1));
  assert.throws(()=>verify(p,[...p.regular[0],p.regular[0][0]],1));
});
test('invalid inventories fail closed',()=>{
  assert.throws(()=>plan(fixtures.slice(1)));
  assert.throws(()=>plan([...fixtures,fixtures[0]]));
  assert.throws(()=>selector(t('game','ambiguous › title')));
  assert.equal(selector(t('other',['suite','test'],'chromium')),'[chromium] › other.spec.ts › suite › test');
});

test('selectors use the Playwright root, not the invocation directory',()=>{
  const item=t('game','test');
  assert.equal(selector(item),'game.spec.ts › test');
  assert.equal(selector({...item,listFile:'e2e/game.spec.ts'}),'e2e/game.spec.ts › test');
  assert.throws(()=>selector({...item,listFile:'../game.spec.ts'}));
  assert.throws(()=>selector({...item,listFile:'other.spec.ts'}));
});

test('reviewed runtime replay cases distribute individually without dropping cases',()=>{
  const replays=[
    t('runtime-replay','the playable game consumes identical tick inputs across low and medium quality'),
    t('runtime-replay','the playable game replays a deliberate miss, swim and climb from its original spawn'),
    t('runtime-replay','the playable game catches one fish, scores once and ignores repeated snaps')
  ];
  const p=plan([...fixtures,...replays]);
  assert.ok(p.regular.every(s=>s.some(x=>x.file==='e2e/runtime-replay.spec.ts')));
  assert.equal(p.regular.flat().filter(x=>x.file==='e2e/runtime-replay.spec.ts').length,3);
  assert.equal(p.sourceRun,'52398034460');
  const nested=plan([...fixtures,...replays,t('runtime-replay',['serial','new test'])]);
  assert.ok(nested.regular.some(s=>s.filter(x=>x.file==='e2e/runtime-replay.spec.ts').length===4));
});
test('crossing selection must match the one mandatory case exactly',()=>{
  const p=plan(fixtures);
  verify(p,[p.fixedCrossings[0]],1,'crossing');
  assert.throws(()=>verify(p,[p.fixedCrossings[1]],1,'crossing'));
  assert.throws(()=>verify(p,p.fixedCrossings,1,'crossing'));
  assert.throws(()=>verify(p,[],1,'crossing'));
});

test('bounded optimizer strictly improves a greedy counterexample and preserves every group',()=>{
  const seconds=[155,124,122,90,81,60,60,60,60,60,60,60,60];
  const fixed=[478,147];
  const result=balance(seconds,fixed);
  assert.deepEqual(result,balance(seconds,fixed));
  assert.equal(result.assignment.length,seconds.length);
  assert.ok(result.assignment.every(i=>i===0||i===1));
  assert.deepEqual(result.loads,fixed.map((n,i)=>n+seconds.reduce((sum,w,j)=>sum+(result.assignment[j]===i?w:0),0)));
  assert.equal(Math.max(...result.loads),839);
  assert.ok(Math.max(...result.loads)<868);
});
test('optimal estimated makespan agrees with exhaustive search for small group sets',()=>{
  for(const seconds of [[1,2],[60,60,60],[155,124,122,90,81,60],[7,2,11,3,5,13]]) {
    for(const fixed of [[478,147],[10,10],[0,100]]) {
      let best=Infinity;
      for(let mask=1;mask<(1<<seconds.length)-1;mask++) {
        const loads=[...fixed];
        seconds.forEach((n,j)=>loads[(mask>>j)&1]+=n);
        best=Math.min(best,Math.max(...loads));
      }
      const result=balance(seconds,fixed);
      assert.equal(Math.max(...result.loads),best);
      assert.ok(result.assignment.includes(0)&&result.assignment.includes(1));
    }
  }
});
test('oversized planning falls back to bounded deterministic nonempty allocation',()=>{
  const seconds=[120001,120002,120003];
  const result=balance(seconds,[1000000,0]);
  assert.deepEqual(result,balance(seconds,[1000000,0]));
  assert.ok(result.assignment.includes(0)&&result.assignment.includes(1));
  assert.equal(result.loads[0]+result.loads[1],1360006);
  assert.throws(()=>balance([60],[0,0]));
  assert.throws(()=>balance([60,0],[0,0]));
});

test('all profiles partition every identity exactly once and keep grouped tests together',()=>{
  for(const profile of [2,3,4,5]) {
    const p=plan(fixtures,profile), layout=profileLayout(profile);
    assert.deepEqual(p,plan([...fixtures].reverse(),profile));
    assert.equal(p.regular.length,layout.regular);
    assert.equal(p.estimatedSeconds.length,profile);
    assert.deepEqual(p.crossingLanes,profile===2?[1,2]:profile===3?[3,2]:profile===4?[4,3]:[4,5]);
    assert.deepEqual([...p.fixedCrossings,...p.regular.flat()].map(selector).sort(),fixtures.map(selector).sort());
    assert.ok(p.regular.every(s=>s.length));
    assert.ok(p.regular.some(s=>s.filter(x=>x.file==='e2e/new.spec.ts').length===2));
  }
  assert.throws(()=>plan(fixtures,6));
  assert.throws(()=>plan(fixtures.slice(0,4),5));
});
test('final gate rejects missing, stale or substituted lane evidence across all profiles',()=>{
  for(const profile of [2,3,4,5]) {
    const p=plan(fixtures,profile), files=new Map();
    for(let i=1;i<=profile;i++) {
      files.set('discovery-'+i+'.json',fixtures);
      files.set('plan-'+i+'.json',p);
      if(i<=p.regular.length) {
        files.set('selected-'+i+'.json',p.regular[i-1]);
        files.set('preflight-'+i+'.json',p.regular[i-1]);
      }
    }
    files.set('crossing-1.json',[p.fixedCrossings[0]]);
    files.set('crossing-2.json',[p.fixedCrossings[1]]);
    const read=name=>{if(!files.has(name)) throw new Error('missing '+name);return files.get(name);};
    assert.deepEqual(verifyRun(profile,read),p);
    for(const name of ['plan-'+profile+'.json','discovery-'+profile+'.json','selected-1.json','preflight-1.json','crossing-2.json']) {
      const saved=files.get(name); files.delete(name);
      assert.throws(()=>verifyRun(profile,read));
      files.set(name,saved);
    }
    files.set('crossing-2.json',[p.fixedCrossings[0]]);
    assert.throws(()=>verifyRun(profile,read));
    files.set('crossing-2.json',[p.fixedCrossings[1]]);
    files.set('discovery-'+profile+'.json',[...fixtures,t('new','extra test')]);
    assert.throws(()=>verifyRun(profile,read));
  }
});

test('three-runner profile isolates the canonical crossing and accounts for the shared proxy crossing',()=>{
  const p=plan(fixtures,3);
  assert.deepEqual(p.crossingLanes,[3,2]);
  assert.equal(p.estimatedSeconds[2],447);
  assert.equal(p.estimatedSeconds.reduce((a,b)=>a+b,0),plan(fixtures,2).estimatedSeconds.reduce((a,b)=>a+b,0));
  assert.ok(p.estimatedSeconds[1]>=147);
  assert.deepEqual(p.fixedCrossings,plan(fixtures,5).fixedCrossings);
});

test('four-runner layout balances regular work across three lanes and shares only the proxy crossing',()=>{
  const p=plan(fixtures,4);
  assert.deepEqual(profileLayout(4),{regular:3,crossingLanes:[4,3]});
  assert.equal(p.regular.length,3);
  assert.equal(p.estimatedSeconds[3],447);
  assert.ok(p.estimatedSeconds[2]>147);
  assert.equal(p.estimatedSeconds.reduce((a,b)=>a+b,0),plan(fixtures,5).estimatedSeconds.reduce((a,b)=>a+b,0));
  assert.deepEqual(p.fixedCrossings,plan(fixtures,5).fixedCrossings);
  assert.deepEqual(p,plan([...fixtures].reverse(),4));
});
test('four-runner shared proxy layout can shorten the estimated critical path without adding runners',()=>{
  const seconds=[183,211,194,126,122,121,113,108,51,41,40,36,33,28,25,24,21,17,16,15,12,10,10,9,8,7,4,3,2,2,1].sort((a,b)=>b-a);
  const old=balance(seconds,[31,0]);
  const next=balanceThree(seconds,[31,0,185]);
  assert.ok(Math.max(...next.loads,634)<Math.max(...old.loads,634,185));
  assert.equal(next.loads.reduce((a,b)=>a+b,0),old.loads.reduce((a,b)=>a+b,0)+185);
});

test('bounded three-way balancing improves the seeded greedy critical path',()=>{
  const seconds=[155,124,122,97,90,81,60,60,60], fixed=[31,0,0];
  const result=balanceThree(seconds,fixed);
  assert.deepEqual(result,balanceThree(seconds,fixed));
  assert.equal(Math.max(...result.loads),301);
  assert.equal(result.assignment.length,seconds.length);
  assert.equal(new Set(result.assignment).size,3);
  assert.deepEqual(result.loads,fixed.map((n,i)=>n+seconds.reduce((a,b,j)=>a+(result.assignment[j]===i?b:0),0)));
});
test('three-way search matches exhaustive small allocations and bounds large inputs',()=>{
  for(const seconds of [[1,2,3],[8,7,6,5,4,3,2],[9,9,7,3,2,1]]) {
    for(const fixed of [[0,0,0],[31,0,0],[2,5,8]]) {
      let best=Infinity;
      for(let mask=0;mask<3**seconds.length;mask++) {
        const loads=[...fixed], used=new Set();
        let m=mask;
        for(const n of seconds) {const lane=m%3;m=Math.floor(m/3);loads[lane]+=n;used.add(lane);}
        if(used.size===3) best=Math.min(best,Math.max(...loads));
      }
      assert.equal(Math.max(...balanceThree(seconds,fixed).loads),best);
    }
  }
  const weights=new Array(100).fill(60);
  const result=balanceThree(weights,[31,0,0]);
  assert.equal(result.assignment.length,100);
  assert.equal(result.loads.reduce((a,b)=>a+b,0),6031);
  assert.equal(new Set(result.assignment).size,3);
  assert.throws(()=>balanceThree([1,2],[0,0,0]));
});
test('profile comparison preserves equal estimated work across all four choices',()=>{
  const result=compareProfiles(fixtures);
  assert.deepEqual(result.profiles.map(p=>p.profile),[2,3,4,5]);
  assert.equal(new Set(result.profiles.map(p=>p.estimatedWorkSeconds)).size,1);
  for(const p of result.profiles) assert.equal(p.estimatedCriticalPathSeconds,Math.max(...p.estimatedLaneSeconds));
});
