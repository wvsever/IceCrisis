import test from 'node:test';
import assert from 'node:assert/strict';
import {fitSimilarity,align,diagnose} from '../photo-diagnostics.mjs';
const picture=(w,h,fn)=>({width:w,height:h,pixels:Uint8Array.from({length:w*h*3},(_,i)=>fn(Math.floor(i/3)%w,Math.floor(i/3/w),i%3))});
test('fit recovers translation, scale and rotation; rejects degenerate points',()=>{
  const fit=fitSimilarity([[0,0,10,20],[10,0,10,40],[0,10,-10,20]]);
  assert.ok(Math.abs(fit.b-2)<1e-10);assert.ok(fit.rms<1e-10);
  assert.throws(()=>fitSimilarity([[1,1,1,1],[1,1,2,2],[1,1,3,3]]),/spread/);
});
test('identical images have zero difference and similarity one',()=>{
  const p=picture(64,64,(x,y,c)=>(x*3+y*2+c)%256);
  const a=align(p,64,64,{a:1,b:0,tx:0,ty:0}), d=diagnose(p,a);
  assert.equal(d.coverage,1);assert.equal(d.mae,0);assert.equal(d.tiles[0].windowSimilarity,1);
});
test('translation masks borders; excluded regions are not scored',()=>{
  const p=picture(64,64,()=>80);
  const a=align(p,64,64,{a:1,b:0,tx:8,ty:0}), d=diagnose(p,a,[[8,0,8,64]]);
  assert.equal(d.coverage,.75);assert.equal(d.mae,0);assert.equal(d.mask[8],0);
});
test('localized changes appear first; brightness difference not automatically classified',()=>{
  const p=picture(128,128,()=>80), q=picture(128,128,(x,y)=>x>=64&&y>=64?120:80);
  const d=diagnose(p,align(q,128,128,{a:1,b:0,tx:0,ty:0}));
  assert.deepEqual(d.tiles[0].box,[64,64,64,64]);assert.equal(d.tiles[0].mae,40);
  assert.equal(d.tiles[0].classification,'unassigned-review-required');assert.equal(d.mae,10);
});
