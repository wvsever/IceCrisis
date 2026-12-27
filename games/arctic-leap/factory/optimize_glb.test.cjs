'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {repack,verifyEquivalent,optimize,encode,outputDirectory,narrowIndices,verifyIndexEquivalence,geometryPayload,deduplicateImages,verifyImageEquivalence,embeddedImageBytes}=require('./optimize_glb.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function padded(){
  const {json,bin}=parseGlb(fixture());
  const expanded=Buffer.alloc(bin.length+4*256+256,0x55);
  for(let i=0;i<json.bufferViews.length;i++){
    const v=json.bufferViews[i],old=v.byteOffset;
    v.byteOffset=old+(i+1)*256;
    bin.copy(expanded,v.byteOffset,old,old+v.byteLength);
  }
  json.buffers[0].byteLength=expanded.length;
  return encode(json,expanded);
}
test('lossless compaction is deterministic and idempotent',()=>{
  const input=padded(),a=repack(input),b=repack(input);
  assert.ok(a.length<input.length);assert.deepEqual(a,b);assert.deepEqual(repack(a),a);
  assert.equal(verifyEquivalent(input,a),true);
});
test('refuse changed geometry and non-layout metadata',()=>{
  const input=padded();const {json,bin}=parseGlb(repack(input));
  const mutated=Buffer.from(bin);mutated[0]^=1;
  assert.throws(()=>verifyEquivalent(input,encode(json,mutated)),/bytes changed/);
  json.materials[0].pbrMetallicRoughness.roughnessFactor=0.1;
  assert.throws(()=>verifyEquivalent(input,encode(json,bin)),/Non-layout JSON changed/);
});
test('refuse out of range and unsupported extensions',()=>{
  let {json,bin}=parseGlb(fixture());json.bufferViews[0].byteLength=100000;
  assert.throws(()=>repack(encode(json,bin)),/Invalid buffer view/);
  ({json,bin}=parseGlb(fixture()));json.nodes[0].extensions={EXT_unknown:{}};
  assert.throws(()=>repack(encode(json,bin)),/Extension object/);
});
test('output cannot mutate source or repository via path or symlink',()=>{
  const path=require('node:path'),os=require('node:os');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'arctic-output-'));
  try{
    const repo=path.join(root,'repo'),source=path.join(repo,'candidate');
    fs.mkdirSync(source,{recursive:true});
    fs.symlinkSync(source,path.join(root,'alias'),'dir');
    assert.throws(()=>outputDirectory(source,path.join(source,'derived'),repo),/outside/);
    assert.throws(()=>outputDirectory(source,path.join(root,'alias','derived'),repo),/outside/);
    assert.throws(()=>outputDirectory(source,path.join(repo,'derived'),repo),/outside/);
    assert.equal(outputDirectory(source,path.join(root,'derived'),repo),path.join(fs.realpathSync(root),'derived'));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('canonical structural verification before and after plus immutable fixture evidence',async()=>{
  const input=padded(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const result=await optimize(input,spec,m);
  assert.ok(result.report.bytesSaved>0);assert.equal(result.report.releaseReady,false);
  assert.equal(result.report.identity.sourceRuntimeSHA256,sha(input));
  assert.equal(result.report.identity.derivedRuntimeSHA256,sha(result.bytes));
  assert.equal(result.report.before.triangles,result.report.after.triangles);
  assert.deepEqual(result.report.before.geometryReferencedViewBytes,{vertex:128,index:24,combined:152,sharedBetweenVertexAndIndex:0});
  assert.deepEqual(result.report.after.geometryReferencedViewBytes,result.report.before.geometryReferencedViewBytes);
  await assert.rejects(optimize(input,spec,{...m,runtime:{sha256:'0'.repeat(64)}}),/digest mismatch/);
  console.log('SYNTHETIC_OPTIMIZATION_EVIDENCE '+JSON.stringify(result.report));
  if(process.env.ARCTIC_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_OPTIMIZATION_REPORT,JSON.stringify({...result.report,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
});

function wideIndices(){
  const {json,bin}=parseGlb(fixture());
  const data=Buffer.alloc(176);
  bin.copy(data,0,0,128);
  for(let i=0;i<12;i++)data.writeUInt32LE(bin.readUInt16LE(128+i*2),128+i*4);
  json.accessors[3].componentType=5125;
  json.bufferViews[3].byteLength=48;
  json.buffers[0].byteLength=data.length;
  return encode(json,data);
}
test('explicit index profile narrows exact decoded indices and is deterministic',async()=>{
  const input=wideIndices(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const result=await optimize(input,spec,m,'core-glb-u16-indices-v1');
  assert.deepEqual(result.report.convertedIndexAccessors,[3]);
  assert.equal(result.report.before.indexAccessorBytes,48);
  assert.equal(result.report.after.indexAccessorBytes,24);
  assert.equal(result.report.indexAccessorBytesSaved,24);
  assert.deepEqual(result.report.before.geometryReferencedViewBytes,{vertex:128,index:48,combined:176,sharedBetweenVertexAndIndex:0});
  assert.deepEqual(result.report.after.geometryReferencedViewBytes,{vertex:128,index:24,combined:152,sharedBetweenVertexAndIndex:0});
  assert.ok(result.report.bytesSaved>0);
  assert.equal(result.report.before.triangles,result.report.after.triangles);
  assert.equal(result.report.releaseReady,false);
  assert.deepEqual(narrowIndices(input).bytes,result.bytes);
  assert.deepEqual(narrowIndices(result.bytes).bytes,result.bytes);
  assert.equal(verifyIndexEquivalence(input,result.bytes,[3]),true);
  const {json,bin}=parseGlb(result.bytes);
  const changed=Buffer.from(bin);changed.writeUInt16LE(3,json.bufferViews[3].byteOffset);
  assert.throws(()=>verifyIndexEquivalence(input,encode(json,changed),[3]),/Decoded index changed/);
  const changedVertex=Buffer.from(bin);changedVertex[0]^=1;
  assert.throws(()=>verifyIndexEquivalence(input,encode(json,changedVertex),[3]),/Non-index buffer view bytes changed/);
  await assert.rejects(optimize(input,spec,m,'unsupported'),/Unsupported optimization profile/);
  console.log('SYNTHETIC_INDEX_OPTIMIZATION_EVIDENCE '+JSON.stringify(result.report));
  if(process.env.ARCTIC_INDEX_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_INDEX_OPTIMIZATION_REPORT,
    JSON.stringify({...result.report,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
});
test('index narrowing skips shared, overlapping and out-of-range index data',()=>{
  let {json,bin}=parseGlb(wideIndices());
  json.accessors.push({...json.accessors[3]});
  assert.deepEqual(narrowIndices(encode(json,bin)).converted,[]);
  ({json,bin}=parseGlb(wideIndices()));
  json.bufferViews.push({buffer:0,byteOffset:132,byteLength:4});
  assert.deepEqual(narrowIndices(encode(json,bin)).converted,[]);
  ({json,bin}=parseGlb(wideIndices()));
  const data=Buffer.from(bin);data.writeUInt32LE(65535,128);
  assert.deepEqual(narrowIndices(encode(json,data)).converted,[]);
  assert.deepEqual(narrowIndices(fixture()).converted,[]);
});

test('geometry payload counts physical union, not repeated references or instances',()=>{
  const {json,bin}=parseGlb(fixture());
  json.meshes[0].primitives.push(structuredClone(json.meshes[0].primitives[0]));
  json.nodes.push({mesh:0});json.scenes[0].nodes.push(1);
  assert.deepEqual(geometryPayload(encode(json,bin)),{vertex:128,index:24,combined:152,sharedBetweenVertexAndIndex:0});
  // Deliberately overlapping synthetic views exercise range accounting only.
  // This is not a structurally accepted model fixture.
  json.bufferViews[1].byteOffset=0;
  json.bufferViews[3].byteOffset=104;
  assert.deepEqual(geometryPayload(encode(json,bin)),{vertex:80,index:24,combined:80,sharedBetweenVertexAndIndex:24});
});

function duplicateImageFixture(different=false){
  const {crc}=require('./nonmodel.cjs'),{deflateSync}=require('node:zlib');
  function chunk(type,data){
    const name=Buffer.from(type),header=Buffer.alloc(8),tail=Buffer.alloc(4);
    header.writeUInt32BE(data.length);name.copy(header,4);
    tail.writeUInt32BE(crc(Buffer.concat([name,data])));
    return Buffer.concat([header,data,tail]);
  }
  function png(change){
    const h=Buffer.alloc(13);h.writeUInt32BE(16);h.writeUInt32BE(16,4);h[8]=8;h[9]=6;
    const raw=Buffer.alloc(16*65);
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
      const n=y*65+1+x*4;
      raw[n]=(x*37+y*19+change)%256;raw[n+1]=(x*13+y*71)%256;
      raw[n+2]=(x*91+y*11)%256;raw[n+3]=255;
    }
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
  }
  const {json,bin}=parseGlb(fixture());
  const chunks=[bin];let offset=bin.length;
  for(const image of [png(0),png(different?1:0)]){
    const pad=(4-offset%4)%4;chunks.push(Buffer.alloc(pad));offset+=pad;
    json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:image.length});
    chunks.push(image);offset+=image.length;
  }
  json.buffers[0].byteLength=offset;
  json.images=[{bufferView:4,mimeType:'image/png'},{bufferView:5,mimeType:'image/png'}];
  json.textures=[{source:0},{source:1}];
  json.materials[0].pbrMetallicRoughness.baseColorTexture={index:0};
  json.materials[0].emissiveTexture={index:1};json.materials[0].emissiveFactor=[.1,.1,.1];
  return encode(json,Buffer.concat(chunks));
}
test('exact image payload deduplication retains texture identities and validates both GLBs',async()=>{
  const input=duplicateImageFixture(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const result=await optimize(input,spec,m,'core-glb-identical-image-views-v1');
  assert.deepEqual(result.report.duplicateImageViews,[[5,4]]);
  assert.ok(result.report.embeddedImageBytesSaved>0);
  assert.equal(result.report.embeddedImageBytesBefore,2*result.report.embeddedImageBytesAfter);
  assert.ok(result.report.bytesSaved>0);
  assert.equal(result.report.before.drawCalls,result.report.after.drawCalls);
  assert.deepEqual(result.report.before.geometryReferencedViewBytes,result.report.after.geometryReferencedViewBytes);
  assert.equal(verifyImageEquivalence(input,result.bytes,[[5,4]]),true);
  assert.deepEqual(deduplicateImages(input).bytes,result.bytes);
  assert.deepEqual(deduplicateImages(result.bytes).bytes,result.bytes);
  const {json,bin}=parseGlb(result.bytes);
  assert.deepEqual(json.images.map(x=>x.bufferView),[4,4]);
  assert.deepEqual(json.textures,[{source:0},{source:1}]);
  const changed=Buffer.from(bin);changed[json.bufferViews[4].byteOffset+20]^=1;
  assert.throws(()=>verifyImageEquivalence(input,encode(json,changed),[[5,4]]),/bytes changed/);
  json.materials[0].emissiveFactor=[.2,.1,.1];
  assert.throws(()=>verifyImageEquivalence(input,encode(json,bin),[[5,4]]),/JSON change/);
  assert.deepEqual(deduplicateImages(duplicateImageFixture(true)).imagePairs,[]);
  assert.throws(()=>verifyImageEquivalence(duplicateImageFixture(true),result.bytes,[[5,4]]),/payload differs/);
  console.log('SYNTHETIC_IMAGE_OPTIMIZATION_EVIDENCE '+JSON.stringify(result.report));
});
test('image deduplication skips shared or nonplain buffer views',()=>{
  let {json,bin}=parseGlb(duplicateImageFixture());
  json.bufferViews[5].name='authored';
  assert.deepEqual(deduplicateImages(encode(json,bin)).imagePairs,[]);
  ({json,bin}=parseGlb(duplicateImageFixture()));
  json.accessors.push({bufferView:5,componentType:5121,count:1,type:'SCALAR'});
  assert.deepEqual(deduplicateImages(encode(json,bin)).imagePairs,[]);
  ({json,bin}=parseGlb(duplicateImageFixture()));
  json.bufferViews.push({buffer:0,byteOffset:json.bufferViews[5].byteOffset+4,byteLength:4});
  assert.deepEqual(deduplicateImages(encode(json,bin)).imagePairs,[]);
});
