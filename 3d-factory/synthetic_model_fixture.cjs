'use strict';
// Synthetic geometry for isolated QA only. Never submit as artwork.
function glb(j,bin=Buffer.alloc(4)){
 const json=Buffer.from(JSON.stringify(j));const pad=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
 const h=Buffer.alloc(20);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+pad.length+bin.length,8);h.writeUInt32LE(pad.length,12);h.writeUInt32LE(0x4e4f534a,16);
 const b=Buffer.alloc(8);b.writeUInt32LE(bin.length);b.writeUInt32LE(0x004e4942,4);
 return Buffer.concat([h,pad,b,bin]);
}
function fixture({scale=1,degenerate=false,skin=false,animation=false,texture=false}={}){
 const points=[-1,-.5,-1,1,-.5,-1,0,-.5,1,0,.5,0];
 if(degenerate){points[6]=0;points[7]=-.5;points[8]=-1;}
 const normals=Array.from({length:4},()=>[0,1,0]).flat(),uv=[0,0,1,0,.5,1,.5,.5];
 const indices=[0,2,1,0,1,3,1,2,3,2,0,3];
 const bin=Buffer.alloc(152);
 [...points,...normals,...uv].forEach((v,i)=>bin.writeFloatLE(v,i*4));indices.forEach((v,i)=>bin.writeUInt16LE(v,128+i*2));
 const j={asset:{version:'2.0'},buffers:[{byteLength:bin.length}],
 bufferViews:[{buffer:0,byteOffset:0,byteLength:48,target:34962},{buffer:0,byteOffset:48,byteLength:48,target:34962},{buffer:0,byteOffset:96,byteLength:32,target:34962},{buffer:0,byteOffset:128,byteLength:24,target:34963}],
 accessors:[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-1,-.5,-1],max:[1,.5,degenerate?0:1]},
 {bufferView:1,componentType:5126,count:4,type:'VEC3'},{bufferView:2,componentType:5126,count:4,type:'VEC2'},{bufferView:3,componentType:5123,count:12,type:'SCALAR'}],
 materials:[{pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:1}}],
 meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0}]}],
 nodes:[{mesh:0,scale:Array.isArray(scale)?scale:[scale,scale,scale]}],scenes:[{nodes:[0]}],scene:0};
 if(skin){j.nodes[0].skin=0;j.skins=[{joints:[99]}];}
 if(animation)j.animations=[{name:'bad',samplers:[{input:3,output:0}],channels:[{sampler:0,target:{node:99,path:'translation'}}]}];
 if(texture){j.images=[{bufferView:99,mimeType:'image/png'}];j.textures=[{source:0}];j.materials[0].pbrMetallicRoughness.baseColorTexture={index:0};}
 return glb(j,bin);
}
module.exports={glb,fixture};
