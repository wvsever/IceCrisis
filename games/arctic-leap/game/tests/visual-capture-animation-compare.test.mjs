import { describe, expect, test } from 'vitest';
import { compareAnimation } from '../e2e/visual-capture-animation-compare.mjs';

function pair() {
  const capture = { id:'animation-locomotion-00001',tick:1,hud:false,stateSha256:'state',
    file:'animation-locomotion-00001.png',sha256:'old',frame:{camera:{tick:1},desiredCamera:{profile:'steady'}} };
  const run = { settings:{backend:'webgpu',model:{revision:'old'}},courseSha256:'course',tapeSha256:'tape',
    browser:'chromium',userAgent:'test',host:{platform:'linux'},checkout:'old',captures:[capture],
    provenance:{frames:[{actualBackend:'webgpu',renderer:'software',threeRevision:'188',environment:'software-observed',
      adapter:{vendor:'software'},device:{features:[]}}]} };
  const before={run,index:{scenario:'locomotion',planSha256:'plan'}},after=structuredClone(before);
  after.run.checkout='new';
  after.run.settings.model.revision='new';
  after.run.captures[0].sha256='new';
  return {before,after};
}
describe('animation matched revision comparison',()=>{
  test('permits changed model and pixels without implying visual approval',()=>{
    const {before,after}=pair();
    const result=compareAnimation(before,after);
    expect(result.status).toBe('matched-for-review');
    expect(result.frames[0].identicalPng).toBe(false);
    expect(result.visualInspection).toBe('NOT_ATTESTED');
  });
  test.each([
    a=>{a.index.planSha256='other'},
    a=>{a.run.tapeSha256='other'},
    a=>{a.run.settings.backend='webgl2'},
    a=>{a.run.captures[0].frame.camera.tick=2},
    a=>{a.run.captures[0].stateSha256='other'},
    a=>{a.run.provenance.frames[0].actualBackend='webgl2'},
    a=>{a.run.captures=[]},
  ])('rejects incompatible evidence', mutate=>{
    const {before,after}=pair();
    mutate(after);
    expect(()=>compareAnimation(before,after)).toThrow('Animation comparison');
  });
});

function sidePair() {
  const {before,after}=pair();
  for(const entry of [before,after]){
    entry.run.settings={...entry.run.settings,diagnosticView:'left',diagnosticPose:'metrics',light:'daylight'};
    entry.index.profile='locomotion-side-left';
    entry.run.captures[0].frame.camera={
      tick:1,resolved:{position:[1,2,3],quaternion:[0,0,0,1],fov:40,aspect:16/9},
      diagnostic:{view:'left',target:[0,1,0],near:.04,far:1300,
        presentation:{surface:'coat',light:{profile:'daylight',exposure:1},shellLayers:8,furLocks:1,
          hiddenLocks:0,meshes:[{name:'skin',triangles:100}],coatInputs:{layers:8}},
        pose:{mode:'metrics',overlaySegments:0,joints:[{name:'paw.L',world:[0,0,0]}],
          limbs:[{id:'a'},{id:'b'},{id:'c'},{id:'d'}],clips:[{name:'walk'}],
          pawContacts:[{joint:'a'},{joint:'b'},{joint:'c'},{joint:'d'}]}}};
  }
  return {before,after};
}
describe('side-on model revision comparison',()=>{
  test('allows model-dependent pose, coat and mesh observations to change, not camera geometry',()=>{
    const {before,after}=sidePair(), d=after.run.captures[0].frame.camera.diagnostic;
    d.pose.joints[0].world=[.1,0,0];d.presentation.meshes[0].triangles=150;
    d.presentation.coatInputs.layers=10;d.presentation.shellLayers=10;
    expect(compareAnimation(before,after)).toMatchObject({status:'matched-for-review',
      comparisonScope:'cross-game-revision-context-only',profile:'locomotion-side-left'});
    after.run.checkout=before.run.checkout; before.run.settings.model.stage='legacy-approved';after.run.settings.model.stage='DEV';
    expect(compareAnimation(before,after).comparisonScope).toBe('cross-stage-context-only');
    before.run.settings.model.stage='DEV';
    expect(compareAnimation(before,after).comparisonScope).toBe('same-game-and-stage');
  });
  test.each([
    c=>{c.resolved.position[0]=1.01},
    c=>{c.resolved.fov=41},
    c=>{c.diagnostic.view='right'},
    c=>{c.diagnostic.target[1]=1.01},
    c=>{c.diagnostic.near=.05},
    c=>{c.diagnostic.presentation.light.exposure=1.1},
    c=>{c.diagnostic.pose.mode='skeleton'},
    c=>{c.diagnostic.pose.joints=[]},
    c=>{c.diagnostic.presentation.futureUnknownField=true},
  ])('rejects altered framing, lighting or diagnostic contract',mutate=>{
    const {before,after}=sidePair();
    mutate(after.run.captures[0].frame.camera);
    expect(()=>compareAnimation(before,after)).toThrow('Animation comparison');
  });
});
