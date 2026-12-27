'use strict';
// Exact nonuniform binary-fraction timeline, synthetic rigid-node motion.
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
function linearFixture({scale=false,implicit=false,perturbed=false,negativeZero=false}={}){
  const {json,bin}=parseGlb(fixture());
  const count=161,times=Buffer.alloc(count*4),values=Buffer.alloc(count*12);
  for(let i=0;i<count;i++){
    const t=(i+Math.floor(i/2))/32;
    times.writeFloatLE(t,i*4);
    // One slope change at i=80 (t=3.75), exact binary fractions.
    const x=t<=3.75?t*.25:3.75*.25-(t-3.75)*.5;
    values.writeFloatLE((scale?2:0)+x,i*12);
    values.writeFloatLE(scale?1:0,i*12+4);
    values.writeFloatLE(scale?1:t*.125,i*12+8);
  }
  if(perturbed){const pos=40*12;values.writeUInt32LE(values.readUInt32LE(pos)+1,pos);}
  if(negativeZero)values.writeUInt32LE(0x80000000,12+4);
  const offset=bin.length;
  json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:times.length},
    {buffer:0,byteOffset:offset+times.length,byteLength:values.length});
  json.accessors.push({bufferView:4,componentType:5126,count,type:'SCALAR',min:[0],max:[7.5]},
    {bufferView:5,componentType:5126,count,type:'VEC3'});
  const sampler={input:4,output:5};if(!implicit)sampler.interpolation='LINEAR';
  json.animations=[{name:'synthetic-linear',samplers:[sampler],
    channels:[{sampler:0,target:{node:0,path:scale?'scale':'translation'}}]}];
  json.buffers[0].byteLength=offset+times.length+values.length;
  return encode(json,Buffer.concat([bin,times,values]));
}
module.exports={linearFixture};
