// Compare actual decoded RGB pixels using the existing canonical bounded PNG decoder.
// Diagnostic only: a difference may include stochastic lighting/denoising changes.
const fs=require('fs');
const {png}=require('./nonmodel.cjs');
function decode(path){
  const rows=[];
  const meta=png(fs.readFileSync(path),960,null,(row)=>rows.push(row));
  if(meta.channels!==3||meta.width*meta.height>960*540)throw Error('Unexpected render format');
  return {meta,bytes:Buffer.concat(rows)};
}
const base=decode(process.argv[2]);
const result=[];
for(const path of process.argv.slice(3)){
  const other=decode(path);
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
  result.push({changedPixels:changed,meanAbsoluteChannelDelta:absolute/base.bytes.length,
               maxChannelDelta:max,totalPixels:base.bytes.length/3});
}
console.log(JSON.stringify(result));
