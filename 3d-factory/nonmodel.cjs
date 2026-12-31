'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const check = (v,m) => {if(!v) throw new Error(m);};
const hex = s => typeof s==='string' && /^[a-f0-9]{64}$/.test(s);
const name = s => typeof s==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(s);
function keys(o, fields) {
  check(o && typeof o==='object' && !Array.isArray(o) && Object.keys(o).sort().join(',')===fields.split(' ').sort().join(','), 'Unexpected descriptor fields: '+fields);
}
function revision(m) {
  return hash(JSON.stringify([m.schemaVersion,m.id,m.kind,m.author,m.license,m.provenance,m.exporter,
    m.files.map(f=>[f.role,[f.runtime.path,f.runtime.sha256],[f.source.path,f.source.sha256]]),
    m.dependencies.map(d=>[d.id,d.revision]),m.layout && [m.layout.columns,m.layout.rows,m.layout.frames,m.layout.fps]]));
}
function metadata(m,spec,manifest) {
  keys(m,'schemaVersion id kind revision author license provenance exporter files dependencies layout');
  check(m.schemaVersion===1&&m.id===spec.id&&m.kind===spec.kind&&hex(m.revision),'Wrong asset identity');
  for(const k of ['author','license','provenance','exporter'])check(typeof m[k]==='string'&&m[k].trim()&&m[k].length<=4096&&!/^(todo|tbd|unknown|placeholder|fixture)$/i.test(m[k].trim()),'Missing '+k);
  check(Array.isArray(m.files)&&m.files.length===spec.roles.length&&m.files.map(f=>f.role).join(',')===spec.roles.join(','),'Missing, duplicate or unordered required roles');
  const used=new Set(['candidate.json']);
  for(const f of m.files){
    keys(f,'role runtime source');
    for(const entry of [f.runtime,f.source]){
      keys(entry,'path sha256');
      check(name(entry.path)&&entry.path.endsWith(spec.kind==='audio'?'.wav':'.png')&&hex(entry.sha256)&&!used.has(entry.path.toLowerCase()),'Invalid or duplicate file descriptor');
      used.add(entry.path.toLowerCase());
    }
  }
  check(Array.isArray(m.dependencies)&&m.dependencies.length<=32,'Invalid dependencies');
  let last='';
  for(const d of m.dependencies){
    keys(d,'id revision');
    check(manifest.assets.some(a=>a.id===d.id)&&d.id!==m.id&&d.id>last&&hex(d.revision),'Invalid, duplicate or unsorted dependency');
    last=d.id;
  }
  if(spec.kind==='effect'){
    keys(m.layout,'columns rows frames fps');
    const {columns,rows,frames,fps}=m.layout;
    check([columns,rows,frames].every(n=>Number.isSafeInteger(n)&&n>0)&&columns*rows===frames&&frames>=spec.minFrames&&frames<=spec.maxFrames,'Invalid frame grid');
    check(Number.isFinite(fps)&&(frames===1?fps===0:fps>=1&&fps<=60),'Invalid effect frame rate');
  }else check(m.layout===null,'Layout allowed only for effects');
  check(revision(m)===m.revision,'Revision digest mismatch');
}
const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc(b){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
function png(data,maxEdge=4096,layout=null,observeRow=null) {
  check(data.length>=45&&data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'Invalid PNG signature');
  let offset=8,w,h,channels,type,seenHeader=false,seenEnd=false,seenData=false,dataEnded=false;
  const chunks=[];
  while(offset<data.length){
    check(offset+12<=data.length,'Truncated PNG chunk');
    const length=data.readUInt32BE(offset),end=offset+12+length;
    check(end<=data.length,'Truncated PNG chunk');
    const kind=data.toString('ascii',offset+4,offset+8),b=data.subarray(offset+8,end-4);
    check(crc(data.subarray(offset+4,end-4))===data.readUInt32BE(end-4),'PNG CRC mismatch');
    check(seenHeader||kind==='IHDR','PNG must begin with IHDR');
    if(kind==='IHDR'){
      check(!seenHeader&&length===13,'Invalid IHDR');seenHeader=true;
      w=b.readUInt32BE(0);h=b.readUInt32BE(4);type=b[9];channels={0:1,2:3,4:2,6:4}[type];
      check(w>0&&h>0&&w<=maxEdge&&h<=maxEdge&&channels&&b[8]===8&&b[10]===0&&b[11]===0&&b[12]===0,'Unsupported or oversized PNG (8-bit noninterlaced baseline)');
    }else if(kind==='IDAT'){
      check(!dataEnded,'Nonconsecutive PNG data');seenData=true;chunks.push(b);
    }else{
      if(seenData)dataEnded=true;
      if(kind==='IEND'){check(length===0&&seenData&&end===data.length,'Invalid IEND');seenEnd=true;}
      else check(['sRGB','gAMA','cHRM','pHYs','tEXt','iTXt','zTXt','iCCP','sBIT','tIME','bKGD'].includes(kind),'Unsupported PNG chunk: '+kind);
    }
    offset=end;
  }
  check(seenEnd&&chunks.length,'Incomplete PNG');
  const stride=w*channels;
  const expected=(stride+1)*h;
  const decoded=zlib.inflateSync(Buffer.concat(chunks),{maxOutputLength:expected});
  check(decoded.length===expected,'PNG decoded size mismatch');
  let prior=Buffer.alloc(stride),visible=0,transparent=0;
  let nonzeroRGB=false;
  const alpha=type===4||type===6;
  const occupied=layout?Array(layout.frames).fill(false):null;
  if(layout)check(w%layout.columns===0&&h%layout.rows===0,'Effect grid does not divide image dimensions');
  for(let y=0;y<h;y++){
    const start=y*(stride+1),filter=decoded[start];
    check(filter<=4,'Invalid PNG filter');
    const row=Buffer.allocUnsafe(stride);
    for(let x=0;x<stride;x++){
      const a=x>=channels?row[x-channels]:0,b=prior[x],c=x>=channels?prior[x-channels]:0;
      row[x]=(decoded[start+1+x]+(filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c)))&255;
    }
    for(let x=0;x<w;x++){
      const i=x*channels,a=alpha?row[i+channels-1]:255;
      if(a>0){
        visible++;
        if(row.subarray(i,i+(alpha?channels-1:channels)).some(v=>v!==0))nonzeroRGB=true;
        if(occupied)occupied[Math.floor(y/(h/layout.rows))*layout.columns+Math.floor(x/(w/layout.columns))]=true;
      }
      if(a<255)transparent++;
    }
    if(observeRow)observeRow(row,y,w,h,channels,type);
    prior=row;
  }
  check(visible>0,'Fully transparent image');
  if(occupied)check(occupied.every(Boolean),'Empty effect frame');
  return {width:w,height:h,colorType:type,channels,alpha,visiblePixels:visible,transparentPixels:transparent,nonzeroRGB};
}
function wav(b,spec) {
  check(b.length>=44&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE'&&b.readUInt32LE(4)===b.length-8,'Invalid WAV RIFF');
  let off=12,fmt=null,data=null;
  while(off<b.length){
    check(off+8<=b.length,'Truncated WAV chunk');
    const type=b.toString('ascii',off,off+4),n=b.readUInt32LE(off+4),end=off+8+n;
    check(end+(n&1)<=b.length,'Truncated WAV payload');
    if(type==='fmt '){
      check(!fmt&&!data&&n===16,'Unsupported WAV format chunk');
      const p=off+8;
      fmt={encoding:b.readUInt16LE(p),channels:b.readUInt16LE(p+2),rate:b.readUInt32LE(p+4),byteRate:b.readUInt32LE(p+8),alignment:b.readUInt16LE(p+12),bits:b.readUInt16LE(p+14)};
      check(fmt.encoding===1&&fmt.bits===16&&spec.channels.includes(fmt.channels)&&[44100,48000].includes(fmt.rate)&&fmt.alignment===fmt.channels*2&&fmt.byteRate===fmt.rate*fmt.alignment,'Unsupported PCM encoding, channel count or sample rate');
    }else if(type==='data'){
      check(fmt&&!data&&n>0&&n%fmt.alignment===0,'Invalid PCM data');data=b.subarray(off+8,end);
    }else check(['LIST','JUNK','bext','iXML','cue ','smpl'].includes(type),'Unsupported WAV chunk: '+type);
    off=end+(n&1);
  }
  check(fmt&&data,'Missing PCM data');
  const duration=data.length/fmt.byteRate;
  check(duration>=spec.minSeconds&&duration<=spec.maxSeconds,'Audio duration outside contract');
  let peak=0,sum=0;
  for(let i=0;i<data.length;i+=2){const n=data.readInt16LE(i)/32768;peak=Math.max(peak,Math.abs(n));sum+=n*n;}
  check(peak>0.001,'Silent or effectively empty audio');
  return {durationSeconds:duration,sampleRate:fmt.rate,channels:fmt.channels,peak,rms:Math.sqrt(sum/(data.length/2))};
}
function validate(dir,m,spec,manifest,readSafe){
  metadata(m,spec,manifest);
  const expected=['candidate.json',...m.files.flatMap(f=>[f.runtime.path,f.source.path])].sort();
  check(fs.readdirSync(dir).sort().join('\0')===expected.join('\0'),'Incomplete or unexpected candidate files');
  const metrics={};
  let aggregate=0;
  for(const f of m.files){
    const row={};
    for(const key of ['runtime','source']){
      const entry=f[key],b=readSafe(path.join(dir,entry.path));
      aggregate+=b.length;check(aggregate<=250*1024*1024,'Candidate aggregate byte limit');
      check(hash(b)===entry.sha256,'File checksum mismatch');
      if(spec.kind==='audio')row[key]=wav(b,spec);
      else{
        const p=png(b,spec.maxTextureEdge,m.layout);
        if(spec.kind==='material'){
          if(['roughness','metallic'].includes(f.role))check(p.colorType===0,'Scalar PBR map must be grayscale');
          else check([2,6].includes(p.colorType),'Color or normal map must be RGB/RGBA');
          if(f.role==='normal')check(p.colorType===2&&p.nonzeroRGB,'Normal map must be nonempty RGB');
        }else check(p.colorType===6&&p.transparentPixels>0,'Effect/UI requires RGBA with transparency');
        row[key]=p;
      }
    }
    if(spec.kind==='audio'){
      check(row.source.channels===row.runtime.channels&&Math.abs(row.source.durationSeconds-row.runtime.durationSeconds)<=1/Math.min(row.source.sampleRate,row.runtime.sampleRate),'Source/runtime audio mismatch');
    }else check(row.source.width>=row.runtime.width&&row.source.height>=row.runtime.height&&row.source.width*row.runtime.height===row.runtime.width*row.source.height,'Source/runtime dimension mismatch');
    metrics[f.role]=row;
  }
  if(spec.kind==='material'){
    const dims=Object.values(metrics).map(r=>[r.runtime.width,r.runtime.height].join('x'));
    check(new Set(dims).size===1,'PBR runtime map dimensions differ');
  }
  return {id:m.id,revision:m.revision,kind:m.kind,dependencies:m.dependencies,metrics};
}
module.exports={hash,revision,metadata,png,wav,validate,crc};
