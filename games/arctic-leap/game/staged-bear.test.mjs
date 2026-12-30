import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkGlb, selectStagedBear, configuredBear, stagedBearPlugin } from './staged-bear.mjs';

const commit = 'a'.repeat(40), revision = 'b'.repeat(64);
function glb(doc = {asset:{version:'2.0'}}) {
  const json = Buffer.from(JSON.stringify(doc));
  const size = Math.ceil(json.length/4)*4;
  const bytes = Buffer.alloc(20+size,0x20);
  bytes.writeUInt32LE(0x46546c67,0); bytes.writeUInt32LE(2,4);
  bytes.writeUInt32LE(bytes.length,8); bytes.writeUInt32LE(size,12);
  bytes.writeUInt32LE(0x4e4f534a,16); json.copy(bytes,20);
  return bytes;
}
function fixture(stage='DEV') {
  const bytes=glb(), sha256=createHash('sha256').update(bytes).digest('hex');
  const record={revision,gameCommit:commit};
  const resolve=()=>({stage,status:'VERIFIED_BYTES_ONLY',record,integrated:{runtime:{commit,path:'bear.glb',sha256}}});
  return {stage,commit,read:()=>bytes,resolve,bytes};
}
test('exact selected DEV and TST runtime bytes, not a copied legacy model',()=>{
  for (const stage of ['DEV','TST']) {
    const f=fixture(stage), selected=selectStagedBear(f);
    assert.deepEqual(selected.bytes,f.bytes);
    assert.equal(selected.revision,revision);
    assert.equal(selected.file,'__staged-bear-'+selected.runtimeHash+'.glb');
    assert.equal(selected.gameCommit,stage==='TST'?commit:undefined);
  }
});
test('missing or empty stage and corrupt readback are refused',()=>{
  const f=fixture();
  assert.throws(()=>selectStagedBear({...f,resolve:()=>({stage:'DEV',status:'EMPTY'})}),/empty/);
  assert.throws(()=>selectStagedBear({...f,read:()=>Buffer.from('other')}),/hash mismatch/);
  assert.throws(()=>selectStagedBear({...f,stage:'PRD'}),/only DEV or TST/);
  assert.throws(()=>selectStagedBear({...f,commit:'main'}),/exact selection commit/);
});
test('malformed GLB and URI-backed resources rejected',()=>{
  assert.throws(()=>checkGlb(Buffer.from('not glb')),/invalid GLB/);
  assert.throws(()=>checkGlb(glb({asset:{version:'2.0'},images:[{uri:'https://example.com/a.png'}]})),/URI-backed/);
  const broken=glb(); broken.writeUInt32LE(999,12);
  assert.throws(()=>checkGlb(broken),/chunk length/);
  checkGlb(glb());
});
test('legacy mode unchanged; stage environment forbidden for build, preview or drafts',()=>{
  const args={command:'serve',isPreview:false,drafts:[],sounds:[],env:{}};
  assert.equal(configuredBear(args),null);
  const staged={...args,env:{ARCTIC_LEAP_BEAR_STAGE:'DEV'}};
  assert.throws(()=>configuredBear({...staged,command:'build'}),/development-server only/);
  assert.throws(()=>configuredBear({...staged,isPreview:true}),/development-server only/);
  assert.throws(()=>configuredBear({...staged,drafts:['polar-bear-cub']}),/remove local drafts/);
  assert.throws(()=>configuredBear({...args,env:{ARCTIC_LEAP_BEAR_COMMIT:commit}}),/explicit DEV or TST/);
});
test('middleware serves only hash-addressed bytes and blocks non-loopback hosts',()=>{
  const selected=selectStagedBear(fixture()), plugin=stagedBearPlugin(selected);
  assert.throws(()=>plugin.configureServer({config:{server:{host:true}}}),/non-loopback/);
  let handler;
  plugin.configureServer({config:{server:{}},middlewares:{use(fn){handler=fn;}}});
  let forwarded=0, body, headers={};
  const response={setHeader(k,v){headers[k]=v;},end(v){body=v;}};
  handler({url:'/models/polar-bear-cub.glb',method:'GET'},response,()=>forwarded++);
  assert.equal(forwarded,1);
  handler({url:'/models/'+selected.file,method:'GET'},response,()=>forwarded++);
  assert.deepEqual(body,selected.bytes);
  assert.equal(headers['Cache-Control'],'no-store');
  assert.match(plugin.transformIndexHtml('Prototype. The sounds are made by the game.'),/NON-RELEASE DEV/);
});
