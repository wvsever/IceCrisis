'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {repack,verifyEquivalent,optimize,encode,outputDirectory,narrowIndices,verifyIndexEquivalence,geometryPayload,deduplicateImages,verifyImageEquivalence,embeddedImageBytes,deduplicateVertices,verifyVertexEquivalence}=require('./optimize_glb.cjs');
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

const {duplicateImageFixture}=require('./synthetic_image_fixture.cjs');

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
  if(process.env.ARCTIC_IMAGE_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_IMAGE_OPTIMIZATION_REPORT,
    JSON.stringify({...result.report,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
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

const {duplicateVertexFixture}=require('./synthetic_vertex_fixture.cjs');
test('exact vertex tuple deduplication preserves triangle corner attributes',async()=>{
  const input=duplicateVertexFixture(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const result=await optimize(input,spec,m,'core-glb-exact-vertex-tuples-v1');
  assert.equal(result.report.removedDuplicateVertices,2);
  assert.equal(result.report.vertexPayloadBytesSaved,64);
  assert.equal(result.report.before.vertices,6);
  assert.equal(result.report.after.vertices,4);
  assert.equal(result.report.before.triangles,result.report.after.triangles);
  assert.ok(result.report.bytesSaved>0);
  assert.deepEqual(deduplicateVertices(input).bytes,result.bytes);
  assert.deepEqual(deduplicateVertices(result.bytes).bytes,result.bytes);
  const mapping=[0,1,2,3,0,1];
  assert.equal(verifyVertexEquivalence(input,result.bytes,mapping),true);
  const {json,bin}=parseGlb(result.bytes);
  const changed=Buffer.from(bin);changed[json.bufferViews[2].byteOffset]^=1;
  assert.throws(()=>verifyVertexEquivalence(input,encode(json,changed),mapping),/tuple changed/);
  const index=Buffer.from(bin);index.writeUInt16LE(3,json.bufferViews[3].byteOffset);
  assert.throws(()=>verifyVertexEquivalence(input,encode(json,index),mapping),/corner mapping/);
  console.log('SYNTHETIC_VERTEX_OPTIMIZATION_EVIDENCE '+JSON.stringify(result.report));
  if(process.env.ARCTIC_VERTEX_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_VERTEX_OPTIMIZATION_REPORT,
    JSON.stringify({...result.report,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
});
test('distinct UVs, normals and skin weights are not welded; unsupported layouts skip',()=>{
  for(const opts of [{uv:true},{normal:true},{weights:true}]){
    const input=duplicateVertexFixture(opts);
    assert.equal(deduplicateVertices(input).removedVertices,0);
  }
  let {json,bin}=parseGlb(duplicateVertexFixture());
  json.meshes[0].primitives.push(structuredClone(json.meshes[0].primitives[0]));
  assert.equal(deduplicateVertices(encode(json,bin)).removedVertices,0);
  ({json,bin}=parseGlb(duplicateVertexFixture()));
  json.bufferViews.push({buffer:0,byteOffset:4,byteLength:4});
  assert.equal(deduplicateVertices(encode(json,bin)).removedVertices,0);
});

const {stepFixture}=require('./synthetic_step_fixture.cjs');
const {reduceStepKeys,verifyStepEquivalence}=require('./optimize_glb.cjs');
test('exact STEP reduction preserves every held value, transition and endpoint',async()=>{
  for(const rotation of [false,true]){
    const input=stepFixture({rotation}),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
    const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
    const result=await optimize(input,spec,m,'core-glb-exact-step-keys-v1');
    assert.equal(result.report.removedStepKeys,77);
    assert.equal(result.report.animationPayloadBytesSaved,77*(rotation?20:16));
    assert.deepEqual(result.report.before.clips,result.report.after.clips);
    assert.equal(result.report.before.animationReferencedViewBytes-result.report.after.animationReferencedViewBytes,result.report.animationPayloadBytesSaved);
    assert.deepEqual(reduceStepKeys(input).bytes,result.bytes);
    assert.deepEqual(reduceStepKeys(result.bytes).bytes,result.bytes);
    assert.deepEqual(verifyStepEquivalence(input,result.bytes,result.report.reducedStepSamplers),
      {removed:77,saved:77*(rotation?20:16)});
    const {json,bin}=parseGlb(result.bytes);
    const changed=Buffer.from(bin);changed.writeFloatLE(4.875,json.bufferViews[4].byteOffset+4);
    assert.throws(()=>verifyStepEquivalence(input,encode(json,changed),result.report.reducedStepSamplers),/STEP held value changed|Invented STEP event/);
    const changedValue=Buffer.from(bin);changedValue[json.bufferViews[5].byteOffset]^=1;
    assert.throws(()=>verifyStepEquivalence(input,encode(json,changedValue),result.report.reducedStepSamplers),/STEP held value changed/);
    const changedMesh=Buffer.from(bin);changedMesh[0]^=1;
    assert.throws(()=>verifyStepEquivalence(input,encode(json,changedMesh),result.report.reducedStepSamplers),/Non-STEP buffer view bytes changed/);
    console.log('SYNTHETIC_STEP_OPTIMIZATION_EVIDENCE '+JSON.stringify(result.report));
    if(!rotation&&process.env.ARCTIC_STEP_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_STEP_OPTIMIZATION_REPORT,
      JSON.stringify({...result.report,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
  }
});
test('STEP optimizer leaves linear, cubic, unique, shared and overlapping layouts alone',()=>{
  for(const opts of [{interpolation:'LINEAR'},{interpolation:'CUBICSPLINE'},{unique:true}])
    assert.equal(reduceStepKeys(stepFixture(opts)).removedKeys,0);
  let {json,bin}=parseGlb(stepFixture());
  json.animations[0].samplers.push(structuredClone(json.animations[0].samplers[0]));
  assert.equal(reduceStepKeys(encode(json,bin)).removedKeys,0);
  ({json,bin}=parseGlb(stepFixture()));
  json.bufferViews.push({buffer:0,byteOffset:json.bufferViews[4].byteOffset+4,byteLength:4});
  assert.equal(reduceStepKeys(encode(json,bin)).removedKeys,0);
  ({json,bin}=parseGlb(stepFixture()));
  json.animations[0].channels[0].target.path='weights';
  assert.equal(reduceStepKeys(encode(json,bin)).removedKeys,0);
});

const {linearFixture}=require('./synthetic_linear_fixture.cjs');
const {reduceLinearKeys,verifyLinearEquivalence}=require('./optimize_glb.cjs');
test('exact LINEAR reduction preserves nonuniform translation and scale functions',async()=>{
  for(const scale of [false,true]){
    const input=linearFixture({scale,implicit:scale}),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
    const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
    const result=await optimize(input,spec,m,'core-glb-exact-linear-trs-keys-v1');
    assert.equal(result.report.removedLinearKeys,158);
    assert.equal(result.report.removedStepKeys,0);
    assert.equal(result.report.animationPayloadBytesSaved,2528);
    assert.deepEqual(result.report.before.clips,result.report.after.clips);
    assert.deepEqual(reduceLinearKeys(input).bytes,result.bytes);
    assert.deepEqual(reduceLinearKeys(result.bytes).bytes,result.bytes);
    assert.deepEqual(verifyLinearEquivalence(input,result.bytes,result.report.reducedLinearSamplers),{removed:158,saved:2528});
    const {json,bin}=parseGlb(result.bytes);
    const changed=Buffer.from(bin);changed.writeFloatLE(3.71875,json.bufferViews[4].byteOffset+4);
    assert.throws(()=>verifyLinearEquivalence(input,encode(json,changed),result.report.reducedLinearSamplers),/LINEAR interpolation changed|Invented LINEAR event|Retained LINEAR key changed/);
    const value=Buffer.from(bin);value[json.bufferViews[5].byteOffset+12]^=1;
    assert.throws(()=>verifyLinearEquivalence(input,encode(json,value),result.report.reducedLinearSamplers),/LINEAR interpolation changed|Retained LINEAR key changed/);
    const mesh=Buffer.from(bin);mesh[0]^=1;
    assert.throws(()=>verifyLinearEquivalence(input,encode(json,mesh),result.report.reducedLinearSamplers),/Non-LINEAR buffer view bytes changed/);
    console.log('SYNTHETIC_LINEAR_OPTIMIZATION_EVIDENCE '+JSON.stringify(result.report));
    if(!scale&&process.env.ARCTIC_LINEAR_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_LINEAR_OPTIMIZATION_REPORT,
      JSON.stringify({...result.report,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
  }
});
test('LINEAR proof preserves one-ULP changes and skips unsupported interpolation and layouts',()=>{
  const input=linearFixture({perturbed:true}),result=reduceLinearKeys(input);
  assert.equal(result.removedKeys,155);
  const {json,bin}=parseGlb(result.bytes),view=json.bufferViews[4];
  assert.ok(Array.from({length:json.accessors[4].count},(_,i)=>bin.readFloatLE(view.byteOffset+i*4)).includes(1.875));
  assert.throws(()=>verifyLinearEquivalence(input,reduceLinearKeys(linearFixture()).bytes,[{animation:0,sampler:0,removed:158}]),/LINEAR interpolation changed/);
  assert.equal(reduceLinearKeys(linearFixture({negativeZero:true})).removedKeys,0);
  for(const interpolation of ['STEP','CUBICSPLINE']){
    const {json,bin}=parseGlb(linearFixture());json.animations[0].samplers[0].interpolation=interpolation;
    assert.equal(reduceLinearKeys(encode(json,bin)).removedKeys,0);
  }
  for(const path of ['rotation','weights']){
    const {json,bin}=parseGlb(linearFixture());json.animations[0].channels[0].target.path=path;
    assert.equal(reduceLinearKeys(encode(json,bin)).removedKeys,0);
  }
  const shared=parseGlb(linearFixture());
  shared.json.animations[0].samplers.push(structuredClone(shared.json.animations[0].samplers[0]));
  assert.equal(reduceLinearKeys(encode(shared.json,shared.bin)).removedKeys,0);
  const overlap=parseGlb(linearFixture());
  overlap.json.bufferViews.push({buffer:0,byteOffset:overlap.json.bufferViews[4].byteOffset+4,byteLength:4});
  assert.equal(reduceLinearKeys(encode(overlap.json,overlap.bin)).removedKeys,0);
});

const {quaternionFixture}=require('./synthetic_quaternion_fixture.cjs');
const {reduceQuaternionKeys,verifyQuaternionEquivalence}=require('./optimize_glb.cjs');
test('quaternion plateaus reduce exactly while rotating interval endpoints remain intact',async()=>{
  for(const implicit of [false,true]){
    const input=quaternionFixture({implicit}),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
    const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
    const result=await optimize(input,spec,m,'core-glb-exact-quaternion-plateaus-v1');
    assert.equal(result.report.removedQuaternionKeys,157);
    assert.equal(result.report.removedLinearKeys,0);
    assert.equal(result.report.removedStepKeys,0);
    assert.equal(result.report.animationPayloadBytesSaved,3140);
    assert.deepEqual(result.report.before.clips,result.report.after.clips);
    assert.deepEqual(reduceQuaternionKeys(input).bytes,result.bytes);
    assert.deepEqual(reduceQuaternionKeys(result.bytes).bytes,result.bytes);
    const proof=result.report.reducedQuaternionSamplers;
    assert.deepEqual(verifyQuaternionEquivalence(input,result.bytes,proof),{removed:157,saved:3140});
    const {json,bin}=parseGlb(result.bytes),start=json.bufferViews[4].byteOffset;
    assert.deepEqual(Array.from({length:4},(_,i)=>bin.readFloatLE(start+i*4)),[0,118/32,120/32,7.5]);
    const shifted=Buffer.from(bin);shifted.writeFloatLE(117/32,start+4);
    assert.throws(()=>verifyQuaternionEquivalence(input,encode(json,shifted),proof),/Quaternion plateau changed|Invented LINEAR event|Retained LINEAR key changed/);
    const value=Buffer.from(bin);value[json.bufferViews[5].byteOffset+32]^=1;
    assert.throws(()=>verifyQuaternionEquivalence(input,encode(json,value),proof),/Quaternion plateau changed|Retained LINEAR key changed/);
    const mesh=Buffer.from(bin);mesh[0]^=1;
    assert.throws(()=>verifyQuaternionEquivalence(input,encode(json,mesh),proof),/Non-LINEAR buffer view bytes changed/);
    console.log('SYNTHETIC_QUATERNION_OPTIMIZATION_EVIDENCE '+JSON.stringify(result.report));
    if(!implicit&&process.env.ARCTIC_QUATERNION_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_QUATERNION_OPTIMIZATION_REPORT,
      JSON.stringify({...result.report,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
  }
});
test('quaternion optimization preserves sign changes and tiny excursions, refuses incompatible layouts',()=>{
  const ordinary=quaternionFixture(),base=reduceQuaternionKeys(ordinary);
  for(const opts of [{flip:true},{perturbed:true}]){
    const input=quaternionFixture(opts),result=reduceQuaternionKeys(input);
    assert.equal(result.removedKeys,154);
    const {json,bin}=parseGlb(result.bytes),view=json.bufferViews[4];
    assert.ok(Array.from({length:json.accessors[4].count},(_,i)=>bin.readFloatLE(view.byteOffset+i*4)).includes(60/32));
    assert.throws(()=>verifyQuaternionEquivalence(input,base.bytes,base.quaternionSamplers),/Quaternion plateau changed/);
  }
  assert.equal(reduceQuaternionKeys(quaternionFixture({unique:true})).removedKeys,0);
  for(const interpolation of ['STEP','CUBICSPLINE']){
    const {json,bin}=parseGlb(ordinary);json.animations[0].samplers[0].interpolation=interpolation;
    assert.equal(reduceQuaternionKeys(encode(json,bin)).removedKeys,0);
  }
  assert.equal(reduceQuaternionKeys(linearFixture()).removedKeys,0);
  const shared=parseGlb(ordinary);
  shared.json.animations[0].samplers.push(structuredClone(shared.json.animations[0].samplers[0]));
  assert.equal(reduceQuaternionKeys(encode(shared.json,shared.bin)).removedKeys,0);
  const overlap=parseGlb(ordinary);
  overlap.json.bufferViews.push({buffer:0,byteOffset:overlap.json.bufferViews[4].byteOffset+4,byteLength:4});
  assert.equal(reduceQuaternionKeys(encode(overlap.json,overlap.bin)).removedKeys,0);
});

const {combinedFixture}=require('./synthetic_combined_fixture.cjs');
const {verifyCombinedEquivalence}=require('./optimize_glb.cjs');
test('combined profile accumulates every independent savings category and reconstructs its exact chain',async()=>{
  const input=combinedFixture(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const result=await optimize(input,spec,m,'core-glb-combined-lossless-v1'),r=result.report;
  assert.equal(r.stages.length,7);
  assert.equal(r.removedDuplicateVertices,2);
  assert.equal(r.vertexPayloadBytesSaved,64);
  assert.equal(r.indexAccessorBytesSaved,24);
  assert.equal(r.removedStepKeys,77);
  assert.equal(r.removedLinearKeys,158);
  assert.equal(r.removedQuaternionKeys,157);
  assert.equal(r.animationPayloadBytesSaved,1232+2528+3140);
  assert.equal(r.embeddedImageBytesSaved,1006);
  assert.equal(r.duplicateImageViewCount,1);
  assert.deepEqual(r.before.clips,r.after.clips);
  assert.equal(r.stages[0].inputSHA256,sha(input));
  assert.equal(r.stages.at(-1).outputSHA256,sha(result.bytes));
  assert.equal(r.stages.reduce((n,s)=>n+s.bytesSaved,0),r.bytesSaved);
  for(let i=1;i<r.stages.length;i++)assert.equal(r.stages[i-1].outputSHA256,r.stages[i].inputSHA256);
  for(const stage of r.stages){
    const single=await optimize(input,spec,m,stage.profile);
    assert.ok(result.bytes.length<single.bytes.length);
  }
  assert.equal(await verifyCombinedEquivalence(input,result.bytes,spec,m,r),true);
  const forged=structuredClone(r);forged.stages[1].inputSHA256='0'.repeat(64);
  await assert.rejects(verifyCombinedEquivalence(input,result.bytes,spec,m,forged),/Combined proof or provenance mismatch/);
  const changed=Buffer.from(result.bytes);changed[changed.length-8]^=1;
  await assert.rejects(verifyCombinedEquivalence(input,changed,spec,m,r),/Combined derivative bytes mismatch/);
  await assert.rejects(optimize(input,spec,{...m,runtime:{sha256:'0'.repeat(64)}},'core-glb-combined-lossless-v1'),/digest mismatch/);
  console.log('SYNTHETIC_COMBINED_OPTIMIZATION_EVIDENCE '+JSON.stringify(r));
  if(process.env.ARCTIC_COMBINED_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_COMBINED_OPTIMIZATION_REPORT,
    JSON.stringify({...r,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
});
test('combined profile preserves no-benefit inputs and reports every stage',async()=>{
  const input=fixture(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const r=await optimize(input,spec,m,'core-glb-combined-lossless-v1');
  assert.deepEqual(r.bytes,input);
  assert.equal(r.report.status,'no-benefit');
  assert.equal(r.report.bytesSaved,0);
  assert.equal(r.report.stages.length,7);
  assert.ok(r.report.stages.every(s=>s.inputSHA256===s.outputSHA256&&s.bytesSaved===0));
});

const {primitiveFixture}=require('./synthetic_primitive_fixture.cjs');
const {consolidatePrimitives,verifyPrimitiveEquivalence}=require('./optimize_glb.cjs');
test('consolidation retains ordered triangles and shared bytes while reducing submitted primitives',async()=>{
  const input=primitiveFixture(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const result=await optimize(input,spec,m,'core-glb-contiguous-shared-primitive-consolidation-v1'),r=result.report;
  assert.equal(r.before.drawCalls,24);assert.equal(r.after.drawCalls,1);
  assert.equal(r.drawCallsSaved,23);assert.equal(r.consolidatedPrimitives,23);
  assert.equal(r.before.triangles,24);assert.equal(r.after.triangles,24);
  assert.equal(r.removedRepeatedVertexReferences,92);assert.equal(r.removedDuplicateVertices,0);
  assert.deepEqual(r.before.geometryReferencedViewBytes,r.after.geometryReferencedViewBytes);
  assert.deepEqual(verifyPrimitiveEquivalence(input,result.bytes),{removedPrimitives:23,removedRepeatedVertexReferences:92});
  assert.deepEqual(consolidatePrimitives(input).bytes,result.bytes);
  assert.deepEqual(consolidatePrimitives(result.bytes).bytes,result.bytes);
  const {json,bin}=parseGlb(result.bytes),changed=Buffer.from(bin);
  changed.writeUInt16LE(1,json.bufferViews[3].byteOffset);
  assert.throws(()=>verifyPrimitiveEquivalence(input,encode(json,changed)),/triangle corner changed/);
  const mesh=Buffer.from(bin);mesh[0]^=1;
  assert.throws(()=>verifyPrimitiveEquivalence(input,encode(json,mesh)),/buffer view bytes changed/);
  json.materials[0].doubleSided=true;
  assert.throws(()=>verifyPrimitiveEquivalence(input,encode(json,bin)),/primitive JSON change/);
  console.log('SYNTHETIC_PRIMITIVE_OPTIMIZATION_EVIDENCE '+JSON.stringify(r));
  if(process.env.ARCTIC_PRIMITIVE_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_PRIMITIVE_OPTIMIZATION_REPORT,
    JSON.stringify({...r,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
});
test('primitive consolidation refuses transparent materials, differing attributes, reordered and shared index slices',()=>{
  assert.equal(consolidatePrimitives(primitiveFixture({transparent:true})).removedPrimitives,0);
  for(const mutate of [
    j=>{j.meshes[0].primitives[1].attributes.NORMAL=0;},
    j=>{j.materials.push(structuredClone(j.materials[0]));j.meshes[0].primitives[1].material=1;},
    j=>{j.meshes[0].primitives.reverse();},
    j=>{j.meshes[0].primitives[1].indices=j.meshes[0].primitives[0].indices;},
    j=>{j.meshes[0].primitives[1].extras={authored:true};},
    j=>{j.bufferViews.push({buffer:0,byteOffset:132,byteLength:4});},
    j=>{j.accessors[4].min=[0];}
  ]){
    const {json,bin}=parseGlb(primitiveFixture());mutate(json);
    assert.equal(consolidatePrimitives(encode(json,bin)).removedPrimitives,0);
  }
});

const {disjointFixture}=require('./synthetic_disjoint_fixture.cjs');
const {consolidateDisjointPrimitives,verifyDisjointEquivalence}=require('./optimize_glb.cjs');
test('disjoint consolidation preserves every record and rebases all corners, with independent verification',async()=>{
  const input=disjointFixture(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const result=await optimize(input,spec,m,'core-glb-disjoint-primitive-consolidation-v1'),r=result.report;
  assert.equal(r.before.drawCalls,16);assert.equal(r.after.drawCalls,1);
  assert.equal(r.drawCallsSaved,15);assert.equal(r.before.triangles,64);assert.equal(r.after.triangles,64);
  assert.equal(r.before.vertices,64);assert.equal(r.after.vertices,64);
  assert.deepEqual(r.before.geometryReferencedViewBytes,r.after.geometryReferencedViewBytes);
  assert.deepEqual(r.before.clips,r.after.clips);
  assert.equal(r.before.animationReferencedViewBytes,r.after.animationReferencedViewBytes);
  assert.deepEqual(verifyDisjointEquivalence(input,result.bytes),{removedPrimitives:15,removedRepeatedVertexReferences:0});
  assert.deepEqual(consolidateDisjointPrimitives(input).bytes,result.bytes);
  assert.deepEqual(consolidateDisjointPrimitives(result.bytes).bytes,result.bytes);
  const {json,bin}=parseGlb(result.bytes),p=json.meshes[0].primitives[0];
  const idx=json.bufferViews[json.accessors[p.indices].bufferView],bad=Buffer.from(bin);
  bad.writeUInt16LE(0,idx.byteOffset+24);
  assert.throws(()=>verifyDisjointEquivalence(input,encode(json,bad)),/triangle corner changed/);
  const changed=Buffer.from(bin);changed[json.bufferViews[json.accessors[p.attributes.POSITION].bufferView].byteOffset]^=1;
  assert.throws(()=>verifyDisjointEquivalence(input,encode(json,changed)),/vertex record changed/);
  const anim=Buffer.from(bin);anim[json.bufferViews[json.accessors[json.animations[0].samplers[0].input].bufferView].byteOffset]^=1;
  assert.throws(()=>verifyDisjointEquivalence(input,encode(json,anim)),/Unrelated view changed/);
  console.log('SYNTHETIC_DISJOINT_OPTIMIZATION_EVIDENCE '+JSON.stringify(r));
  if(process.env.ARCTIC_DISJOINT_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_DISJOINT_OPTIMIZATION_REPORT,
    JSON.stringify({...r,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
});
test('disjoint consolidation rejects incompatible, shared and overlapping layouts',()=>{
  assert.equal(consolidateDisjointPrimitives(disjointFixture({transparent:true})).removedPrimitives,0);
  for(const mutate of [
    j=>{j.meshes[0].primitives[1].attributes.NORMAL=0;},
    j=>{j.materials.push(structuredClone(j.materials[0]));j.meshes[0].primitives[1].material=1;},
    j=>{j.meshes[0].primitives[1].extras={authored:true};},
    j=>{j.bufferViews.push({buffer:0,byteOffset:4,byteLength:4});},
    j=>{j.accessors[j.meshes[0].primitives[1].indices].componentType=5125;},
    j=>{j.animations[0].samplers[0].output=0;}
  ]){
    const {json,bin}=parseGlb(disjointFixture());mutate(json);
    assert.equal(consolidateDisjointPrimitives(encode(json,bin)).removedPrimitives,0);
  }
});

const {timelineFixture}=require('./synthetic_timeline_fixture.cjs');
const {deduplicateTimelines,verifyTimelineEquivalence}=require('./optimize_glb.cjs');
test('identical timestamp views share storage without altering any sampler or output',async()=>{
  const input=timelineFixture(),spec=require('./manifest.json').assets.find(a=>a.id==='ice-floe-a');
  const m={id:spec.id,revision:'a'.repeat(64),origin:'center',source:{sha256:'b'.repeat(64)},runtime:{sha256:sha(input)}};
  const result=await optimize(input,spec,m,'core-glb-identical-animation-timelines-v1'),r=result.report;
  assert.equal(r.removedTimelineViews,11);assert.equal(r.timelinePayloadBytesSaved,7084);
  assert.equal(r.animationPayloadBytesSaved,7084);assert.equal(r.removedLinearKeys,0);assert.equal(r.removedStepKeys,0);
  assert.deepEqual(r.before.clips,r.after.clips);
  assert.deepEqual(r.before.geometryReferencedViewBytes,r.after.geometryReferencedViewBytes);
  assert.deepEqual(verifyTimelineEquivalence(input,result.bytes,r.duplicateAnimationTimelineViews),{removedTimelineViews:11,animationBytesSaved:7084});
  assert.deepEqual(deduplicateTimelines(input).bytes,result.bytes);
  assert.deepEqual(deduplicateTimelines(result.bytes).bytes,result.bytes);
  const src=parseGlb(input),{json,bin}=parseGlb(result.bytes);
  assert.deepEqual(json.animations,src.json.animations);
  assert.equal(json.accessors.length,src.json.accessors.length);
  assert.equal(new Set(json.animations.map(a=>json.accessors[a.samplers[0].input].bufferView)).size,1);
  const timeline=json.bufferViews[json.accessors[json.animations[0].samplers[0].input].bufferView],changed=Buffer.from(bin);
  changed[timeline.byteOffset+4]^=1;
  assert.throws(()=>verifyTimelineEquivalence(input,encode(json,changed),r.duplicateAnimationTimelineViews),/view bytes changed/);
  const output=json.bufferViews[json.accessors[json.animations[1].samplers[0].output].bufferView],bad=Buffer.from(bin);
  bad[output.byteOffset]^=1;
  assert.throws(()=>verifyTimelineEquivalence(input,encode(json,bad),r.duplicateAnimationTimelineViews),/view bytes changed/);
  json.animations[0].samplers[0].interpolation='STEP';
  assert.throws(()=>verifyTimelineEquivalence(input,encode(json,bin),r.duplicateAnimationTimelineViews),/metadata change/);
  console.log('SYNTHETIC_TIMELINE_OPTIMIZATION_EVIDENCE '+JSON.stringify(r));
  if(process.env.ARCTIC_TIMELINE_OPTIMIZATION_REPORT)fs.writeFileSync(process.env.ARCTIC_TIMELINE_OPTIMIZATION_REPORT,
    JSON.stringify({...r,evidenceType:'synthetic-nonproduction',head:process.env.HEAD_SHA},null,2)+'\n',{flag:'wx'});
});
test('timeline sharing excludes distinct timestamps, aliases, overlapping and annotated views',()=>{
  const different=timelineFixture({different:true}),result=deduplicateTimelines(different);
  assert.equal(result.timelinePairs.length,10);
  const {json,bin}=parseGlb(result.bytes);
  assert.equal(new Set(json.animations.map(a=>json.accessors[a.samplers[0].input].bufferView)).size,2);
  assert.throws(()=>verifyTimelineEquivalence(different,result.bytes,[[26,4]]),/timestamps differ/);
  for(const mutate of [
    j=>{j.bufferViews[4].name='authored timeline';},
    j=>{j.accessors.push(structuredClone(j.accessors[4]));},
    j=>{j.bufferViews.push({buffer:0,byteOffset:j.bufferViews[4].byteOffset+4,byteLength:4});},
    j=>{j.animations[1].samplers[0].output=4;},
    j=>{j.images=[{bufferView:4,mimeType:'image/png'}];}
  ]){
    const {json,bin}=parseGlb(timelineFixture({count:2}));mutate(json);
    assert.equal(deduplicateTimelines(encode(json,bin)).timelinePairs.length,0);
  }
  const {json:j,bin:data}=parseGlb(timelineFixture({count:2})),bad=Buffer.from(data);
  bad.writeFloatLE(0,j.bufferViews[4].byteOffset+4);
  assert.equal(deduplicateTimelines(encode(j,bad)).timelinePairs.length,0);
});
