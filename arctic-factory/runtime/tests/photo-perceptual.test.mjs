import test from 'node:test';
import assert from 'node:assert/strict';
import {rgbToLab,deltaE2000,perceptualMetrics} from '../photo-perceptual.mjs';
const near=(a,b,e=1e-4)=>assert.ok(Math.abs(a-b)<e);
const picture=(w,h,fn)=>({width:w,height:h,pixels:Uint8Array.from({length:w*h*3},(_,i)=>fn(Math.floor(i/3)%w,Math.floor(i/3/w),i%3))});
test('published CIEDE2000 examples and white point',()=>{
  for(const [a,b,d] of [[[50,2.6772,-79.7751],[50,0,-82.7485],2.0425],[[50,3.1571,-77.2803],[50,0,-82.7485],2.8615],[[50,0,0],[50,-1,2],2.3669],[[50,2.49,-.001],[50,-2.49,.0011],7.2195]]){near(deltaE2000(a,b),d);near(deltaE2000(b,a),d);}
  near(deltaE2000([50,0,0],[50,0,0]),0);near(rgbToLab(255,255,255)[0],100);
});
test('identical images and mask boundary accounting',()=>{
  const p=picture(32,32,()=>80),mask=new Uint8Array(1024).fill(1);
  const m=perceptualMetrics(p,p,mask,{stride:1});
  near(m.ssim.mean,1);assert.equal(m.ssim.count,484);near(m.deltaE2000.mean,0);near(m.gradientVectorDifference.mean,0);
  mask[16*32+16]=0;
  const e=perceptualMetrics(p,p,mask,{stride:1});
  assert.equal(e.ssim.count,363);assert.equal(e.deltaE2000.count,1023);assert.equal(e.gradientVectorDifference.count,895);
});
test('brightness shift and no valid samples',()=>{
  const a=picture(32,32,()=>80),b=picture(32,32,()=>120);
  const m=perceptualMetrics(a,b,new Uint8Array(1024).fill(1),{stride:1});
  near(m.ssim.mean,(2*80*120+6.5025)/(80**2+120**2+6.5025));
  assert.ok(m.deltaE2000.mean>0);near(m.gradientVectorDifference.mean,0);
  const none=perceptualMetrics(a,b,new Uint8Array(1024));
  assert.deepEqual(none.ssim,{mean:null,count:0});assert.deepEqual(none.deltaE2000,{mean:null,count:0});
});
test('edge displacement is localized',()=>{
  const a=picture(128,64,x=>x>=24?200:30),b=picture(128,64,x=>x>=28?200:30);
  const m=perceptualMetrics(a,b,new Uint8Array(8192).fill(1),{stride:1});
  assert.ok(m.tiles[0].gradientVectorDifference.mean>0);near(m.tiles[1].gradientVectorDifference.mean,0);near(m.tiles[1].ssim.mean,1);
});
