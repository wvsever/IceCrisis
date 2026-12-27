'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const {crc}=require('./nonmodel.cjs');
const {hash,lightingResponse,historicalInput,historicalCompare}=require('./lighting_compare.cjs');
const names=['daylight','neutral-left','neutral-right'];
function chunk(kind,bytes){
 const b=Buffer.alloc(bytes.length+12);b.writeUInt32BE(bytes.length);b.write(kind,4);bytes.copy(b,8);
 b.writeUInt32BE(crc(b.subarray(4,b.length-4)),b.length-4);return b;
}
function png(value){
 const header=Buffer.alloc(13);header.writeUInt32BE(256);header.writeUInt32BE(256,4);header[8]=8;header[9]=2;
 const pixels=Buffer.alloc(256*769);pixels[1]=value;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
function evidence(root,rev,values,width=256){
 const asset='polar-bear-cub',relative=asset+'/'+rev,dir=path.join(root,relative);
 fs.mkdirSync(path.join(dir,'lighting'),{recursive:true});
 const render={fixture:false,runtimeSHA256:rev,blenderVersion:'4.5.14',artisticAcceptance:false,runtimeAcceptance:false,
  evidenceSHA256:{},lighting:{protocol:'arctic-lighting-v1',settings:{width,height:width},views:{}}};
 names.forEach((name,i)=>{
  const image='lighting/'+name+'.png',bytes=png(values[i]);
  fs.writeFileSync(path.join(dir,image),bytes);render.evidenceSHA256[image]=hash(bytes);
  render.lighting.views[name]={image,lights:[1,2,3]};
 });
 const summary={head:'a'.repeat(40),artisticAcceptance:false,runtimeAcceptance:false,revisions:[{id:asset,revision:rev,path:relative,render}]};
 const summaryPath=path.join(root,'visual-summary.json'),raw=Buffer.from(JSON.stringify(summary));
 fs.writeFileSync(summaryPath,raw);
 return {dir,render,summaryPath,digest:hash(raw),asset,rev};
}
function withEvidence(fn){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lighting-qa-'));
 try{fn(tmp);}finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
test('actual encoded lighting views distinguish one changed pixel from identical images',()=>withEvidence(tmp=>{
 const a=evidence(tmp,'a'.repeat(64),[0,255,0]);
 const result=lightingResponse(a.dir,a.render);
 assert.equal(result.comparisons[0].changedPixels,1);
 assert.equal(result.comparisons[0].maxChannelDelta,255);
 assert.equal(result.comparisons[1].changedPixels,0);
 fs.writeFileSync(path.join(a.dir,'lighting/daylight.png'),png(1));
 assert.throws(()=>lightingResponse(a.dir,a.render),/SHA-256 mismatch/);
}));
test('historical comparisons bind summary and image bytes and reject mismatched profiles',()=>withEvidence(tmp=>{
 const a=evidence(path.join(tmp,'a'),'a'.repeat(64),[0,1,2]);
 const b=evidence(path.join(tmp,'b'),'b'.repeat(64),[0,2,2]);
 const load=x=>historicalInput(x.summaryPath,x.digest,x.asset,x.rev);
 const result=historicalCompare(load(a),load(b));
 assert.equal(result.comparisons[0].changedPixels,0);
 assert.equal(result.comparisons[1].changedPixels,1);
 assert.equal(result.comparisons[2].changedPixels,0);
 assert.equal(result.artisticAcceptance,false);
 assert.throws(()=>historicalInput(a.summaryPath,'0'.repeat(64),a.asset,a.rev),/SHA-256 mismatch/);
 const c=evidence(path.join(tmp,'c'),'c'.repeat(64),[0,1,2],512);
 assert.equal(historicalCompare(load(a),load(c)).status,'unmeasured-incompatible-render-profile');
 fs.writeFileSync(path.join(b.dir,'lighting/neutral-left.png'),png(9));
 assert.throws(()=>historicalCompare(load(a),load(b)),/SHA-256 mismatch/);
}));
