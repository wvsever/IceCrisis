'use strict';
// Separate input views with identical nonuniform sampling, distinct output
// values and clips. Synthetic rigid-node evidence only.
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
function timelineFixture({count=12,different=false}={}){
  const {json,bin}=parseGlb(fixture());
  const keys=161,chunks=[bin];let offset=bin.length;json.animations=[];
  function append(data,type,min,max){
    const view=json.bufferViews.length;
    json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length});
    chunks.push(data);offset+=data.length;
    const id=json.accessors.length,x={bufferView:view,componentType:5126,count:keys,type};
    if(min!==undefined){x.min=min;x.max=max;}
    json.accessors.push(x);return id;
  }
  for(let clip=0;clip<count;clip++){
    const times=Buffer.alloc(keys*4),values=Buffer.alloc(keys*12);
    for(let i=0;i<keys;i++){
      let t=(i+Math.floor(i/2))/32;
      if(different&&clip===count-1&&i===40)t+=1/128;
      times.writeFloatLE(t,i*4);
      values.writeFloatLE((i%2?.25:.125)+clip/128,i*12);
      values.writeFloatLE(i/256,i*12+4);
    }
    const input=append(times,'SCALAR',[0],[7.5]),output=append(values,'VEC3');
    json.animations.push({name:'synthetic-timeline-'+clip,
      samplers:[{input,output,interpolation:clip%2?'STEP':'LINEAR'}],
      channels:[{sampler:0,target:{node:0,path:'translation'}}]});
  }
  json.buffers[0].byteLength=offset;
  return encode(json,Buffer.concat(chunks));
}
module.exports={timelineFixture};
