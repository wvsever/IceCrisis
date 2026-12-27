'use strict';
// Exact-byte bounded RGB comparisons; no artistic or runtime classification.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {decode,compare}=require('./scene_compare_pixels.cjs');
const HEX=/^[0-9a-f]{64}$/,HEAD=/^[0-9a-f]{40}$/;
const VIEWS=['daylight','neutral-left','neutral-right'];
const MAX_IMAGE=8*1024*1024,MAX_REPORT=16*1024*1024;
function need(ok,msg){if(!ok)throw Error(msg);}
function hash(b){return crypto.createHash('sha256').update(b).digest('hex');}
function verifiedRead(root,relative,expected,max){
  need(HEX.test(expected??''),'Expected independent SHA-256');
  need(typeof relative==='string'&&!path.isAbsolute(relative)&&relative.split('/').every(x=>x&&x!=='.'&&x!=='..'),'Unsafe evidence path');
  const resolved=path.resolve(root,relative);
  need(fs.realpathSync(resolved)===resolved,'Redirected evidence path');
  const fd=fs.openSync(resolved,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{
    const st=fs.fstatSync(fd);
    need(st.isFile()&&st.size>0&&st.size<=max,'Evidence size limit');
    const data=Buffer.alloc(st.size);
    let offset=0;
    while(offset<data.length){
      const count=fs.readSync(fd,data,offset,data.length-offset,null);
      need(count>0,'Truncated evidence');offset+=count;
    }
    const extra=Buffer.alloc(1);
    need(fs.readSync(fd,extra,0,1,null)===0&&hash(data)===expected,'Evidence SHA-256 mismatch');
    return data;
  }finally{fs.closeSync(fd);}
}
function checkProfile(render){
  need(render.artisticAcceptance===false&&render.runtimeAcceptance===false&&HEX.test(render.runtimeSHA256??''),'Invalid render identity');
  const lighting=render.lighting;
  need(lighting?.protocol==='arctic-lighting-v1'&&isDeepStrictEqual(Object.keys(lighting.views).sort(),[...VIEWS].sort()),'Missing controlled lighting profile');
  need(lighting.settings?.width===lighting.settings?.height&&[256,512].includes(lighting.settings.width),'Invalid comparison dimensions');
  for(const name of VIEWS)need(lighting.views[name].image==='lighting/'+name+'.png'&&lighting.views[name].lights.length===3,'Invalid lighting view');
  return lighting;
}
function loadViews(root,render){
  const lighting=checkProfile(render),images={};
  for(const name of VIEWS){
    const rel=lighting.views[name].image;
    const bytes=verifiedRead(root,rel,render.evidenceSHA256?.[rel],MAX_IMAGE);
    const decoded=decode(bytes);
    need(decoded.meta.width===lighting.settings.width&&decoded.meta.height===lighting.settings.height,'Lighting image/profile extent mismatch');
    images[name]=decoded;
  }
  return images;
}
function lightingResponse(root,render){
  const start=performance.now(),images=loadViews(root,render);
  return {status:'measured-full-frame-rgb',comparisons:VIEWS.slice(1).map(name=>({from:'daylight',to:name,...compare(images.daylight,images[name])})),
    leftRight:compare(images['neutral-left'],images['neutral-right']),
    elapsedMilliseconds:performance.now()-start,processPeakRssKiB:process.resourceUsage().maxRSS,
    interpretation:'Encoded RGB full-frame response under controlled lighting; not foreground-only, perceptual or artistic classification.'};
}
function historicalInput(summaryPath,expected,asset,revision){
  need(/^[a-z0-9-]+$/.test(asset)&&HEX.test(revision),'Invalid asset/revision identity');
  const root=path.dirname(path.resolve(summaryPath));
  const summary=JSON.parse(verifiedRead(root,path.basename(summaryPath),expected,MAX_REPORT));
  need(HEAD.test(summary.head??'')&&summary.artisticAcceptance===false&&summary.runtimeAcceptance===false&&Array.isArray(summary.revisions)&&summary.revisions.length<=5,'Invalid historical summary');
  const matches=summary.revisions.filter(x=>x.id===asset&&x.revision===revision);
  need(matches.length===1,'Missing or ambiguous historical revision');
  const entry=matches[0];
  need(entry.path===asset+'/'+revision&&entry.render.fixture===false,'Production revision identity mismatch');
  checkProfile(entry.render);
  return {head:summary.head,summarySHA256:expected,asset,revision,render:entry.render,root:path.join(root,entry.path)};
}
function profile(render){
  const l=checkProfile(render);
  // Comparison profile contains only actual settings, not timings or image hashes.
  return {blenderVersion:render.blenderVersion,protocol:l.protocol,settings:l.settings,views:l.views};
}
function historicalCompare(a,b){
  const start=performance.now();
  need(a.asset===b.asset,'Cannot compare different asset IDs');
  const identity=x=>({head:x.head,revision:x.revision,summarySHA256:x.summarySHA256,runtimeSHA256:x.render.runtimeSHA256});
  const result={asset:a.asset,baseline:identity(a),candidate:identity(b),artisticAcceptance:false,runtimeAcceptance:false};
  if(!isDeepStrictEqual(profile(a.render),profile(b.render)))
    return {...result,status:'unmeasured-incompatible-render-profile'};
  const x=loadViews(a.root,a.render),y=loadViews(b.root,b.render);
  return {...result,status:'measured-full-frame-rgb',comparisons:VIEWS.map(name=>({view:name,...compare(x[name],y[name])})),
    elapsedMilliseconds:performance.now()-start,processPeakRssKiB:process.resourceUsage().maxRSS,
    interpretation:'Exact retained image bytes; differences are not automatic regressions. Independently trusted summary digests required; no acceptance authentication.'};
}
if(require.main===module){
  const [mode,...args]=process.argv.slice(2);
  if(mode==='response'&&args.length===2){
    const root=path.resolve(args[0]);
    const render=JSON.parse(verifiedRead(root,'render.json',args[1],MAX_REPORT));
    console.log(JSON.stringify(lightingResponse(root,render)));
  }else if(mode==='historical'&&args.length===7){
    const [a,ah,b,bh,asset,ar,br]=args;
    console.log(JSON.stringify(historicalCompare(historicalInput(a,ah,asset,ar),historicalInput(b,bh,asset,br))));
  }else throw Error('Usage: response ROOT RENDER_SHA256 | historical BASE_SUMMARY BASE_SHA256 NEW_SUMMARY NEW_SHA256 ASSET BASE_REV NEW_REV');
}
module.exports={hash,lightingResponse,historicalInput,historicalCompare};
