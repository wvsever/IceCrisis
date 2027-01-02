// Consume original AFR capture artifacts; never write inside their directory.
import { readFile, mkdir, writeFile, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve, relative, isAbsolute, join } from 'node:path';
import sharp from 'sharp';
import { fitSimilarity, align, diagnose } from './photo-diagnostics.mjs';
import { measureFeatures, holdoutSummary } from './photo-features.mjs';
import { perceptualMetrics } from './photo-perceptual.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const insist=(ok,message)=>{if(!ok) throw new Error(message);};
const MAX_PIXELS=8_500_000;
async function decode(bytes) {
  const {data,info}=await sharp(bytes,{limitInputPixels:MAX_PIXELS,failOn:'warning'}).autoOrient().toColourspace('srgb').removeAlpha().raw().toBuffer({resolveWithObject:true});
  insist(info.channels===3,'expected RGB');return {width:info.width,height:info.height,pixels:data};
}
async function png(path,pixels,width,height) {
  await sharp(Buffer.from(pixels),{raw:{width,height,channels:3}}).png().toFile(path);
}
const boxValid=(b,w,h)=>Array.isArray(b)&&b.length===4&&b.every(Number.isSafeInteger)&&b[0]>=0&&b[1]>=0&&b[2]>0&&b[3]>0&&b[0]+b[2]<=w&&b[1]+b[3]<=h;
function inside(parent,child){const r=relative(parent,child);return r===''||(!r.startsWith('..'+(process.platform==='win32'?'\\':'/'))&&r!=='..'&&!isAbsolute(r));}
export async function comparePhoto(specPath,outPath) {
  const spec=await json(specPath), root=dirname(resolve(specPath));
  insist(spec.schemaVersion===1,'unsupported specification');
  insist(/^[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spec.case),'invalid case ID');
  const dir=await realpath(resolve(root,spec.captureDirectory)), refPath=await realpath(resolve(root,spec.reference.path));
  const out=resolve(outPath), parent=await realpath(dirname(out)), target=join(parent,out.split(/[\\/]/).at(-1));
  insist(!inside(dir,target)&&!inside(target,refPath),'output must not contain or be inside original evidence');
  const manifest=await json(join(dir,'captures.json')), entry=manifest.cases?.find(e=>e.caseId===spec.case);
  insist(manifest.schemaVersion===1&&manifest.passed===true&&manifest.workingTreeDirty===false&&manifest.packageProducer?.workingTreeDirty===false&&
    /^[0-9a-f]{40}$/.test(manifest.commit)&&manifest.packageProducer?.commits?.length===1&&manifest.packageProducer.commits[0]===manifest.commit&&
    /^r-[0-9a-f]{32}$/.test(manifest.sceneRevision)&&entry?.passed===true,'capture requires clean exact-revision evidence');
  const captureBytes=await readFile(join(dir,spec.case+'.png')), receiptBytes=await readFile(join(dir,spec.case+'.json')), record=JSON.parse(receiptBytes.toString('utf8'));
  insist(captureBytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&sha(captureBytes)===entry.imageSha256&&sha(receiptBytes)===entry.receiptSha256&&
    record.image?.sha256===entry.imageSha256&&record.commit===manifest.commit&&record.passed===true&&record.receipt?.state==='ready'&&
    record.receipt?.commit===manifest.commit&&record.receipt?.backend?.actual===manifest.backend&&record.receipt?.package?.scene?.revision===manifest.sceneRevision&&
    record.receipt?.camera?.id===spec.case.split('--')[0]&&record.receipt?.lighting?.id===spec.case.split('--')[1]&&
    record.receipt?.errors?.length===0,'capture/receipt integrity or identity mismatch');
  const refBytes=await readFile(refPath), ref=spec.reference;
  insist(typeof ref.source==='string'&&ref.source.trim()&&typeof ref.rights==='string'&&ref.rights.trim()&&typeof ref.date==='string'&&ref.date.trim()&&sha(refBytes)===ref.sha256,'reference provenance/hash required');
  insist(typeof spec.conditions==='string'&&spec.conditions.trim(),'describe perspective, lighting, season, occlusion and exposure');
  const capture=await decode(captureBytes), reference=await decode(refBytes);
  insist(capture.width===record.image.width&&capture.height===record.image.height,'capture dimensions mismatch');
  const pairs=spec.landmarks;
  insist(Array.isArray(pairs)&&pairs.every(p=>Array.isArray(p)&&p.length===4&&p[0]>=0&&p[0]<reference.width&&p[1]>=0&&p[1]<reference.height&&p[2]>=0&&p[2]<capture.width&&p[3]>=0&&p[3]<capture.height),'landmarks outside images');
  const fit=fitSimilarity(pairs);
  const tolerance=spec.maxResidualPixels??8;
  insist(Number.isFinite(tolerance)&&tolerance>0&&tolerance<=32&&fit.max<=tolerance,'alignment residual too large: '+fit.max);
  const features=measureFeatures(spec.features??[],pairs,fit,reference,capture);
  const holdouts=holdoutSummary(features,tolerance);
  const exclusions=spec.exclusions??[];
  insist(Array.isArray(exclusions)&&exclusions.length<=100&&exclusions.every(b=>boxValid(b,capture.width,capture.height)),'invalid exclusion rectangle');
  const aligned=align(reference,capture.width,capture.height,fit), result=diagnose(capture,aligned,exclusions);
  insist(result.coverage>=0.25,'insufficient comparable area');
  const perceptual=perceptualMetrics(capture,aligned,result.mask);
  await mkdir(target); // fail rather than overwrite any evidence
  const w=capture.width,h=capture.height;
  await png(join(target,'capture-preview.png'),capture.pixels,w,h);
  await png(join(target,'reference-preview.png'),reference.pixels,reference.width,reference.height);
  await png(join(target,'reference-aligned.png'),aligned.pixels,w,h);
  await png(join(target,'overlay.png'),result.overlay,w,h);
  await png(join(target,'difference-x4.png'),result.difference,w,h);
  await sharp(Buffer.from(result.mask.map(v=>v*255)),{raw:{width:w,height:h,channels:1}}).png().toFile(join(target,'valid-mask.png'));
  const regions=result.tiles.slice(0,12);
  for(let i=0;i<regions.length;i++){
    const [left,top,width,height]=regions[i].box;
    for(const [name,img] of [['capture',capture],['reference',aligned]]) await sharp(Buffer.from(img.pixels),{raw:{width:w,height:h,channels:3}}).extract({left,top,width,height}).png().toFile(join(target,'region-'+i+'-'+name+'.png'));
  }
  const report={schemaVersion:1,kind:'photographic-diagnostics-not-acceptance',case:spec.case,
    capture:{commit:manifest.commit,sceneRevision:manifest.sceneRevision,backend:manifest.backend,imageSha256:entry.imageSha256,receiptSha256:entry.receiptSha256,width:w,height:h,camera:record.receipt.camera,lighting:record.receipt.lighting},
    comparisonIdentity:{version:1,maskSha256:sha(result.mask),sceneId:record.receipt.package.scene.sceneId??null,
      backend:record.receipt.backend,browser:record.browser??null,environment:record.environment??null,captureMode:record.captureMode??null,
      waterOpticalProfile:record.receipt.waterOpticalProfile??null},
    reference:{source:ref.source,rights:ref.rights,date:ref.date,sha256:ref.sha256,width:reference.width,height:reference.height},
    conditions:spec.conditions,landmarks:pairs,alignment:fit,maxResidualPixels:tolerance,exclusions,coverage:result.coverage,mae:result.mae,
    metric:'sRGB byte MAE; non-overlapping 64px luminance SSIM-style windows; gradient magnitude difference; no causal classification',
    reviewRequired:true,holdouts,features,perceptual,regions,tiles:result.tiles,limitations:['Similarity transform cannot correct parallax, lens distortion or perspective. Landmarks may hide actual geometry defects.','Lighting, exposure, seasonal differences and occlusion can dominate all metrics.','No automatic defect, acceptance, or photorealism decision.']};
  await writeFile(join(target,'photo-report.json'),JSON.stringify(report,null,2)+'\n');
  const figure=(name,file)=>'<figure><figcaption>'+name+'</figcaption><a href="'+file+'"><img src="'+file+'"></a></figure>';
  const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
  const featureRows=features.map(f=>'<tr><td>'+esc(f.id)+'</td><td>'+esc(f.kind)+'</td><td>'+f.meanOffsetPixels.toFixed(2)+'</td><td>'+f.maxOffsetPixels.toFixed(2)+'</td><td>'+((f.lengthDeltaPercent??f.areaDeltaPercent)?.toFixed(2)??'—')+'</td></tr>').join('');
  const featureTable='<h2>Independent feature annotations</h2><p>Holdout check: '+esc(holdouts.status)+'. Image-space evidence, not surveyed dimensions or causal classification.</p><table><thead><tr><th>Feature</th><th>Kind</th><th>Mean offset (px)</th><th>Max offset (px)</th><th>Length/area change (%)</th></tr></thead><tbody>'+featureRows+'</tbody></table>';
  const metricValue=s=>s.mean===null?'no valid samples':s.mean.toFixed(4)+' ('+s.count+' samples)';
  const metricTable='<h2>Masked perceptual diagnostics</h2><p>Sampled Gaussian SSIM: '+metricValue(perceptual.ssim)+'; CIEDE2000: '+metricValue(perceptual.deltaE2000)+'; gradient vector difference: '+metricValue(perceptual.gradientVectorDifference)+'. See JSON for local tiles and sampling settings. These are descriptive, not acceptance metrics.</p>';
  const html='<!doctype html><meta charset="utf-8"><title>Photographic diagnostics</title><style>body{font:16px sans-serif;margin:20px}section{display:flex;gap:12px}figure{flex:1;margin:0 0 16px}img{width:100%;height:auto}figcaption{font-weight:bold}</style><h1>Photographic diagnostics — independent review required</h1><p>Previews are derived; consult original hashed evidence. Grey difference pixels are excluded or outside overlap.</p><section>'+figure('Capture','capture-preview.png')+figure('Reference (unaligned)','reference-preview.png')+'</section><section>'+figure('Aligned reference','reference-aligned.png')+figure('Overlay','overlay.png')+figure('Difference ×4','difference-x4.png')+'</section>'+featureTable+metricTable+'<h2>Highest-MAE windows (not confirmed defects)</h2>'+regions.map((r,i)=>'<section>'+figure('Capture '+r.box.join(', '),'region-'+i+'-capture.png')+figure('Aligned reference','region-'+i+'-reference.png')+'</section>').join('')+'<p><a href="photo-report.json">Structured report</a></p>';
  await writeFile(join(target,'index.html'),html);
  return report;
}
if(process.argv[1]&&resolve(process.argv[1])===new URL(import.meta.url).pathname){
  const [spec,out,...rest]=process.argv.slice(2);
  if(!spec||!out||rest.length){console.error('Usage: node photo-compare.mjs SPEC.json NEW_OUTPUT_DIR');process.exitCode=2;}
  else try{const r=await comparePhoto(spec,out);console.log('Diagnostic coverage:',r.coverage,'; review required');}catch(e){console.error(e.message);process.exitCode=1;}
}
