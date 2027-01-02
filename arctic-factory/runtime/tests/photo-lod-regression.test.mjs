import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReviewLod,reviewLodChoice} from '../src/lod.js';
import {matchedLods,lodMetrics} from '../photo-lod-regression.mjs';
const h='a'.repeat(64),commit='a'.repeat(40);
const record=level=>({passed:true,workingTreeDirty:false,packageProducer:{workingTreeDirty:false,commits:[commit]},commit,caseId:'front--day',browser:'test',environment:'CPU',captureMode:'isolated',image:{sha256:h,width:64,height:64},receipt:{state:'ready',errors:[],commit,package:{manifestSha256:h},backend:{actual:'webgpu'},camera:{id:'front'},lighting:{id:'day'},viewport:{width:64,height:64},sampling:{anisotropy:4},software:true,timeSeconds:0,waterOpticalProfile:'legacy',shoreFoamProfile:'legacy',cloudModel:'projected',reflection:{size:[32,32]},shadows:{mapSize:2048},lod:{reviewOverride:{instance:'office',level},pixelThreshold:1,terrainReviewMaxErrorPixels:2.5,instances:[{id:'office',node:'office-node',lod:level,policy:'review-override'},{id:'tree',node:'tree-node',lod:1}]}}});
test('review override is explicit and affects one instance',()=>{
 const o=parseReviewLod('office=2'),choice={lod:0,policy:'fixed'},levels=[{lod:2,geometricErrorMetres:1}],view={distance:10,verticalFovDegrees:60,viewportHeight:100};
 assert.equal(reviewLodChoice(o,'tree',levels,view,choice),choice);
 assert.equal(reviewLodChoice(o,'office',levels,view,choice).lod,2);
 assert.throws(()=>reviewLodChoice(o,'office',[],view,choice),/unavailable/);
 assert.throws(()=>parseReviewLod('office=-1'),/INSTANCE/);
});
test('only adjacent verified LOD captures are compared',()=>{
 assert.equal(matchedLods(record(0),record(1),'office').to,1);
 assert.throws(()=>matchedLods(record(0),record(2),'office'),/adjacent/);
 const b=record(1);b.receipt.lod.instances[1].lod=2;
 assert.throws(()=>matchedLods(record(0),b,'office'),/other instance/);
});
test('camera or scene package changes reject comparison',()=>{
 const b=record(1);b.receipt.camera.id='rear';
 assert.throws(()=>matchedLods(record(0),b,'office'),/camera/);
 b.receipt.camera.id='front';b.receipt.package.manifestSha256='b'.repeat(64);
 assert.throws(()=>matchedLods(record(0),b,'office'),/package/);
});
test('missing stripe creates lost edges and local difference',()=>{
 const fine={width:64,height:64,pixels:Uint8Array.from({length:64*64*3},(_,i)=>Math.floor(i/3)%64>=24&&Math.floor(i/3)%64<28?240:30)};
 const coarse={...fine,pixels:new Uint8Array(fine.pixels.length).fill(30)};
 const r=lodMetrics(fine,coarse,[8,8,48,48]);
 assert.ok(r.mae>0);assert.ok(r.edgeCandidates.lost>0);assert.equal(r.edgeCandidates.added,0);
 assert.equal(lodMetrics(fine,fine,[8,8,48,48]).edgeCandidates.lost,0);
});
