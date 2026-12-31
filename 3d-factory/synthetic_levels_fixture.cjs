'use strict';
// Synthetic, nonproduction: a bumpy closed ellipsoid with a texture seam.
const {glb}=require('./synthetic_model_fixture.cjs');
function levelsFixture({columns=80,rows=40,bump=.04}={}){
  const points=[],normals=[],uv=[],indices=[];
  for(let r=0;r<=rows;r++)for(let c=0;c<=columns;c++){
    const a=(c%columns)/columns*2*Math.PI,b=r/rows*Math.PI,ring=r===0||r===rows?0:Math.sin(b);
    const n=[ring*Math.cos(a),Math.cos(b),ring*Math.sin(a)],size=1+bump*Math.sin(5*a)*ring**2*Math.sin(3*b);
    points.push(n[0]*size,n[1]*.5*size,n[2]*size);normals.push(...n);uv.push(c/columns,r/rows);
  }
  const at=(r,c)=>r*(columns+1)+c;
  for(let r=0;r<rows;r++)for(let c=0;c<columns;c++){
    if(r>0)indices.push(at(r,c),at(r,c+1),at(r+1,c));
    if(r<rows-1)indices.push(at(r,c+1),at(r+1,c+1),at(r+1,c));
  }
  const count=points.length/3,bin=Buffer.alloc(count*32+indices.length*2);
  [...points,...normals,...uv].forEach((v,i)=>bin.writeFloatLE(v,i*4));
  indices.forEach((v,i)=>bin.writeUInt16LE(v,count*32+i*2));
  const stored=Array.from({length:count*3},(_,i)=>bin.readFloatLE(i*4));
  const bound=f=>[0,1,2].map(k=>stored.reduce((m,v,i)=>i%3===k?f(m,v):m,f===Math.min?Infinity:-Infinity));
  const view=(byteOffset,byteLength,target)=>({buffer:0,byteOffset,byteLength,target});
  return glb({asset:{version:'2.0'},buffers:[{byteLength:bin.length}],
    bufferViews:[view(0,count*12,34962),view(count*12,count*12,34962),view(count*24,count*8,34962),view(count*32,indices.length*2,34963)],
    accessors:[{bufferView:0,componentType:5126,count,type:'VEC3',min:bound(Math.min),max:bound(Math.max)},
      {bufferView:1,componentType:5126,count,type:'VEC3'},{bufferView:2,componentType:5126,count,type:'VEC2'},
      {bufferView:3,componentType:5123,count:indices.length,type:'SCALAR'}],
    materials:[{pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:1}}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0}]}],
    nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0},bin);
}
module.exports={levelsFixture};
