'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const n=require('./nonmodel.cjs'),v=require('./nonmodel_review.cjs'),manifest=require('./manifest.json');
function chunk(kind,bytes){
 const b=Buffer.alloc(12+bytes.length);b.writeUInt32BE(bytes.length,0);b.write(kind,4);bytes.copy(b,8);b.writeUInt32BE(n.crc(b.subarray(4,b.length-4)),b.length-4);return b;
}
function png(type,w,h,rows){
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=type;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),
 chunk('IDAT',zlib.deflateSync(Buffer.concat(rows.map(r=>Buffer.concat([Buffer.from([0]),Buffer.from(r)]))))),chunk('IEND',Buffer.alloc(0))]);
}
function wav(values){
 const frames=4800,b=Buffer.alloc(44+frames*4);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(192000,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(frames*4,40);
 for(let i=0;i<frames;i++)for(let c=0;c<2;c++)b.writeInt16LE(values(i,c),44+i*4+c*2);
 return b;
}
test('normal map actual encoded vector lengths distinguish malformed map',()=>{
 const good=v.imageMetrics(png(2,1,1,[[128,128,255]]),'normal',null,4096,v.budget());
 const bad=v.imageMetrics(png(2,1,1,[[255,255,0]]),'normal',null,4096,v.budget());
 assert.ok(good.normalMap.maxUnitLengthError<.001);
 assert.ok(bad.normalMap.maxUnitLengthError>.7);
 assert.equal(bad.normalMap.negativeZPixels,1);
});
test('atlas frame alpha evidence detects changed occupancy and loop delta',()=>{
 const layout={columns:2,rows:1,frames:2,fps:4};
 const b=png(6,4,1,[[255,0,0,255,0,0,0,0,0,0,0,0,255,0,0,255]]);
 const m=v.imageMetrics(b,'sheet',layout,4096,v.budget());
 assert.deepEqual(m.alpha.map(f=>f.visibleBounds),[[0,0,0,0],[1,0,1,0]]);
 assert.equal(m.atlas.alphaTransitions[0].meanAbsoluteAlphaDelta,1);
 assert.equal(m.atlas.alphaTransitions[1].loopBoundary,true);
 const fixed=png(6,4,1,[[255,0,0,255,0,0,0,0,255,0,0,255,0,0,0,0]]);
 assert.equal(v.imageMetrics(fixed,'sheet',layout,4096,v.budget()).atlas.alphaTransitions[0].meanAbsoluteAlphaDelta,0);
});
test('HUD alpha bounds and exact scalar range',()=>{
 const b=png(6,3,2,[[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,20,20,20,128,0,0,0,0]]);
 const m=v.imageMetrics(b,'hud',null,4096,v.budget());
 assert.deepEqual(m.alpha[0].visibleBounds,[1,1,1,1]);assert.equal(m.alpha[0].edgeVisiblePixels,1);
 const scalar=v.imageMetrics(png(0,2,1,[[0,255]]),'roughness',null,4096,v.budget());
 assert.deepEqual(scalar.rawChannelStats,[{min:0,max:255,mean:127.5}]);
});
test('PCM waveform detects rail samples, channel offset and distinct RMS',()=>{
 const spec=manifest.assets.find(a=>a.id==='gameplay-effects');
 const b=wav((i,c)=>c?32767:(i%2?1000:-1000));
 const m=v.audioMetrics(b,spec,v.budget(),n.wav(b,spec));
 assert.equal(m.perChannel[0].dcOffset,0);assert.equal(m.perChannel[0].railSamples,0);
 assert.equal(m.perChannel[1].railSamples,4800);assert.ok(m.perChannel[1].dcOffset>.99);
 assert.ok(m.perChannel[0].rmsDbFS < -25);assert.equal(m.perChannel[0].waveform.length,256);
});
test('resource limits explicitly unmeasured',()=>{
 const b=png(6,2,1,[[255,0,0,255,0,0,0,0]]);
 assert.equal(v.imageMetrics(b,'hud',null,4096,{pixels:1}).status,'unmeasured-pixel-budget');
 const spec=manifest.assets.find(a=>a.id==='gameplay-effects'),a=wav(()=>1000);
 assert.equal(v.audioMetrics(a,spec,{samples:1},n.wav(a,spec)).status,'unmeasured-sample-budget');
});
test('candidate review binds exact runtime bytes, generates HTML and rejects tampering',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'arctic-review-'));
 try{
   const spec=manifest.assets.find(a=>a.id==='game-hud'),b=png(6,2,1,[[255,0,0,255,0,0,0,0]]);
   const m={schemaVersion:1,id:spec.id,kind:spec.kind,author:'QA fixture',license:'CC0',provenance:'synthetic not artwork',exporter:'fixture generator',revision:'',files:[{role:'hud',runtime:{path:'hud.png',sha256:n.hash(b)},source:{path:'master.png',sha256:n.hash(b)}}],dependencies:[],layout:null};
   m.revision=n.revision(m);const dir=path.join(tmp,'candidates',spec.category,m.id,m.revision);
   fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'candidate.json'),JSON.stringify(m));
   for(const name of ['hud.png','master.png'])fs.writeFileSync(path.join(dir,name),b);
   const c=n.validate(dir,m,spec,manifest,p=>fs.readFileSync(p)),out=path.join(tmp,'review');
   fs.mkdirSync(out);
   const review=v.reviewRevision(tmp,out,c,v.budget());
   assert.equal(review.artisticAcceptance,false);
   assert.equal(n.hash(fs.readFileSync(path.join(out,review.files[0].previewPath))),n.hash(b));
   v.renderHtml(out,[review]);assert.match(fs.readFileSync(path.join(out,'index.html'),'utf8'),/Exact runtime bytes/);
   fs.writeFileSync(path.join(dir,'hud.png'),Buffer.from('tampered'));
   assert.throws(()=>v.reviewRevision(tmp,out,c,v.budget()),/checksum mismatch/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});

test('atlas composite detects visible RGB changes that alpha-only evidence misses',()=>{
 const layout={columns:2,rows:1,frames:2,fps:4};
 const b=png(6,4,1,[[255,0,0,255,255,0,0,0,0,255,0,255,0,255,0,0]]);
 const m=v.imageMetrics(b,'sheet',layout,4096,v.budget());
 const row=m.atlas.alphaTransitions[0];
 assert.equal(row.changedAlphaPixels,0);assert.equal(row.changedCompositePixels,1);
 assert.equal(row.meanAbsoluteEncodedCompositeDeltaBlack,1/3);
 assert.equal(row.meanAbsoluteEncodedCompositeDeltaWhite,1/3);
 const hidden=png(6,4,1,[[255,0,0,255,255,0,0,0,255,0,0,255,0,255,0,0]]);
 assert.equal(v.imageMetrics(hidden,'sheet',layout,4096,v.budget()).atlas.alphaTransitions[0].changedCompositePixels,0);
 const limited=v.imageMetrics(b,'sheet',layout,4096,{pixels:4,atlasColorPixels:0});
 assert.equal(limited.atlas.colorTransitionStatus,'unmeasured-color-pixel-budget');
 assert.equal(limited.atlas.alphaTransitions[0].changedCompositePixels,undefined);
});
test('PCM distinguishes hypothetical loop discontinuity and interior step',()=>{
 const spec=manifest.assets.find(a=>a.id==='gameplay-effects');
 const ramp=wav(i=>i);
 const m=v.audioMetrics(ramp,spec,v.budget(),n.wav(ramp,spec)).perChannel[0].boundary;
 assert.equal(m.hypotheticalWrapStepFS,4799/32768);
 assert.equal(m.maxInteriorAdjacentStepFS,1/32768);
 assert.equal(m.maxInteriorAdjacentStepFrame,1);
 assert.equal(m.hypotheticalWrapSlopeMismatchFSPerSample,0);
 const flat=wav(()=>1000);
 assert.equal(v.audioMetrics(flat,spec,v.budget(),n.wav(flat,spec)).perChannel[0].boundary.hypotheticalWrapStepFS,0);
});
test('PCM stereo fold-down detects antiphase cancellation, not merely low channel levels',()=>{
 const spec=manifest.assets.find(a=>a.id==='gameplay-effects');
 const anti=wav((i,c)=>(i%2?1000:-1000)*(c?-1:1));
 const m=v.audioMetrics(anti,spec,v.budget(),n.wav(anti,spec));
 assert.equal(m.stereo.centeredCorrelation,-1);
 assert.equal(m.stereo.monoToMeanChannelEnergyRatio,0);
 assert.equal(m.stereo.monoFoldDownRmsDbFS,null);
 const same=wav(i=>i%2?1000:-1000);
 const g=v.audioMetrics(same,spec,v.budget(),n.wav(same,spec));
 assert.equal(g.stereo.centeredCorrelation,1);
 assert.equal(g.stereo.monoToMeanChannelEnergyRatio,1);
});

const meter=require('./audio_loudness.cjs');
function pcm(rate,seconds,channels,values){
 const frames=Math.round(rate*seconds),b=Buffer.alloc(frames*channels*2);
 for(let i=0;i<frames;i++)for(let c=0;c<channels;c++)
   b.writeInt16LE(Math.round(32767*Math.max(-1,Math.min(1,values(i,c)))),(i*channels+c)*2);
 return b;
}
test('BS.1770 997 Hz mono calibration and stereo channel energy at both supported rates',()=>{
 for(const rate of [44100,48000]){
   const signal=i=>.5*Math.sin(2*Math.PI*997*i/rate);
   const mono=meter.measurePcm(pcm(rate,1,1,signal),rate,1,meter.budgets());
   const stereo=meter.measurePcm(pcm(rate,1,2,signal),rate,2,meter.budgets());
   const expected=-3.01+20*Math.log10(.5);
   assert.ok(Math.abs(mono.loudness.integratedLufs-expected)<.1,JSON.stringify(mono));
   assert.ok(Math.abs(stereo.loudness.integratedLufs-mono.loudness.integratedLufs-10*Math.log10(2))<.001);
   assert.equal(mono.loudness.blockCount,7);
   assert.ok(mono.truePeak.oversampledRate>=192000);
   console.log('Synthetic loudness calibration',JSON.stringify({rate,mono,stereo}));
 }
});
test('phase-offset quarter-rate PCM has an inter-sample overload missed by sample peak',()=>{
 for(const rate of [44100,48000]){
   const b=pcm(rate,.5,1,i=>1.1*Math.sin(Math.PI*i/2+Math.PI/4));
   let sample=0;for(let i=0;i<b.length;i+=2)sample=Math.max(sample,Math.abs(b.readInt16LE(i)/32768));
   const m=meter.measurePcm(b,rate,1,meter.budgets());
   assert.ok(sample<.8);
   assert.ok(m.truePeak.estimatedTruePeakDbTP>0,JSON.stringify(m));
   console.log('Synthetic inter-sample overload',JSON.stringify({rate,sample,measurement:m}));
 }
});
test('gating, short clips, silence, incomplete blocks and independent resource abstention',()=>{
 const g=meter.gate([.1,.1,.0001,1e-12]);
 assert.equal(g.absoluteGatedBlocks,3);assert.equal(g.relativeGatedBlocks,2);
 assert.ok(Math.abs(g.integratedLufs+10.691)<1e-8);
 const silent=meter.measurePcm(pcm(48000,.5,1,()=>0),48000,1,meter.budgets());
 assert.equal(silent.loudness.status,'unmeasured-below-absolute-gate');
 assert.equal(silent.truePeak.estimatedTruePeakDbTP,null);
 const short=meter.measurePcm(pcm(48000,.1,1,i=>i%2?.1:-.1),48000,1,meter.budgets());
 assert.equal(short.loudness.status,'unmeasured-shorter-than-400ms');
 assert.equal(short.truePeak.status,'measured-interpolation-estimate');
 const b=pcm(48000,.49,1,i=>.1*Math.sin(2*Math.PI*997*i/48000));
 const limited=meter.measurePcm(b,48000,1,{loudnessSamples:0,peakMultiplications:0});
 assert.equal(limited.loudness.status,'unmeasured-loudness-sample-budget');
 assert.equal(limited.truePeak.status,'unmeasured-peak-work-budget');
 const complete=meter.measurePcm(b,48000,1,meter.budgets());
 assert.equal(complete.loudness.blockCount,1);assert.equal(complete.loudness.framesInCompleteBlocks,19200);
 const spec=manifest.assets.find(a=>a.id==='gameplay-effects'),wave=wav(i=>i%2?1000:-1000);
 const review=v.audioMetrics(wave,spec,v.budget(),n.wav(wave,spec));
 assert.equal(review.loudnessEvidence.loudness.status,'unmeasured-shorter-than-400ms');
 assert.equal(review.loudnessEvidence.truePeak.status,'measured-interpolation-estimate');
});
