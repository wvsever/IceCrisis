'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const n=require('./nonmodel.cjs');
const manifest=require('./manifest.json');
function chunk(kind,bytes){
 const b=Buffer.alloc(12+bytes.length);b.writeUInt32BE(bytes.length,0);b.write(kind,4);bytes.copy(b,8);b.writeUInt32BE(n.crc(b.subarray(4,b.length-4)),b.length-4);return b;
}
function png(type=6,pixels=Buffer.from([255,0,0,255,0,0,0,0]),w=2,h=1){
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=type;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(Buffer.concat([Buffer.from([0]),pixels]))),chunk('IEND',Buffer.alloc(0))]);
}
function wav(silent=false){
 const samples=4800,b=Buffer.alloc(44+samples*2);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(96000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(samples*2,40);
 if(!silent)for(let i=0;i<samples;i++)b.writeInt16LE(i%2?1000:-1000,44+2*i);
 return b;
}
test('all formerly pending canonical IDs have category contracts',()=>{
 assert.equal(manifest.assets.filter(a=>a.kind==='pending-contract').length,0);
 assert.equal(manifest.assets.filter(a=>a.kind!=='model').length,11);
});
test('decode actual alpha and dimensions',()=>{const p=n.png(png());assert.equal(p.visiblePixels,1);assert.equal(p.transparentPixels,1);});
test('reject corrupt checksum and truncated PNG',()=>{const b=png();b[30]^=1;assert.throws(()=>n.png(b),/CRC/);assert.throws(()=>n.png(png().subarray(0,-1)),/Truncated/);});
test('reject fully transparent or empty effect frame',()=>{
 assert.throws(()=>n.png(png(6,Buffer.alloc(8))),/transparent/);
 assert.throws(()=>n.png(png(),4096,{columns:2,rows:1,frames:2}),/Empty effect frame/);
});
test('reject oversized dimensions and invalid decompressed size',()=>{
 assert.throws(()=>n.png(png(),1),/oversized/);
 assert.throws(()=>n.png(png(6,Buffer.alloc(4))),/size mismatch/);
});
test('decode PCM and reject silent/invalid WAV',()=>{
 const s=manifest.assets.find(a=>a.id==='gameplay-effects');
 assert.equal(n.wav(wav(),s).durationSeconds,.1);
 assert.throws(()=>n.wav(wav(true),s),/Silent/);
 assert.throws(()=>n.wav(wav().subarray(0,-1),s),/RIFF/);
});
test('validate complete immutable UI candidate and reject changed bytes',()=>{
 const spec=manifest.assets.find(a=>a.id==='game-hud'),parent=fs.mkdtempSync(path.join(os.tmpdir(),'arctic-nonmodel-'));
 try{
  const b=png(),m={schemaVersion:1,id:spec.id,kind:spec.kind,author:'QA fixture author',license:'CC0-1.0',provenance:'procedural test fixture, never submitted',exporter:'test',revision:'',files:[{role:'hud',runtime:{path:'hud.png',sha256:n.hash(b)},source:{path:'master.png',sha256:n.hash(b)}}],dependencies:[],layout:null};
  m.revision=n.revision(m);const dir=path.join(parent,m.revision);fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,'candidate.json'),JSON.stringify(m));
  fs.writeFileSync(path.join(dir,'hud.png'),b);fs.writeFileSync(path.join(dir,'master.png'),b);
  assert.equal(n.validate(dir,m,spec,manifest,p=>fs.readFileSync(p)).kind,'ui');
  fs.writeFileSync(path.join(dir,'hud.png'),Buffer.from('bad'));
  assert.throws(()=>n.validate(dir,m,spec,manifest,p=>fs.readFileSync(p)),/checksum/);
 }finally{fs.rmSync(parent,{recursive:true,force:true});}
});
test('reject missing role and duplicate paths',()=>{
 const s=manifest.assets.find(a=>a.id==='snow');
 const m={schemaVersion:1,id:s.id,kind:s.kind,revision:'a'.repeat(64),author:'a',license:'CC0',provenance:'test',exporter:'test',files:[],dependencies:[],layout:null};
 assert.throws(()=>n.metadata(m,s,manifest),/required roles/);
 m.files=s.roles.map(role=>({role,runtime:{path:'same.png',sha256:'a'.repeat(64)},source:{path:'same.png',sha256:'b'.repeat(64)}}));
 assert.throws(()=>n.metadata(m,s,manifest),/duplicate file/);
});
