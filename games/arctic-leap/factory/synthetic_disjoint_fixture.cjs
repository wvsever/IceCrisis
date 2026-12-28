'use strict';
// Separate exact attribute and index buffers, synthetic nonproduction asset.
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
const {stepFixture}=require('./synthetic_step_fixture.cjs');
function disjointFixture({count=16,transparent=false}={}){
  const {json,bin}=parseGlb(fixture());
  const original=structuredClone(json.meshes[0].primitives[0]),views=structuredClone(json.bufferViews),accessors=structuredClone(json.accessors);
  json.meshes[0].primitives=[];json.accessors=[];json.bufferViews=[];
  let offset=0;const chunks=[];
  function append(v,x,data){
    const pad=(4-offset%4)%4;chunks.push(Buffer.alloc(pad));offset+=pad;
    const view=json.bufferViews.length;json.bufferViews.push({...v,byteOffset:offset});
    chunks.push(data);offset+=data.length;
    const id=json.accessors.length;json.accessors.push({...x,bufferView:view});return id;
  }
  for(let i=0;i<count;i++){
    const p={...original,attributes:{}};
    for(const [k,id] of Object.entries(original.attributes)){
      const v=views[id],x=structuredClone(accessors[id]),data=Buffer.from(bin.subarray(v.byteOffset,v.byteOffset+v.byteLength));
      if(k==='POSITION'){
        const xs=[];
        for(let n=0;n<4;n++){data.writeFloatLE(data.readFloatLE(n*12)+i/128,n*12);xs.push(data.readFloatLE(n*12));}
        x.min[0]=Math.min(...xs);x.max[0]=Math.max(...xs);
      }
      p.attributes[k]=append(v,x,data);
    }
    const v=views[3],data=Buffer.from(bin.subarray(v.byteOffset,v.byteOffset+v.byteLength));
    p.indices=append(v,accessors[3],data);
    json.meshes[0].primitives.push(p);
  }
  // Unrelated animation views/accessor references must survive renumbering.
  const s=parseGlb(stepFixture()),animation=structuredClone(s.json.animations[0]);
  for(const key of ['input','output']){
    const x=s.json.accessors[animation.samplers[0][key]],v=s.json.bufferViews[x.bufferView];
    animation.samplers[0][key]=append(v,x,s.bin.subarray(v.byteOffset,v.byteOffset+v.byteLength));
  }
  json.animations=[animation];
  if(transparent)json.materials[0].alphaMode='BLEND';
  json.buffers[0].byteLength=offset;
  return encode(json,Buffer.concat(chunks));
}
module.exports={disjointFixture};
