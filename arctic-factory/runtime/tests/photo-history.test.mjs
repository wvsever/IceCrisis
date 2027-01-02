import test from 'node:test';
import assert from 'node:assert/strict';
import {comparability,defectHistory} from '../photo-history.mjs';
const h='a'.repeat(64),box=[0,0,64,64];
const report=(n,score)=>({schemaVersion:1,kind:'photographic-diagnostics-not-acceptance',reviewRequired:true,case:'office-front--clear-daylight',
 capture:{commit:String(n).repeat(40),sceneRevision:'r-'+String(n).repeat(32),imageSha256:h,receiptSha256:h,width:64,height:64,backend:'webgpu',camera:{id:'front'},lighting:{id:'day'}},
 reference:{sha256:h,width:64,height:64,source:'private',date:'unknown',rights:'restricted'},
 conditions:'matched',landmarks:[[1,1,1,1]],exclusions:[],metric:'v1',maxResidualPixels:8,alignment:{a:1,b:0,tx:0,ty:0},
 comparisonIdentity:{version:1,maskSha256:h,sceneId:'office',backend:{actual:'webgpu'},browser:'browser',environment:'software',captureMode:'isolated',waterOpticalProfile:'legacy'},
 holdouts:{status:'within-tolerance',count:1},features:[{id:'roof',kind:'holdout',reference:[[2,2]]}],
 perceptual:{method:{stride:4},tiles:[{box,ssim:{mean:score,count:16},deltaE2000:{mean:8,count:16},gradientVectorDifference:{mean:2,count:16}}]}});
const spec={schemaVersion:1,defects:[{id:'wall',description:'Wall surface',cause:'material',box,observations:[{run:'before',status:'open',reviewer:'agent-a',note:'visible mismatch'}]}]};
const runs=(a,b)=>[{id:'before',sha256:h,report:a},{id:'after',sha256:h,report:b}];
test('matched revisions report signed deltas without automatically resolving a defect',()=>{
 const r=defectHistory(spec,runs(report(1,.5),report(2,.75))).defects[0];
 assert.equal(r.history[1].change.metrics.ssim.delta,.25);
 assert.equal(r.latestReview.status,'not-inspected');
});
test('camera, mask, reference, alignment, holdout and environment changes block deltas',()=>{
 for(const edit of [r=>r.capture.camera.id='rear',r=>r.comparisonIdentity.maskSha256='b'.repeat(64),r=>r.reference.sha256='b'.repeat(64),r=>r.alignment.tx=1,r=>r.holdouts.status='not-provided',r=>delete r.comparisonIdentity.environment]){
  const a=report(1,.5),b=report(2,.75);edit(b);
  assert.equal(comparability(a,b).comparable,false);
  assert.equal(defectHistory(spec,runs(a,b)).defects[0].history[1].change.status,'incomparable');
 }
});
test('missing samples and changed sample counts never produce a delta',()=>{
 const a=report(1,.5),b=report(2,.75);b.perceptual.tiles[0].ssim.count=15;
 b.perceptual.tiles[0].deltaE2000.mean=null;
 const m=defectHistory(spec,runs(a,b)).defects[0].history[1].change.metrics;
 assert.deepEqual(Object.keys(m),['gradientVectorDifference']);
});
test('legacy reports and duplicate revision IDs are rejected or marked incomparable',()=>{
 const a=report(1,.5),b=report(2,.75);delete b.comparisonIdentity;
 assert.equal(comparability(a,b).comparable,false);
 assert.throws(()=>defectHistory(spec,runs(a,a)),/duplicate exact revision/);
});
