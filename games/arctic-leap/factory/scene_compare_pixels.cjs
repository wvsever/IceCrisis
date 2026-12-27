// Decode trusted worker render bytes; permit only the two additional metadata
// chunks observed in actual Blender renders (eXIf and oFFs).
const fs=require('fs');
const {png,crc}=require('./nonmodel.cjs');
function withoutRenderMetadata(data){
  if(data.length>8*1024*1024||!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Invalid bounded render PNG');
  const chunks=[data.subarray(0,8)];
  let off=8,exif=false,offset=false,endSeen=false;
  while(off<data.length){
    if(endSeen||off+12>data.length)throw Error('Invalid render PNG structure');
    const size=data.readUInt32BE(off),end=off+12+size;
    if(end>data.length)throw Error('Truncated render PNG');
    const kind=data.toString('ascii',off+4,off+8);
    if(crc(data.subarray(off+4,end-4))!==data.readUInt32BE(end-4))throw Error('Render PNG CRC mismatch');
    if(kind==='eXIf'){
      if(exif||size>65536||off===8)throw Error('Invalid render EXIF chunk');
      exif=true;
    }else if(kind==='oFFs'){
      if(offset||size!==9||off===8||data[off+16]>1)throw Error('Invalid render offset chunk');
      offset=true;
    }else chunks.push(data.subarray(off,end));
    if(kind==='IEND')endSeen=true;
    off=end;
  }
  if(!endSeen)throw Error('Missing render IEND');
  return Buffer.concat(chunks);
}
function decode(data){
  const rows=[];
  const meta=png(withoutRenderMetadata(data),960,null,(row)=>rows.push(row));
  if(meta.channels!==3||meta.width*meta.height>960*540)throw Error('Unexpected render format');
  return {meta,bytes:Buffer.concat(rows)};
}
function compare(base,other){
  if(other.meta.width!==base.meta.width||other.meta.height!==base.meta.height)throw Error('Image size mismatch');
  let changed=0,absolute=0,max=0;
  for(let i=0;i<base.bytes.length;i+=3){
    let delta=0;
    for(let j=0;j<3;j++){
      const d=Math.abs(base.bytes[i+j]-other.bytes[i+j]);
      absolute+=d;delta=Math.max(delta,d);max=Math.max(max,d);
    }
    if(delta>0)changed++;
  }
  return {changedPixels:changed,meanAbsoluteChannelDelta:absolute/base.bytes.length,
          maxChannelDelta:max,totalPixels:base.bytes.length/3};
}
if(require.main===module){
  if(process.argv.length!==6)throw Error('Expected base and three omission renders');
  const base=decode(fs.readFileSync(process.argv[2]));
  console.log(JSON.stringify(process.argv.slice(3).map(path=>compare(base,decode(fs.readFileSync(path))))));
}
module.exports={decode,compare,withoutRenderMetadata};
