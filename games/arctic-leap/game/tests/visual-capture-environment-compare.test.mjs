import { describe, expect, test } from 'vitest';
import { compareEnvironment, validateEnvironmentReceipts } from '../e2e/visual-capture-environment-compare.mjs';
import { sha256 } from '../e2e/runtime-evidence.mjs';
import { verifyCaptureProvenance } from '../e2e/visual-provenance.mjs';

function fixture() {
  const head='a'.repeat(40), hash='b'.repeat(64), revision='c'.repeat(64);
  const files=['polar-bear-cub','arctic-fish','ice-floe-a','ice-floe-b','iceberg']
    .flatMap(id=>['glb','levels'].map(ext=>({path:'models/'+id+'.'+ext,bytes:42,sha256:hash})));
  const settings={seed:20261227,backend:'webgpu',quality:'low',light:'daylight',camera:'wide',
    viewport:{width:1920,height:1080},dpr:1,model:{stage:'legacy-approved',revision,sha256:hash}};
  const slice={id:'landscape-daylight-low',seed:settings.seed,quality:settings.quality,light:settings.light,camera:settings.camera};
  const p={id:'env-spawn-clean',tick:0,hud:false,targets:['ice'],labels:['spawn']};
  const plan={version:1,slice,settings,cases:[p],unsupported:[]};
  const frame={state:{tick:0},camera:{tick:0,resolved:{x:1}},desiredCamera:{profile:'wide'},aim:{yaw:0},
    context:'webgpu',drawn:{renderer:'WebGPU',quality:'low',main:{calls:1,triangles:1}},
    graphics:{backend:'webgpu',phase:'ready',startup:{requested:'webgpu',selected:'webgpu',reason:'native-webgpu'},
      gpuStage:'ready',gpuFramesCompleted:1,nodePresentedFrames:1,
      rendererIdentity:{threeRevision:'188',adapter:{architecture:'swiftshader'},device:{features:[],maxTextureDimension2D:8192,maxBindGroups:4}}}};
  const c={id:p.id,tick:0,hud:false,file:p.id+'.png',bytes:100,sha256:hash,width:1920,height:1080,
    stateSha256:sha256(JSON.stringify(frame.state)),frame};
  const run={captureProtocol:1,status:'captured',checkout:head,commit:head,settings,courseSha256:hash,tapeSha256:hash,
    assets:{digest:hash},browser:'Chromium',userAgent:'test',host:{platform:'linux',architecture:'x64'},
    stageManifest:{schemaVersion:1,stage:'LEGACY',releaseEligible:false,qualification:'UNVERIFIED'},stageManifestSha256:hash,
    build:{status:'hashed-static-build',commit:head,digest:hash,files:[...files,{path:'build-stage.json',bytes:42,sha256:hash}]},
    runtimeAssets:{status:'response-bytes-matched',sessions:[{count:files.length,digest:hash,files}]},captures:[c]};
  run.provenance=verifyCaptureProvenance(run,run.build,run.runtimeAssets,{expectedHead:head,expectedBackend:'webgpu',requireSoftware:false});
  const index={version:1,slice,checkout:head,settings,planSha256:sha256(JSON.stringify(plan)),courseSha256:hash,tapeSha256:hash,
    assetsDigest:hash,engineReceipt:'originals/capture-run.json',unsupported:[],cases:[{
      id:c.id,tick:c.tick,hud:c.hud,file:'originals/'+c.file,sha256:c.sha256,bytes:c.bytes,width:c.width,height:c.height,
      stateSha256:c.stateSha256,camera:c.frame.camera,actualBackend:'webgpu',intendedTargets:p.targets,witness:null,visualDisposition:'unreviewed'}]};
  return {plan,index,run};
}
describe('environment receipt binding (synthetic metadata, not visual evidence)',()=>{
  test('validates matching plan, index and provenance',()=>{
    const f=fixture();
    expect(validateEnvironmentReceipts(f.plan,f.index,f.run)).toEqual(f);
  });
  test.each([
    f=>{f.index.planSha256='wrong'},
    f=>{f.index.cases[0].file='../escape.png'},
    f=>{f.index.cases.push(f.index.cases[0])},
    f=>{f.run.captures=[]},
    f=>{f.index.cases[0].sha256='d'.repeat(64)},
    f=>{f.run.captures[0].frame.context='webgl2'},
    f=>{f.run.provenance.frames[0].renderer='wrong'},
  ])('rejects invalid receipt',mutate=>{
    const f=fixture();mutate(f);
    expect(()=>validateEnvironmentReceipts(f.plan,f.index,f.run)).toThrow();
  });
});
describe('strict environmental comparison',()=>{
  test('allows new checkout and build without claiming visual improvement',()=>{
    const before=fixture(),after=structuredClone(before);
    after.run.checkout='d'.repeat(40);after.run.build.digest='e'.repeat(64);
    after.run.captures[0].sha256='f'.repeat(64);
    const result=compareEnvironment(before,after);
    expect(result.status).toBe('matched-for-review');
    expect(result.frames[0].identicalPng).toBe(false);
    expect(result.visualInspection).toBe('NOT_ATTESTED');
  });
  test.each([
    f=>{f.run.settings.light='aurora'},
    f=>{f.run.settings.quality='high'},
    f=>{f.run.settings.backend='webgl2'},
    f=>{f.run.settings.model.revision='d'.repeat(64)},
    f=>{f.run.settings.viewport.width=640},
    f=>{f.run.tapeSha256='other'},
    f=>{f.run.captures[0].stateSha256='other'},
    f=>{f.run.captures[0].frame.camera.resolved.x=2},
    f=>{f.run.provenance.frames[0].adapter.architecture='other'},
    f=>{f.run.captures=[]},
  ])('rejects unmatched comparison',mutate=>{
    const a=fixture(),b=structuredClone(a);mutate(b);
    expect(()=>compareEnvironment(a,b)).toThrow('Environmental comparison');
  });
  test('requires an exact declared non-bear asset change',()=>{
    const a=fixture(),b=structuredClone(a);
    b.run.runtimeAssets.sessions[0].files.find(f=>f.path==='models/iceberg.glb').sha256='d'.repeat(64);
    expect(()=>compareEnvironment(a,b)).toThrow('undeclared');
    expect(compareEnvironment(a,b,['models/iceberg.glb']).changedAssets[0].path).toBe('models/iceberg.glb');
    expect(()=>compareEnvironment(a,b,['models/iceberg.glb','models/ice-floe-a.glb'])).toThrow();
    expect(()=>compareEnvironment(a,b,['models/polar-bear-cub.glb'])).toThrow();
  });
});
