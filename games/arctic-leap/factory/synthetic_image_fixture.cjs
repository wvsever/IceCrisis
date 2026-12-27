'use strict';
// Synthetic nonproduction fixture only.
const {fixture}=require('./synthetic_model_fixture.cjs');
const {parseGlb}=require('./validate.cjs');
const {encode}=require('./optimize_glb.cjs');
function duplicateImageFixture(different=false){
  const {crc}=require('./nonmodel.cjs'),{deflateSync}=require('node:zlib');
  function chunk(type,data){
    const name=Buffer.from(type),header=Buffer.alloc(8),tail=Buffer.alloc(4);
    header.writeUInt32BE(data.length);name.copy(header,4);
    tail.writeUInt32BE(crc(Buffer.concat([name,data])));
    return Buffer.concat([header,data,tail]);
  }
  function png(change){
    const h=Buffer.alloc(13);h.writeUInt32BE(16);h.writeUInt32BE(16,4);h[8]=8;h[9]=6;
    const raw=Buffer.alloc(16*65);
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
      const n=y*65+1+x*4;
      raw[n]=(x*37+y*19+change)%256;raw[n+1]=(x*13+y*71)%256;
      raw[n+2]=(x*91+y*11)%256;raw[n+3]=255;
    }
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
  }
  const {json,bin}=parseGlb(fixture());
  const chunks=[bin];let offset=bin.length;
  for(const image of [png(0),png(different?1:0)]){
    const pad=(4-offset%4)%4;chunks.push(Buffer.alloc(pad));offset+=pad;
    json.bufferViews.push({buffer:0,byteOffset:offset,byteLength:image.length});
    chunks.push(image);offset+=image.length;
  }
  json.buffers[0].byteLength=offset;
  json.images=[{bufferView:4,mimeType:'image/png'},{bufferView:5,mimeType:'image/png'}];
  json.textures=[{source:0},{source:1}];
  json.materials[0].pbrMetallicRoughness.baseColorTexture={index:0};
  json.materials[0].emissiveTexture={index:1};json.materials[0].emissiveFactor=[.1,.1,.1];
  return encode(json,Buffer.concat(chunks));
}
module.exports={duplicateImageFixture};
