// Longitudinal diagnostics: explicit review observations and conservative matched-input deltas.
import { isDeepStrictEqual as equal } from 'node:util';
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const ensure=(ok,message)=>{if(!ok)throw Error(message);};
const metricNames=['ssim','deltaE2000','gradientVectorDifference'];
const states=['open','improving','regressed','resolved','uncertain','not-inspected'];
const causes=['geometry','material','lighting','camera','season','occlusion','exposure','unknown'];
const id=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
function validReport(r){
  ensure(r?.schemaVersion===1&&r.kind==='photographic-diagnostics-not-acceptance'&&r.reviewRequired===true,'invalid comparison report');
  ensure(/^[0-9a-f]{40}$/.test(r.capture?.commit)&&/^r-[0-9a-f]{32}$/.test(r.capture?.sceneRevision)&&hash(r.capture?.imageSha256)&&hash(r.capture?.receiptSha256)&&hash(r.reference?.sha256),'report lacks exact evidence identity');
}
export function comparability(a,b){
  const reasons=[];
  const match=(name,x,y)=>{if(x==null||y==null||!equal(x,y))reasons.push(name);};
  match('case',a.case,b.case);
  for(const key of ['backend','width','height','camera','lighting'])match('capture.'+key,a.capture[key],b.capture[key]);
  for(const key of ['sha256','width','height','source','date','rights'])match('reference.'+key,a.reference[key],b.reference[key]);
  for(const key of ['conditions','landmarks','exclusions','metric','maxResidualPixels'])match(key,a[key],b[key]);
  const alignment=r=>r.alignment&&['a','b','tx','ty'].map(k=>r.alignment[k]);
  match('alignment',alignment(a),alignment(b));
  if(!alignment(a)?.every(finite)||!alignment(b)?.every(finite))reasons.push('missing finite alignment');
  match('perceptual method',a.perceptual?.method,b.perceptual?.method);
  const x=a.comparisonIdentity,y=b.comparisonIdentity;
  if(x?.version!==1||y?.version!==1||!hash(x?.maskSha256)||!hash(y?.maskSha256))reasons.push('missing comparison identity');
  else for(const key of ['maskSha256','sceneId','backend','browser','environment','captureMode','waterOpticalProfile']){
    // Older capture receipts may omit water profile; do not assume the default.
    match('identity.'+key,x[key],y[key]);
  }
  if(a.holdouts?.status!=='within-tolerance'||b.holdouts?.status!=='within-tolerance'||!(a.holdouts.count>=1&&b.holdouts.count>=1))reasons.push('independent holdout not verified');
  const holdouts=r=>Array.isArray(r.features)?r.features.filter(f=>f.kind==='holdout').map(f=>({id:f.id,reference:f.reference})):null;
  match('holdout definitions',holdouts(a),holdouts(b));
  return {comparable:reasons.length===0,reasons};
}
function values(report,defect){
  if(defect.featureId){
    const matches=(report.features??[]).filter(f=>f.id===defect.featureId&&f.kind!=='holdout');
    if(matches.length!==1)return null;
    const f=matches[0];
    const v={meanOffsetPixels:f.meanOffsetPixels,maxOffsetPixels:f.maxOffsetPixels};
    if(f.kind==='segment')v.absoluteLengthErrorPercent=Math.abs(f.lengthDeltaPercent);
    if(f.kind==='contour')v.absoluteAreaErrorPercent=Math.abs(f.areaDeltaPercent);
    return {definition:{kind:f.kind,reference:f.reference},values:Object.fromEntries(Object.entries(v).filter(([,n])=>finite(n)).map(([k,n])=>[k,{mean:n,count:1}]))};
  }
  const matches=(report.perceptual?.tiles??[]).filter(t=>equal(t.box,defect.box));
  if(matches.length!==1)return null;
  return {definition:{box:defect.box},values:Object.fromEntries(metricNames.map(k=>[k,matches[0][k]]))};
}
function deltas(a,b){
  if(!a||!b||!equal(a.definition,b.definition))return {status:'missing-or-changed-target',metrics:{}};
  const metrics={};
  for(const [k,x] of Object.entries(a.values)){
    const y=b.values[k];
    if(!finite(x?.mean)||!finite(y?.mean)||!Number.isSafeInteger(x.count)||x.count<=0||x.count!==y.count)continue;
    metrics[k]={before:x.mean,after:y.mean,delta:y.mean-x.mean,count:x.count};
  }
  return {status:Object.keys(metrics).length?'descriptive-deltas':'no-matched-samples',metrics};
}
export function defectHistory(spec,runs){
  ensure(spec?.schemaVersion===1&&Array.isArray(spec.defects)&&spec.defects.length>0&&spec.defects.length<=100,'invalid defect history specification');
  ensure(Array.isArray(runs)&&runs.length>=2&&runs.length<=100,'provide 2–100 ordered reports');
  const ids=new Set(),revisionKeys=new Set();
  for(const run of runs){
    ensure(hash(run.sha256)&&id(run.id)&&!ids.has(run.id),'invalid or duplicate report ID/hash');ids.add(run.id);
    validReport(run.report);
    const key=run.report.capture.commit+':'+run.report.capture.sceneRevision+':'+run.report.case;
    ensure(!revisionKeys.has(key),'duplicate exact revision and case');revisionKeys.add(key);
  }
  const defectIds=new Set();
  const defects=spec.defects.map(d=>{
    ensure(id(d.id)&&!defectIds.has(d.id)&&text(d.description)&&causes.includes(d.cause),'invalid or duplicate defect');defectIds.add(d.id);
    const feature=id(d.featureId),box=Array.isArray(d.box)&&d.box.length===4&&d.box.every(Number.isSafeInteger)&&d.box[0]>=0&&d.box[1]>=0&&d.box[2]>0&&d.box[3]>0;
    ensure(feature!==box,'choose exactly one feature ID or existing tile box');
    ensure(Array.isArray(d.observations)&&d.observations.length<=runs.length,'invalid observations');
    const seen=new Set();
    for(const o of d.observations){
      ensure(ids.has(o.run)&&!seen.has(o.run)&&states.includes(o.status)&&text(o.reviewer)&&text(o.note),'invalid or duplicate observation');
      seen.add(o.run);
    }
    const history=runs.map((run,i)=>{
      const v=values(run.report,d),observation=d.observations.find(o=>o.run===run.id)??null;
      const comparison=i?comparability(runs[i-1].report,run.report):null;
      return {run:run.id,observation,measurement:v,
        change:!comparison?null:comparison.comparable?deltas(values(runs[i-1].report,d),v):{status:'incomparable',reasons:comparison.reasons,metrics:{}}};
    });
    return {id:d.id,description:d.description,causeHypothesis:d.cause,target:feature?{featureId:d.featureId}:{box:d.box},history,
      latestReview:history.at(-1).observation??{status:'not-inspected'}};
  });
  return {schemaVersion:1,kind:'visual-defect-history-not-acceptance',reviewRequired:true,
    runs:runs.map(r=>({id:r.id,reportSha256:r.sha256,case:r.report.case,commit:r.report.capture.commit,sceneRevision:r.report.capture.sceneRevision,imageSha256:r.report.capture.imageSha256,referenceSha256:r.report.reference.sha256})),defects,
    limitations:['Order is supplied by the reviewer, not inferred from Git ancestry.','Reported metric deltas are descriptive only. No defect is closed automatically.','Review observations are attributed assertions, not authenticated independent acceptance.']};
}
