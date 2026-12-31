import test from 'node:test';
import assert from 'node:assert/strict';
import { requiredProbes, inspectRequired } from './coverage-contract.mjs';
import { PB09_WITNESS, validPb09Receipt } from './pb09-receipt-contract.mjs';
import { syntheticPb09 } from './pb09-receipt-fixtures.mjs';

test('PB-09 registered optics is mandatory and rejects missing or altered evidence on both lanes',()=>{
  const head='a'.repeat(40);
  for(const backend of ['webgpu','webgl2']){
    const row=requiredProbes('capability',backend).find(r=>r.file==='pb09-registered.spec.mjs');
    assert.ok(row);
    const good=syntheticPb09(head,backend);
    const input=value=>({suite:'capability',backend,head,tests:[{name:row.file+' > '+row.title,
      outcome:'expected',attempts:[{status:'passed',witnesses:[{name:PB09_WITNESS,body:JSON.stringify(value)}]}]}]});
    const accepted=x=>!inspectRequired(x).some(m=>m.file===row.file);
    assert.ok(validPb09Receipt(good,head,backend));
    assert.ok(accepted(input(good)));
    assert.equal(accepted({...input(good),tests:[]}),false);
    const skipped=input(good);skipped.tests[0].attempts[0].status='skipped';
    assert.equal(accepted(skipped),false);
    const duplicate=input(good);duplicate.tests[0].attempts[0].witnesses.push(duplicate.tests[0].attempts[0].witnesses[0]);
    assert.equal(accepted(duplicate),false);
    for(const mutate of [
      x=>{x.head='b'.repeat(40)},x=>{x.actual=backend==='webgpu'?'webgl2':'webgpu'},
      x=>{x.identity.approvedGlbSha256='c'.repeat(64)},x=>{delete x.identity},
      x=>{x.identity.localLevelsSha256='c'.repeat(64)},x=>{x.asset.locks=0},
      x=>{x.asset.clips=[]},x=>{delete x.asset.dielectric},
      x=>{x.asset.dielectric.coat=[]},x=>{x.asset.dielectric.mouth[0].metalness=0.01},
      x=>{x.asset.dielectric.shell.mapsPreserved=false},x=>{delete x.frames[4].dielectric},
      x=>{x.frames[4].dielectric.shell.metalness=0.1},x=>{x.frames[4].dielectric.coat[0].mapsPreserved=false},
      x=>{x.frames[4].dielectric.mouth.push({metalness:0,mapsPreserved:true})},x=>{x.frames.pop()},x=>{x.frames.reverse()},
      x=>{x.frames[1].actual='unknown'},x=>{x.frames[1].angle=0.8},
      x=>{x.frames[2].wet=0},x=>{x.frames[3].snow=0},x=>{x.frames[5].poseTime=0},
      x=>{x.frames[1].camera[0]++},x=>{x.frames[1].sun=x.frames[0].sun},
      x=>{x.frames[1].comparison.changedPixels=0},x=>{x.frames[1].comparison.reference='far-dry'},
      x=>{x.frames[1].readback.sha256=x.frames[0].readback.sha256},
      x=>{x.frames[9].comparison.meanAbsoluteRgb=2},x=>{x.frames[9].draws++},
      x=>{x.frames[7].shellLayers=17},x=>{x.frames[7].triangles=999999},
      x=>{x.frames[4].readback.bytes--},x=>{x.frames[4].readback.distinctColors=1},
      x=>{x.frames[4].pngSha256='invalid'},x=>{x.frames[4].completedMs=-1},
      x=>{x.failedResources.push('404')},x=>{x.errors.push('GPU error')},x=>{x.external.push('external')},
    ]){
      const bad=structuredClone(good);mutate(bad);
      assert.equal(accepted(input(bad)),false,backend+' '+mutate.toString());
    }
  }
});
