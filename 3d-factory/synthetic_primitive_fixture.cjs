'use strict';
// Repeated indexed tetrahedron triangles split across shared attribute draws.
// Synthetic only; deliberately no production performance extrapolation.
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
function primitiveFixture({count=24,transparent=false}={}){
  const {json,bin}=parseGlb(fixture());
  const original=json.meshes[0].primitives[0],indices=bin.subarray(128);
  const bytes=Buffer.alloc(count*6);
  json.accessors.pop();
  json.meshes[0].primitives=[];
  for(let i=0;i<count;i++){
    indices.copy(bytes,i*6,(i%4)*6,(i%4+1)*6);
    const index=json.accessors.length;
    json.accessors.push({bufferView:3,byteOffset:i*6,componentType:5123,count:3,type:'SCALAR'});
    json.meshes[0].primitives.push({...structuredClone(original),indices:index});
  }
  if(transparent)json.materials[0].alphaMode='BLEND';
  json.bufferViews[3].byteLength=bytes.length;
  json.buffers[0].byteLength=128+bytes.length;
  return encode(json,Buffer.concat([bin.subarray(0,128),bytes]));
}
module.exports={primitiveFixture};
