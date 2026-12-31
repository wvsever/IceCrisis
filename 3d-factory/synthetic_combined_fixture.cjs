'use strict';
// Combined nonproduction fixture: duplicated vertices, wide indices,
// redundant STEP/LINEAR/rotation keys, identical embedded PNG payloads.
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
const {duplicateVertexFixture}=require('./synthetic_vertex_fixture.cjs');
const {duplicateImageFixture}=require('./synthetic_image_fixture.cjs');
const {stepFixture}=require('./synthetic_step_fixture.cjs');
const {linearFixture}=require('./synthetic_linear_fixture.cjs');
const {quaternionFixture}=require('./synthetic_quaternion_fixture.cjs');
function combinedFixture(){
  const {json,bin}=parseGlb(duplicateVertexFixture());
  const old=json.bufferViews[3],wide=Buffer.alloc(48);
  for(let i=0;i<12;i++)wide.writeUInt32LE(bin.readUInt16LE(old.byteOffset+i*2),i*4);
  const chunks=[bin.subarray(0,old.byteOffset),wide];let offset=old.byteOffset+wide.length;
  old.byteLength=wide.length;json.accessors[3].componentType=5125;
  function appendView(src,i){
    const v=src.json.bufferViews[i],pad=(4-offset%4)%4;
    chunks.push(Buffer.alloc(pad));offset+=pad;
    const id=json.bufferViews.length;
    json.bufferViews.push({...v,byteOffset:offset});
    chunks.push(src.bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength));offset+=v.byteLength;
    return id;
  }
  json.animations=[];
  for(const bytes of [stepFixture(),linearFixture(),quaternionFixture()]){
    const src=parseGlb(bytes),animation=structuredClone(src.json.animations[0]);
    for(const sampler of animation.samplers)for(const key of ['input','output']){
      const accessor={...src.json.accessors[sampler[key]]};
      accessor.bufferView=appendView(src,accessor.bufferView);
      sampler[key]=json.accessors.length;json.accessors.push(accessor);
    }
    json.animations.push(animation);
  }
  const image=parseGlb(duplicateImageFixture());
  json.images=image.json.images.map(i=>({...i,bufferView:appendView(image,i.bufferView)}));
  json.textures=image.json.textures;json.materials=image.json.materials;
  json.buffers[0].byteLength=offset;
  return encode(json,Buffer.concat(chunks));
}
module.exports={combinedFixture};
