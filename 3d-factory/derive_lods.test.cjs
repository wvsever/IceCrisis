'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {LEVELS,cutLevels,deriveLevels,verifyLevels,measure,unpack,modelAt}=require('./derive_lods.cjs');
const {levelsFixture}=require('./synthetic_levels_fixture.cjs');
const {fixture}=require('./synthetic_model_fixture.cjs');
const {revision}=require('./validate.cjs');
const manifest=require('./manifest.json');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const specOf=id=>manifest.assets.find(a=>a.id===id);
const descriptor=(id,bytes,origin='center')=>({id,revision:'a'.repeat(64),origin,source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(bytes)}});
const input=levelsFixture(),spec=specOf('ice-floe-a'),floe=descriptor('ice-floe-a',input);
const game=(id,type)=>fs.readFileSync(path.join(require('./factory_paths.cjs').ASSETS,'game/public/models',id+'.'+type));

test('levels are deterministic, within their limits, and leave the source alone',async()=>{
  const before=Buffer.from(input),{bytes,report}=await deriveLevels(input,spec,floe);
  assert.deepEqual(input,before);
  assert.deepEqual((await deriveLevels(input,spec,floe)).bytes,bytes);
  assert.equal(await verifyLevels(input,bytes,spec,floe,JSON.parse(JSON.stringify(report))),true);
  const [surface]=report.surfaces,[part]=unpack(bytes);
  assert.equal(surface.levels.length,3);assert.deepEqual(surface.rejected,[]);
  for(const [i,l] of surface.levels.entries()){
    assert.ok(l.triangles<=surface.triangles*LEVELS[i].share);
    assert.ok(l.quality.maxDeviation>0&&l.quality.relativeDeviation<=LEVELS[i].maxRelativeDeviation);
    assert.ok(l.quality.normalP95Degrees<=LEVELS[i].maxNormalP95Degrees);
    // The run-time choice never relies on less than the measured deviation.
    assert.ok(part.levels[i].error>=l.quality.maxDeviation&&part.levels[i].error>=l.estimatedError);
  }
  assert.deepEqual(report.estimates.map(e=>e.triangles),[surface.triangles,...surface.levels.map(l=>l.triangles)]);
  for(const e of report.estimates){
    assert.equal(e.drawCalls,1);assert.equal(e.indexBufferBytes,e.triangles*6);
    assert.equal(e.vertexBufferBytes,surface.vertices*32);
  }
  assert.equal(report.identity.sourceMasterSHA256,floe.source.sha256);
  assert.equal(report.identity.sourceRuntimeSHA256,sha(input));
  assert.equal(report.identity.derivedLevelsSHA256,sha(bytes));
  assert.equal(report.releaseReady,false);
  console.log('SYNTHETIC_LEVELS_EVIDENCE '+JSON.stringify(report));
  if(process.env.ARCTIC_LEVELS_REPORT)fs.writeFileSync(process.env.ARCTIC_LEVELS_REPORT,
    JSON.stringify({...report,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
});

test('the measurement finds a known deviation from either side and turned normals',()=>{
  // A square with a raised middle, against the flat square without it.
  const position=new Float32Array([0,0,0, 4,0,0, 4,4,0, 0,4,0, 2,2,1]);
  const normal=new Float32Array(Array(5).fill([0,0,1]).flat());
  const raised=Uint32Array.from([0,1,4,1,2,4,2,3,4,3,0,4]),flat=Uint32Array.from([0,1,2,0,2,3]);
  assert.equal(measure({position,normal,index:raised},flat).maxDeviation,1);
  // The other way round only samples of the raised side can see it.
  assert.equal(measure({position,normal,index:flat},raised).maxDeviation,1);
  const same=measure({position,normal,index:raised},raised);
  assert.deepEqual([same.maxDeviation,same.normalMaxDegrees],[0,0]);
  // Half of the square missing: its far corner is 4/sqrt(2) away.
  assert.ok(Math.abs(measure({position,normal,index:flat},flat.subarray(0,3)).maxDeviation-Math.SQRT1_2*4)<1e-9);
  // Two sheets back to back are not a turned normal; one missing sheet is.
  const both=new Float32Array([...position.subarray(0,12),...position.subarray(0,12)]);
  const sides=new Float32Array([...Array(4).fill([0,0,1]).flat(),...Array(4).fill([0,0,-1]).flat()]);
  const sheets=Uint32Array.from([...flat,4,6,5,4,7,6]);
  assert.equal(measure({position:both,normal:sides,index:sheets},sheets).normalMaxDegrees,0);
  assert.equal(measure({position:both,normal:sides,index:sheets},flat).normalP95Degrees,180);
});

test('a level over a declared limit is rejected with its measurement',async()=>{
  const limit=(i,change)=>LEVELS.map((l,k)=>k===i?{...l,...change}:l);
  for(const [change,reason] of [[{maxRelativeDeviation:1e-9},'surface deviation'],[{maxNormalP95Degrees:1e-9},'shading normals']]){
    const second=(await deriveLevels(input,spec,floe,limit(1,change))).report.surfaces[0];
    assert.equal(second.levels.length,1);
    assert.deepEqual(second.rejected.map(r=>[r.share,r.reasons]),[[.25,[reason]]]);
    assert.ok(second.rejected[0].quality.maxDeviation>0);
    const none=await deriveLevels(input,spec,floe,limit(0,change));
    assert.equal(none.report.status,'no-benefit');assert.deepEqual(unpack(none.bytes)[0].levels,[]);
  }
  const small=fixture(),r=(await deriveLevels(small,spec,descriptor('ice-floe-a',small))).report;
  assert.equal(r.surfaces[0].skipped,'too small');assert.equal(r.status,'no-benefit');
});

test('changed sources, levels, reports and foreign models are refused',async()=>{
  const {bytes,report}=await deriveLevels(input,spec,floe);
  await assert.rejects(deriveLevels(input,spec,{...floe,runtime:{sha256:'0'.repeat(64)}}),/digest mismatch/);
  const changed=Buffer.from(bytes);changed.writeUInt32LE(changed.readUInt32LE(changed.length-4)^1,changed.length-4);
  await assert.rejects(verifyLevels(input,changed,spec,floe,report),/Derived levels mismatch/);
  const forged=structuredClone(report);forged.surfaces[0].levels[0].quality.maxDeviation/=2;
  await assert.rejects(verifyLevels(input,bytes,spec,floe,forged),/report mismatch/);
  assert.throws(()=>modelAt(fixture(),unpack(bytes),1),/another model/);
  assert.throws(()=>unpack(bytes.subarray(0,bytes.length-4)),/Invalid levels file/);
});

test('real models: the same triangles as the game ships, broken ice within the limits, and lost fur cards refused',async()=>{
  // Read only. These are the owner-approved files, not candidates.
  const levels=(id,type)=>unpack(type?type:game(id,'levels'));
  // The broken ice: every level that the game ships stays within the limits, and its stored error covers the measured one.
  for(const id of ['ice-floe-a','ice-floe-b','ice-floe-c','ice-floe-d','ice-floe-e','iceberg']){
    const {rows:[cut]}=await cutLevels(game(id,'glb')),[ice]=levels(id);
    assert.equal(cut.hardEdges,true);assert.deepEqual(cut.rejected,[]);assert.equal(cut.levels.length,3);
    assert.equal(cut.vertices,ice.vertices);
    assert.deepEqual(cut.levels.map(l=>l.indices),ice.levels.map(l=>l.indices));
    for(const [i,l] of cut.levels.entries())assert.ok(ice.levels[i].error>=l.quality.maxDeviation,`${id} level ${i+1}`);
    console.log('REAL_LEVELS_EVIDENCE '+JSON.stringify({asset:id,levels:cut.levels.map(({indices,...l})=>l)}));
  }
  const bear=game('polar-bear-cub','glb'),b=await deriveLevels(bear,specOf('polar-bear-cub'),descriptor('polar-bear-cub',bear,'ground-center'));
  const shipped=levels('polar-bear-cub');
  assert.deepEqual(b.report.surfaces.map(s=>s.vertices),shipped.map(p=>p.vertices));
  assert.deepEqual(levels('',b.bytes)[0].levels.map(l=>l.indices),shipped[0].levels.map(l=>l.indices));
  const cards=b.report.surfaces[1];
  assert.equal(cards.levels.length,0);
  assert.ok(cards.rejected[0].reasons.includes('surface deviation'));
  // The simplifier's own estimate misses what the measurement sees.
  assert.ok(cards.rejected[0].quality.maxDeviation>4*cards.rejected[0].estimatedError);
  console.log('REAL_LEVELS_EVIDENCE '+JSON.stringify({asset:b.report.identity.assetId,estimates:b.report.estimates,surfaces:b.report.surfaces}));
});

test('the command writes a new directory only and reproduces it from the untouched candidate',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'arctic-levels-'));
  try{
    const blend=Buffer.from('BLENDER-v405 synthetic'),hex='c'.repeat(64);
    const m={schemaVersion:1,id:spec.id,revision:hex,author:'QA',license:'CC0',provenance:'synthetic',exporter:'node',units:manifest.units,
      orientation:manifest.coordinateSystem,origin:'center',runtime:{path:'model.glb',sha256:sha(input)},source:{path:'model.blend',sha256:sha(blend)},
      dependencies:[],collision:{type:'box',center:[0,0,0],size:[1,.5,1]}};
    m.revision=revision(m);
    const dir=path.join(root,m.revision),out=path.join(root,'out');fs.mkdirSync(dir);
    const files={'candidate.json':Buffer.from(JSON.stringify(m)),'model.glb':input,'model.blend':blend};
    for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join(dir,name),data);
    const run=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'derive_lods.cjs'),...args],{encoding:'utf8'});
    const made=run(dir,out);assert.equal(made.status,0,made.stderr);
    const verified=run('verify',dir,out);assert.equal(verified.status,0,verified.stderr);
    assert.equal(run(dir,out).status,1); // no overwrite
    assert.match(run(dir,path.join(__dirname,'derived')).stderr,/outside the repository/);
    const [file]=fs.readdirSync(out).filter(f=>f.endsWith('.levels')),damaged=fs.readFileSync(path.join(out,file));
    damaged[damaged.length-1]^=1;fs.writeFileSync(path.join(out,file),damaged);
    assert.match(run('verify',dir,out).stderr,/Derived levels mismatch/);
    assert.deepEqual(fs.readdirSync(dir).sort(),Object.keys(files).sort());
    for(const [name,data] of Object.entries(files))assert.deepEqual(fs.readFileSync(path.join(dir,name)),data);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
