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
