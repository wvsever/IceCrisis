import test from 'node:test';
import assert from 'node:assert/strict';
import {measureFeatures,holdoutSummary} from '../photo-features.mjs';
const img={width:200,height:200}, fit={a:1,b:0,tx:10,ty:20};
const anchors=[[0,0,10,20],[100,0,110,20],[0,100,10,120]];
const measure=f=>measureFeatures(f,anchors,fit,img,img);
test('independent holdout detects an unaccounted position difference',()=>{
 const f=measure([{id:'window',kind:'holdout',reference:[[30,30]],capture:[[43,54]]}]);
 assert.equal(f[0].maxOffsetPixels,5);
 assert.equal(holdoutSummary(f,4).status,'viewpoint-or-anchor-review-required');
 assert.equal(holdoutSummary(f,5).status,'within-tolerance');
 assert.equal(holdoutSummary([],5).status,'not-provided');
});
test('segment length and contour area differences preserve independent geometry',()=>{
 const f=measure([{id:'window-width',kind:'segment',reference:[[30,30],[50,30]],capture:[[40,50],[65,50]]},
 {id:'outline',kind:'contour',reference:[[30,30],[50,30],[50,50],[30,50]],capture:[[40,50],[65,50],[65,70],[40,70]]}]);
 assert.equal(f[0].lengthDeltaPercent,25);assert.equal(f[1].areaDeltaPercent,25);
 assert.equal(f[1].classification,'unassigned-review-required');
});
test('rejects reused anchors, outside points and intersecting contours',()=>{
 assert.throws(()=>measure([{id:'x',kind:'point',reference:[[0,0]],capture:[[10,20]]}]),/anchor/);
 assert.throws(()=>measure([{id:'x',kind:'point',reference:[[200,0]],capture:[[10,20]]}]),/outside/);
 assert.throws(()=>measure([{id:'x',kind:'contour',reference:[[30,30],[50,50],[30,50],[50,30]],capture:[[40,50],[60,70],[40,70],[60,50]]}]),/contour/);
});
