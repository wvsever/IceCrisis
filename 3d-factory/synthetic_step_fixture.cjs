'use strict';
// Deliberately redundant animation on synthetic geometry, not production art.
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
function stepFixture({interpolation='STEP',unique=false,rotation=false}={}){
  const {json,bin}=parseGlb(fixture());
  const count=80,times=Buffer.alloc(count*4),width=rotation?16:12,values=Buffer.alloc(count*width);
  for(let i=0;i<count;i++){
    times.writeFloatLE(i*.125,i*4);
    if(rotation){
      // Identity and 180 degree unit quaternion, repeated exact STEP values.
      values.writeFloatLE(i<40?1:0,i*width+12);
      values.writeFloatLE(i<40?0:1,i*width+4);
    }else values.writeFloatLE(unique?i*.01:i<40?0:1,i*width);
  }
  const offset=bin.length;
  json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:times.length},
    {buffer:0,byteOffset:offset+times.length,byteLength:values.length});
  json.accessors.push({bufferView:4,componentType:5126,count,type:'SCALAR',min:[0],max:[(count-1)*.125]},
    {bufferView:5,componentType:5126,count,type:rotation?'VEC4':'VEC3'});
  json.animations=[{name:'synthetic-step',samplers:[{input:4,output:5,interpolation}],
    channels:[{sampler:0,target:{node:0,path:rotation?'rotation':'translation'}}]}];
  json.buffers[0].byteLength=offset+times.length+values.length;
  return encode(json,Buffer.concat([bin,times,values]));
}
module.exports={stepFixture};
