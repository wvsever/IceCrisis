'use strict';
// Exact runtime-byte evidence; independent artistic/runtime acceptance remains false.
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const n=require('./nonmodel.cjs');
const loudness=require('./audio_loudness.cjs');
const manifest=require('./manifest.json');
const ROOT=require('./factory_paths.cjs').ASSETS;
const limits={bytes:128*1024*1024,pixels:64*1024*1024,samples:24*1024*1024,atlasColorPixels:16*1024*1024,...loudness.budgets()};
function check(ok,msg){if(!ok)throw new Error(msg);}
function budget(){return {...limits};}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function frameSummary(w,h){return {width:w,height:h,visiblePixels:0,alphaSum:0,minX:w,minY:h,maxX:-1,maxY:-1,edgeVisiblePixels:0};}
function alphaPixel(f,x,y,a){
  f.alphaSum+=a;
  if(!a)return;
  f.visiblePixels++;
  f.minX=Math.min(f.minX,x);f.maxX=Math.max(f.maxX,x);
  f.minY=Math.min(f.minY,y);f.maxY=Math.max(f.maxY,y);
  if(x===0||y===0||x===f.width-1||y===f.height-1)f.edgeVisiblePixels++;
}
function finishFrame(f){
  return {visiblePixels:f.visiblePixels,alphaCoverage:f.alphaSum/(255*f.width*f.height),
    visibleBounds:f.visiblePixels?[f.minX,f.minY,f.maxX,f.maxY]:null,
    edgeVisiblePixels:f.edgeVisiblePixels};
}
function imageMetrics(b,role,layout,maxEdge,remaining){
  check(b.length>=33,'Missing PNG header');
  const w=b.readUInt32BE(16),h=b.readUInt32BE(20),count=w*h;
  check(w>0&&h>0&&w<=maxEdge&&h<=maxEdge,'Invalid image extent');
  if(count>remaining.pixels)return {status:'unmeasured-pixel-budget',pixels:count};
  remaining.pixels-=count;
  const channels=[];
  const cols=layout?layout.columns:1,rows=layout?layout.rows:1;
  check(w%cols===0&&h%rows===0,'Atlas cell dimensions invalid');
  const cw=w/cols,ch=h/rows;
  const frames=Array.from({length:cols*rows},()=>frameSummary(cw,ch));
  const alpha=layout?Buffer.alloc(count):null;
  const colorEligible=!!layout&&count<=4*1024*1024&&count<=(remaining.atlasColorPixels??0);
  const colors=colorEligible?Buffer.alloc(count*3):null;
  if(colors)remaining.atlasColorPixels-=count;
  let normalSumSq=0,normalMax=0,negativeZ=0;
  const decoded=n.png(b,maxEdge,layout,(row,y,width,height,nc,type)=>{
    while(channels.length<nc)channels.push({min:255,max:0,sum:0});
    for(let x=0;x<width;x++){
      const i=x*nc;
      for(let k=0;k<nc;k++){
        const v=row[i+k],s=channels[k];
        s.min=Math.min(s.min,v);s.max=Math.max(s.max,v);s.sum+=v;
      }
      if(role==='normal'){
        check(nc===3,'Normal map must be RGB');
        const nx=row[i]/127.5-1,ny=row[i+1]/127.5-1,nz=row[i+2]/127.5-1;
        const err=Math.abs(Math.hypot(nx,ny,nz)-1);
        normalSumSq+=err*err;normalMax=Math.max(normalMax,err);
        if(nz<0)negativeZ++;
      }
      if(type===4||type===6){
        const a=row[i+nc-1],frame=Math.floor(y/ch)*cols+Math.floor(x/cw);
        alphaPixel(frames[frame],x%cw,y%ch,a);
        if(alpha)alpha[y*w+x]=a;
        if(colors){const at=(y*w+x)*3;for(let k=0;k<3;k++)colors[at+k]=row[i+(type===4?0:k)];}
      }
    }
  });
  const result={status:'measured',width:w,height:h,pixels:count,
    rawChannelStats:channels.map(s=>({min:s.min,max:s.max,mean:s.sum/count})),
    alpha:decoded.alpha?frames.map(finishFrame):null};
  if(role==='normal')result.normalMap={maxUnitLengthError:normalMax,
    rmsUnitLengthError:Math.sqrt(normalSumSq/count),negativeZPixels:negativeZ,
    interpretation:'Encoded RGB vector diagnostics, not tangent convention or lighting acceptance'};
  if(layout){
    check(decoded.alpha,'Atlas requires alpha');
    const changes=[];
    if(frames.length>1)for(let f=0;f<frames.length;f++){
      const g=(f+1)%frames.length;
      let sum=0,changed=0,blackDelta=0,whiteDelta=0,colorChanged=0;
      for(let y=0;y<ch;y++){
        const a=(Math.floor(f/cols)*ch+y)*w+(f%cols)*cw;
        const b=(Math.floor(g/cols)*ch+y)*w+(g%cols)*cw;
        for(let x=0;x<cw;x++){
          const ai=a+x,bi=b+x,aa=alpha[ai],ab=alpha[bi];
          const delta=Math.abs(aa-ab);sum+=delta;if(delta)changed++;
          if(colors){
            let visible=false;
            for(let k=0;k<3;k++){
              const d=colors[ai*3+k]*aa-colors[bi*3+k]*ab;
              const e=d+255*(ab-aa);
              blackDelta+=Math.abs(d);whiteDelta+=Math.abs(e);
              if(d||e)visible=true;
            }
            if(visible)colorChanged++;
          }
        }
      }
      const row={from:f,to:g,meanAbsoluteAlphaDelta:sum/(255*cw*ch),changedAlphaPixels:changed,loopBoundary:g===0};
      if(colors)Object.assign(row,{meanAbsoluteEncodedCompositeDeltaBlack:blackDelta/(65025*3*cw*ch),meanAbsoluteEncodedCompositeDeltaWhite:whiteDelta/(65025*3*cw*ch),changedCompositePixels:colorChanged});
      changes.push(row);
    }
    result.atlas={columns:cols,rows,frames:frames.length,fps:layout.fps,cellWidth:cw,cellHeight:ch,alphaTransitions:changes,
      colorTransitionStatus:colors?'measured-encoded-composite':'unmeasured-color-pixel-budget',
      interpretation:'Alpha and encoded RGB compositing against black/white; not linear-light, perceptual or runtime rendering. Wrap boundary is hypothetical.'};
  }
  return result;
}
function audioMetrics(b,spec,remaining,expected){
  const count=Math.round(expected.durationSeconds*expected.sampleRate)*expected.channels;
  if(count>remaining.samples)return {status:'unmeasured-sample-budget',samples:count};
  remaining.samples-=count;
  const info=n.wav(b,spec);
  check(info.channels===expected.channels&&info.sampleRate===expected.sampleRate&&
    info.durationSeconds===expected.durationSeconds,'Audio structural metrics mismatch');
  let data;
  for(let off=12;off<b.length;){
    const type=b.toString('ascii',off,off+4),size=b.readUInt32LE(off+4);
    if(type==='data'){data=b.subarray(off+8,off+8+size);break;}
    off+=8+size+(size&1);
  }
  const frames=data.length/(2*info.channels),bins=Math.min(256,frames);
  check(frames*info.channels===count,'PCM sample count mismatch');
  const stats=Array.from({length:info.channels},()=>({sum:0,sumSq:0,peak:0,rails:0,
    first:null,second:null,penultimate:null,last:null,maxAdjacentStep:0,maxAdjacentStepFrame:null,
    waveform:Array.from({length:bins},()=>[32767,-32768])}));
  let cross=0,monoSumSq=0;
  for(let i=0;i<frames;i++){
    const bin=Math.floor(i*bins/frames);
    for(let c=0;c<info.channels;c++){
      const value=data.readInt16LE((i*info.channels+c)*2),x=value/32768,s=stats[c],w=s.waveform[bin];
      s.sum+=x;s.sumSq+=x*x;s.peak=Math.max(s.peak,Math.abs(x));
      if(i===0)s.first=value;
      if(i===1)s.second=value;
      if(i===frames-2)s.penultimate=value;
      if(i>0){const step=Math.abs(value-s.last);if(step>s.maxAdjacentStep){s.maxAdjacentStep=step;s.maxAdjacentStepFrame=i;}}
      s.last=value;
      if(value===-32768||value===32767)s.rails++;
      w[0]=Math.min(w[0],value);w[1]=Math.max(w[1],value);
    }
    if(info.channels===2){
      const l=stats[0].last/32768,rr=stats[1].last/32768;
      cross+=l*rr;monoSumSq+=((l+rr)/2)**2;
    }
  }
  const db=v=>v?20*Math.log10(v):null;
  let stereo=null;
  if(info.channels===2){
    const [l,rr]=stats,lv=Math.max(0,l.sumSq-l.sum*l.sum/frames),rv=Math.max(0,rr.sumSq-rr.sum*rr.sum/frames);
    const denom=Math.sqrt(lv*rv),energy=(l.sumSq+rr.sumSq)/2;
    stereo={centeredCorrelation:denom?Math.max(-1,Math.min(1,(cross-l.sum*rr.sum/frames)/denom)):null,
      monoFoldDownRmsDbFS:db(Math.sqrt(monoSumSq/frames)),monoToMeanChannelEnergyRatio:energy?monoSumSq/energy:null,
      interpretation:'Equal-weight sample-domain mono fold-down, not device playback or loudness.'};
  }
  return {status:'measured',sampleFrames:frames,sampleRate:info.sampleRate,channels:info.channels,
    durationSeconds:info.durationSeconds,stereo,loudnessEvidence:loudness.measurePcm(data,info.sampleRate,info.channels,remaining),perChannel:stats.map(s=>({
      peakDbFS:db(s.peak),rmsDbFS:db(Math.sqrt(s.sumSq/frames)),dcOffset:s.sum/frames,
      railSamples:s.rails,waveform:s.waveform,
      boundary:{firstSample:s.first,lastSample:s.last,maxInteriorAdjacentStepFS:s.maxAdjacentStep/32768,
        maxInteriorAdjacentStepFrame:s.maxAdjacentStepFrame,
        hypotheticalWrapStepFS:Math.abs(s.first-s.last)/32768,
        hypotheticalWrapSlopeMismatchFSPerSample:frames>=2?Math.abs((s.second-s.first)-(s.last-s.penultimate))/32768:null}})),
    interpretation:'Sample peak and unweighted RMS dBFS are separate from loudnessEvidence estimates; rail samples and hypothetical wrap discontinuities are review indicators, not a declared loop policy'};
}
function readRegular(file,max){
  const st=fs.lstatSync(file);
  check(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<=max,'Invalid review input '+file);
  return fs.readFileSync(file);
}
function reviewRevision(root,out,c,remaining){
  const spec=manifest.assets.find(a=>a.id===c.id);
  check(spec&&spec.kind===c.kind&&spec.kind!=='model'&&/^[a-f0-9]{64}$/.test(c.revision),'Invalid validated review identity');
  const dir=path.join(root,'candidates',spec.category,c.id,c.revision);
  check(fs.realpathSync(dir)===dir,'Review candidate path is redirected');
  const meta=JSON.parse(readRegular(path.join(dir,'candidate.json'),128*1024));
  n.metadata(meta,spec,manifest);
  check(meta.revision===c.revision,'Review descriptor revision mismatch');
  const result={id:c.id,revision:c.revision,kind:c.kind,files:[],artisticAcceptance:false,runtimeAcceptance:false};
  for(const entry of meta.files){
    const start=process.hrtime.bigint(),src=path.join(dir,entry.runtime.path);
    const st=fs.lstatSync(src);
    check(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<=manifest.budgets.maxFileBytes,'Invalid runtime review file');
    const row={role:entry.role,sourceSHA256:entry.source.sha256,runtimeSHA256:entry.runtime.sha256,bytes:st.size};
    if(st.size>remaining.bytes){
      row.metrics={status:'unmeasured-byte-budget'};
    }else{
      remaining.bytes-=st.size;
      const b=readRegular(src,st.size);
      check(n.hash(b)===entry.runtime.sha256,'Runtime review checksum mismatch');
      const expected=c.metrics[entry.role].runtime;
      row.metrics=c.kind==='audio'?audioMetrics(b,spec,remaining,expected):
        imageMetrics(b,entry.role,meta.layout,spec.maxTextureEdge,remaining);
      if(row.metrics.status==='measured'&&c.kind!=='audio')
        check(row.metrics.width===expected.width&&row.metrics.height===expected.height,'Image structural metrics mismatch');
      // Exact runtime bytes, not a reconstruction or a browser screenshot.
      const relative=path.posix.join(c.id,c.revision,entry.runtime.path);
      const dst=path.join(out,relative);fs.mkdirSync(path.dirname(dst),{recursive:true});
      fs.writeFileSync(dst,b,{flag:'wx'});
      row.previewPath=relative;
      check(n.hash(fs.readFileSync(dst))===row.runtimeSHA256,'Evidence copy mismatch');
    }
    row.elapsedSeconds=Number(process.hrtime.bigint()-start)/1e9;
    row.processPeakRssKiB=process.resourceUsage().maxRSS;
    result.files.push(row);
  }
  return result;
}
function waveformSvg(w){
  const lines=w.map((p,i)=>{
    const x=(i+.5)*256/w.length;
    return '<line x1="'+x+'" x2="'+x+'" y1="'+(40-p[1]/32768*38)+'" y2="'+(40-p[0]/32768*38)+'" stroke="currentColor"/>';
  }).join('');
  return '<svg viewBox="0 0 256 80" width="100%" role="img" aria-label="PCM min max waveform"><path d="M0 40H256" stroke="gray"/>'+lines+'</svg>';
}
function atlasHtml(row,index){
  const a=row.metrics.atlas;
  if(!a)return '';
  const position=(f)=>((f%a.columns)*100/Math.max(1,a.columns-1))+'% '+(Math.floor(f/a.columns)*100/Math.max(1,a.rows-1))+'%';
  const style='background-image:url(&quot;'+esc(row.previewPath)+'&quot;);background-size:'+(a.columns*100)+'% '+(a.rows*100)+'%;aspect-ratio:'+a.cellWidth+'/'+a.cellHeight;
  const cell=f=>'<div class="cell" style="'+style+';background-position:'+position(f)+'"></div>';
  let result='<div class="frames">'+Array.from({length:a.frames},(_,f)=>'<figure>'+cell(f)+'<figcaption>Frame '+f+'</figcaption></figure>').join('')+'</div>';
  if(a.frames>1&&a.fps>0){
    const name='atlas'+index,keys=Array.from({length:a.frames},(_,f)=>(100*f/a.frames)+'%{background-position:'+position(f)+'}').join('')+'100%{background-position:'+position(a.frames-1)+'}';
    result+='<style>@keyframes '+name+'{'+keys+'}</style><p>Declared-rate looping atlas preview ('+a.fps+' fps)</p><div class="cell playback" style="'+style+';animation:'+name+' '+(a.frames/a.fps)+'s steps(1,end) infinite"></div>';
  }
  return result;
}
function renderHtml(out,results){
  let body='<!doctype html><meta charset="utf-8"><title>Arctic Leap non-model review</title><style>body{font:16px sans-serif;margin:2em;color:#182735;background:#f4f6f7}article{border-top:1px solid #aeb8bf;padding:1em 0}.maps,.frames{display:flex;flex-wrap:wrap;gap:12px}figure{margin:0;width:180px}img,.cell{width:100%;height:auto;object-fit:contain;background-color:#aab1b6}.playback{width:220px}small{overflow-wrap:anywhere}pre{white-space:pre-wrap}audio{max-width:100%}</style><h1>Arctic Leap non-model review evidence</h1><p>Exact runtime bytes. Browser previews are not game rendering, color-managed PBR evaluation or artistic/runtime acceptance.</p>';
  let index=0;
  for(const rev of results){
    body+='<article><h2>'+esc(rev.id)+' — '+esc(rev.kind)+'</h2><small>'+esc(rev.revision)+'</small>';
    if(rev.kind==='material')body+='<div class="maps">';
    for(const row of rev.files){
      body+='<section><h3>'+esc(row.role)+'</h3>';
      if(row.previewPath){
        if(rev.kind==='audio'){
          body+='<audio controls preload="none" src="'+esc(row.previewPath)+'"></audio>';
          if(row.metrics.perChannel)for(const [c,s] of row.metrics.perChannel.entries())
            body+='<p>Channel '+(c+1)+'</p>'+waveformSvg(s.waveform);
        }else{
          body+='<figure><a href="'+esc(row.previewPath)+'"><img src="'+esc(row.previewPath)+'" alt="'+esc(row.role)+'"></a><figcaption>Exact runtime map / sheet</figcaption></figure>';
          if(rev.kind==='effect')body+=atlasHtml(row,index++);
        }
      }
      const m={...row.metrics};
      if(m.perChannel)m.perChannel=m.perChannel.map(({waveform,...s})=>s);
      body+='<pre>'+esc(JSON.stringify(m,null,2))+'</pre></section>';
    }
    if(rev.kind==='material')body+='</div>';
    body+='</article>';
  }
  fs.writeFileSync(path.join(out,'index.html'),body);
}
function main(){
  const [reportPath,head,out]=process.argv.slice(2);
  const report=JSON.parse(fs.readFileSync(reportPath,'utf8'));
  const actual=execFileSync('git',['rev-parse','HEAD'],{cwd:ROOT,encoding:'utf8'}).trim();
  check(report.head===head&&head===actual&&Array.isArray(report.findings)&&!report.findings.length,'Invalid exact-head structural report');
  fs.mkdirSync(out,{recursive:false});
  const remaining=budget(),results=report.validated.filter(c=>c.kind&&c.kind!=='model').map(c=>reviewRevision(ROOT,out,c,remaining));
  renderHtml(out,results);
  const summary={head,base:report.base,limits,remaining,revisions:results,
    indexSHA256:n.hash(fs.readFileSync(path.join(out,'index.html'))),artisticAcceptance:false,runtimeAcceptance:false};
  fs.writeFileSync(path.join(out,'review.json'),JSON.stringify(summary,null,2));
  console.log('Non-model evidence: '+results.length+' revisions, '+JSON.stringify(remaining));
}
module.exports={budget,imageMetrics,audioMetrics,reviewRevision,renderHtml};
if(require.main===module)main();
