import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { selectStaticBear, checkLevels, staticBuildStage, staticOutDir, checkStaticConfig, staticBearPlugin, legacyBuildPlugin, assertReleaseEligible } from './static-bear.mjs';

const commit='a'.repeat(40), revision='b'.repeat(64), gameCommit='c'.repeat(40);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function glb() {
  const json=Buffer.from(JSON.stringify({asset:{version:'2.0'}}));
  const size=Math.ceil(json.length/4)*4, bytes=Buffer.alloc(20+size,0x20);
  bytes.writeUInt32LE(0x46546c67,0); bytes.writeUInt32LE(2,4);
  bytes.writeUInt32LE(bytes.length,8); bytes.writeUInt32LE(size,12);
  bytes.writeUInt32LE(0x4e4f534a,16); json.copy(bytes,20);
  return bytes;
}
function levels() {
  const json=Buffer.from(JSON.stringify([{vertices:3,levels:[],fur:[]}]));
  const size=Math.ceil(json.length/4)*4, bytes=Buffer.alloc(4+size,0x20);
  bytes.writeUInt32LE(size,0); json.copy(bytes,4);
  return bytes;
}
function fixture(stage='DEV') {
  const bear=glb(), derivative=levels();
  const path='games/arctic-leap/development/assets/polar-bear-cub/integration/original/model.glb';
  const runtime={commit,path,sha256:digest(bear)};
  const dep={commit,path:path.replace(/\.glb$/,'.levels'),sha256:digest(derivative)};
  const record={stage,status:'VERIFIED_BYTES_ONLY',record:{revision,gameCommit},integrated:{runtime,dependencies:[dep]}};
  const calls=[];
  const read=(ref,file)=>{
    calls.push([ref,file]);
    if(file===runtime.path) return bear;
    if(file===dep.path) return derivative;
    if(ref===gameCommit && /game\/public\/models\/(arctic-fish|ice-floe-[a-e]|iceberg)\.(glb|levels)$/.test(file)) return file.endsWith('.glb')?glb():levels();
    if(ref===gameCommit && file.startsWith('games/arctic-leap/game/public/backdrops/fjord-')) return Buffer.from(file.endsWith('.png')?'\x89PNG':'RIFF0000WEBP','latin1');
  };
  return {stage,commit,gameCommit,read,resolve:()=>record,record,dep,bear,derivative,calls};
}
test('isolated DEV/TST static selections include only exact runtime pairs',()=>{
  for(const stage of ['DEV','TST']){
    const f=fixture(stage), selected=selectStaticBear(f);
    assert.equal(selected.files.size,21);
    assert.deepEqual(selected.files.get('models/polar-bear-cub.glb'),f.bear);
    assert.deepEqual(selected.files.get('models/polar-bear-cub.levels'),f.derivative);
    assert.equal(selected.receipt.assets['models/polar-bear-cub.glb'],digest(f.bear));
    assert.equal(selected.receipt.releaseEligible,false);
    assert.equal(selected.receipt.qualification,'UNVERIFIED');
    assert.equal(selected.receipt.stage,stage);
    assert.equal(selected.receipt.recordedGameCommit,stage==='TST'?gameCommit:null);
    assert.ok(!f.calls.some(([,path])=>path.includes('/public/models/polar-bear-cub')));
  }
});
test('missing, corrupt or cross-snapshot derivatives are rejected',()=>{
  const f=fixture(); f.record.integrated.dependencies=[];
  assert.throws(()=>selectStaticBear(f),/missing hash-bound/);
  const g=fixture(); g.dep.commit=gameCommit;
  assert.throws(()=>selectStaticBear(g),/missing hash-bound/);
  const h=fixture(); h.dep.sha256='0'.repeat(64);
  assert.throws(()=>selectStaticBear(h),/hash mismatch/);
  const broken=levels(); broken.writeUInt32LE(999,0);
  assert.throws(()=>checkLevels(broken),/invalid levels header/);
});
test('empty stage, unavailable companions and PRD fail closed',()=>{
  const f=fixture();
  assert.throws(()=>selectStaticBear({...f,resolve:()=>({stage:'DEV',status:'EMPTY'})}),/empty/);
  assert.throws(()=>selectStaticBear({...f,read:(c,p)=>c===gameCommit?undefined:f.read(c,p)}),/missing companion/);
  assert.throws(()=>selectStaticBear({...f,read:(c,p)=>p.includes('/backdrops/')?undefined:f.read(c,p)}),/missing backdrop/);
  assert.throws(()=>selectStaticBear({...f,stage:'PRD'}),/non-release/);
  assert.throws(assertReleaseEligible,/Production release blocked/);
});
test('only explicit static modes select staged packaging',()=>{
  const args={command:'build',mode:'production',env:{}};
  assert.equal(staticBuildStage(args),null);
  assert.equal(staticBuildStage({...args,mode:'bear-dev'}),'DEV');
  assert.equal(staticBuildStage({...args,mode:'bear-tst'}),'TST');
  assert.throws(()=>staticBuildStage({...args,mode:'bear-prd'}),/Production release blocked/);
  assert.throws(()=>staticBuildStage({...args,mode:'bear-dev',command:'serve'}),/static build modes/);
  assert.throws(()=>staticBuildStage({...args,mode:'bear-dev',env:{ARCTIC_LEAP_BEAR_STAGE:'TST'}}),/conflicting/);
});
test('stage output is fixed; public copying, SSR and symlinks are rejected',()=>{
  const root=mkdtempSync(join(tmpdir(),'arctic-stage-test-'));
  try {
    const config={root,publicDir:'',build:{outDir:staticOutDir('DEV'),copyPublicDir:false,emptyOutDir:true}};
    assert.equal(checkStaticConfig(config,'DEV',root),join(root,'dist-staged','dev'));
    assert.throws(()=>checkStaticConfig({...config,build:{...config.build,outDir:'dist'}},'DEV',root),/isolated/);
    assert.throws(()=>checkStaticConfig({...config,publicDir:'public'},'DEV',root),/copying/);
    assert.throws(()=>checkStaticConfig({...config,build:{...config.build,ssr:true}},'DEV',root),/SSR/);
    mkdirSync(join(root,'other'));
    symlinkSync(join(root,'other'),join(root,'dist-staged'),'dir');
    assert.throws(()=>checkStaticConfig(config,'DEV',root),/not a real directory/);
  } finally { rmSync(root,{recursive:true,force:true}); }
});
test('build emits stage receipt and marks title, without legacy bear or editable files',()=>{
  const selected=selectStaticBear(fixture('TST')), plugin=staticBearPlugin(selected), assets=[];
  plugin.generateBundle.call({emitFile(file){assets.push(file);}}, {}, {});
  assert.equal(assets.length,22);
  const receipt=JSON.parse(assets.find(file=>file.fileName==='build-stage.json').source);
  assert.equal(receipt.stage,'TST'); assert.equal(receipt.releaseEligible,false);
  assert.ok(!assets.some(file=>/\.blend$|stage\.json$/.test(file.fileName)&&file.fileName!=='build-stage.json'));
  assert.throws(()=>plugin.generateBundle.call({emitFile(){}},{},{'models/polar-bear-cub.glb':{}}),/collision/);
  const html='<title>Arctic Leap (greybox)</title><p>Prototype. The sounds are made by the game.</p>';
  assert.match(plugin.transformIndexHtml(html),/NON-RELEASE TST/);
  assert.match(legacyBuildPlugin().transformIndexHtml(html),/NON-RELEASE LEGACY/);
});
