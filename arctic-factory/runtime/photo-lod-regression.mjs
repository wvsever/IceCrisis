// Fixed-camera LOD diagnostics. The selected instance is the only allowed LOD difference.
import {isDeepStrictEqual as equal} from 'node:util';
import {diagnose} from './photo-diagnostics.mjs';
import {perceptualMetrics} from './photo-perceptual.mjs';
const require=(ok,msg)=>{if(!ok)throw Error(msg);};
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export function matchedLods(a,b,instance){
  require(typeof instance==='string'&&instance.length>0,'instance required');
  for(const record of [a,b]){
    require(record?.passed===true&&record.workingTreeDirty===false&&record.packageProducer?.workingTreeDirty===false&&record.receipt?.state==='ready'&&record.receipt.errors?.length===0,'unverified capture');
    require(/^[0-9a-f]{40}$/.test(record.commit)&&record.receipt.commit===record.commit&&record.receipt.backend?.actual==='webgpu','exact WebGPU capture required');
    require(hash(record.image?.sha256)&&hash(record.receipt.package?.manifestSha256),'missing image or package hash');
    require(record.receipt.lod?.reviewOverride?.instance===instance,'capture must explicitly override the target instance');
  }
  const same=(name,x,y)=>require(x!=null&&y!=null&&equal(x,y),'incompatible '+name);
  for(const k of ['commit','caseId','browser','environment','captureMode','packageProducer'])same(k,a[k],b[k]);
  for(const k of ['width','height'])same('image '+k,a.image[k],b.image[k]);
  for(const k of ['package','backend','camera','lighting','viewport','sampling','software','timeSeconds','waterOpticalProfile','shoreFoamProfile','cloudModel','reflection','shadows'])same(k,a.receipt[k],b.receipt[k]);
  same('pixel threshold',a.receipt.lod.pixelThreshold,b.receipt.lod.pixelThreshold);
  same('terrain error budget',a.receipt.lod.terrainReviewMaxErrorPixels,b.receipt.lod.terrainReviewMaxErrorPixels);
  const levels=r=>{
    const list=r.receipt.lod.instances;
    require(Array.isArray(list)&&list.every(i=>typeof i.id==='string'&&typeof i.node==='string'&&Number.isSafeInteger(i.lod)&&i.lod>=0)&&new Set(list.map(i=>i.id)).size===list.length,'invalid LOD instance receipts');
    const chosen=list.find(i=>i.id===instance);
    require(chosen&&chosen.lod===r.receipt.lod.reviewOverride.level&&chosen.policy==='review-override','actual target LOD not verified');
    return {chosen,others:list.filter(i=>i.id!==instance).sort((a,b)=>a.id.localeCompare(b.id))};
  };
  const x=levels(a),y=levels(b);
  same('target node',x.chosen.node,y.chosen.node);
  same('other instance LOD choices',x.others,y.others);
  require(y.chosen.lod===x.chosen.lod+1,'compare adjacent levels from fine to coarse');
  return {instance,node:x.chosen.node,from:x.chosen.lod,to:y.chosen.lod,commit:a.commit,case:a.caseId,package:a.receipt.package,backend:a.receipt.backend,beforeSha256:a.image.sha256,afterSha256:b.image.sha256};
}
export function lodMetrics(fine,coarse,roi){
  const {width:w,height:h}=fine;
  require(w===coarse.width&&h===coarse.height&&fine.pixels.length===w*h*3&&coarse.pixels.length===w*h*3,'image size mismatch');
  require(Array.isArray(roi)&&roi.length===4&&roi.every(Number.isSafeInteger)&&roi[0]>=0&&roi[1]>=0&&roi[2]>=16&&roi[3]>=16&&roi[0]+roi[2]<=w&&roi[1]+roi[3]<=h,'provide a valid target ROI of at least 16×16');
  const [x,y,bw,bh]=roi,mask=new Uint8Array(w*h);
  for(let yy=y;yy<y+bh;yy++)mask.fill(1,yy*w+x,yy*w+x+bw);
  const raw=diagnose(fine,{...coarse,mask});
  const perceptual=perceptualMetrics(fine,coarse,mask);
  const lum=(p,i)=>.2126*p[i*3]+.7152*p[i*3+1]+.0722*p[i*3+2];
  const p=fine.pixels,q=coarse.pixels,edge=(p,i)=>Math.hypot((lum(p,i+1)-lum(p,i-1))/2,(lum(p,i+w)-lum(p,i-w))/2);
  let lost=0,added=0,both=0,fineCount=0,coarseCount=0;
  // Descriptive edge candidates, not an object/silhouette segmentation.
  const threshold=20;
  for(let yy=y+1;yy<y+bh-1;yy++)for(let xx=x+1;xx<x+bw-1;xx++){
    const i=yy*w+xx,a=edge(p,i)>=threshold,b=edge(q,i)>=threshold;
    if(a)fineCount++;if(b)coarseCount++;if(a&&!b)lost++;if(b&&!a)added++;if(a&&b)both++;
  }
  return {roi,mae:raw.mae,perceptual,highestDifferenceTiles:raw.tiles.slice(0,12),edgeCandidates:{threshold,fineCount,coarseCount,lost,added,both},
    reviewRequired:true,limitations:['Edge candidates include texture, shadow and geometry boundaries; not a segmented silhouette.','ROI includes any visible background and occlusion.','No automatic quality gate, defect resolution or runtime transition timing.']};
}
