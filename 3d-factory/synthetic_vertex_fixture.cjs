'use strict';
// Deliberately duplicated corners in synthetic tetrahedron; not artwork.
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
function duplicateVertexFixture({uv=false,normal=false,weights=false}={}){
  const {json,bin}=parseGlb(fixture());
  const chunks=[];let offset=0;
  for(const [i,width] of [[0,12],[1,12],[2,8]]){
    const v=json.bufferViews[i],orig=bin.subarray(v.byteOffset,v.byteOffset+v.byteLength);
    const data=Buffer.concat([orig,orig.subarray(0,width*2)]);
    if(i===2&&uv){data.writeFloatLE(.25,4*width);data.writeFloatLE(.75,5*width);}
    if(i===1&&normal){for(const k of [4,5]){data.writeFloatLE(1,k*width);data.writeFloatLE(0,k*width+4);}}
    v.byteOffset=offset;v.byteLength=data.length;json.accessors[i].count=6;
    chunks.push(data);offset+=data.length;
  }
  const idx=Buffer.from(bin.subarray(128));idx.writeUInt16LE(4,0);idx.writeUInt16LE(5,4);
  json.bufferViews[3].byteOffset=offset;chunks.push(idx);offset+=idx.length;
  if(weights){
    // Low-level eligibility fixture, not a complete structurally valid rig.
    const joints=Buffer.alloc(24),w=Buffer.alloc(96);
    for(let i=0;i<6;i++)w.writeFloatLE(1,i*16);
    for(const i of [4,5]){w.writeFloatLE(.5,i*16);w.writeFloatLE(.5,i*16+4);joints[i*4+1]=1;}
    for(const [semantic,data,type] of [['JOINTS_0',joints,5121],['WEIGHTS_0',w,5126]]){
      const view=json.bufferViews.length,accessor=json.accessors.length;
      json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target:34962});
      json.accessors.push({bufferView:view,componentType:type,count:6,type:'VEC4'});
      json.meshes[0].primitives[0].attributes[semantic]=accessor;
      chunks.push(data);offset+=data.length;
    }
  }
  json.buffers[0].byteLength=offset;
  return encode(json,Buffer.concat(chunks));
}
module.exports={duplicateVertexFixture};
