'use strict';
// Repeated rotations with narrow changing intervals, synthetic rigid node.
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
function quaternionFixture({implicit=false,flip=false,perturbed=false,unique=false}={}){
  const {json,bin}=parseGlb(fixture());
  const count=161,times=Buffer.alloc(count*4),values=Buffer.alloc(count*16);
  for(let i=0;i<count;i++){
    times.writeFloatLE((i+Math.floor(i/2))/32,i*4);
    let q=i<80?[0,0,0,1]:[.5,.5,.5,.5];
    if(unique)q=i%2?[.5,.5,.5,.5]:[0,0,0,1];
    if(flip&&i===40)q=[0,0,0,-1];
    if(perturbed&&i===40)q=[.0009765625,0,0,Math.sqrt(1-2**-20)];
    q.forEach((v,k)=>values.writeFloatLE(v,i*16+k*4));
  }
  const offset=bin.length;
  json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:times.length},
    {buffer:0,byteOffset:offset+times.length,byteLength:values.length});
  json.accessors.push({bufferView:4,componentType:5126,count,type:'SCALAR',min:[0],max:[7.5]},
    {bufferView:5,componentType:5126,count,type:'VEC4'});
  const sampler={input:4,output:5};if(!implicit)sampler.interpolation='LINEAR';
  json.animations=[{name:'synthetic-quaternion',samplers:[sampler],
    channels:[{sampler:0,target:{node:0,path:'rotation'}}]}];
  json.buffers[0].byteLength=offset+times.length+values.length;
  return encode(json,Buffer.concat([bin,times,values]));
}
module.exports={quaternionFixture};
