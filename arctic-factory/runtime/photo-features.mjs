// Independent, manually annotated image-space features. No feature is used to refit the camera.
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const transform=(p,t)=>[t.a*p[0]-t.b*p[1]+t.tx,t.b*p[0]+t.a*p[1]+t.ty];
const area=p=>Math.abs(p.reduce((s,v,i)=>{const q=p[(i+1)%p.length];return s+v[0]*q[1]-v[1]*q[0];},0))/2;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const same=(a,b)=>distance(a,b)<1e-6;
const assert=(ok,message)=>{if(!ok)throw new Error(message);};
const inside=(p,w,h)=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[0]<w&&p[1]>=0&&p[1]<h;
const vector=(a,b)=>[b[0]-a[0],b[1]-a[1]];
const centroid=p=>[mean(p.map(v=>v[0])),mean(p.map(v=>v[1]))];
// Intersection includes touching non-adjacent edges. Reject invalid or ambiguous contours.
function intersects(a,b,c,d){
  const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const on=(p,q,r)=>Math.abs(cross(p,q,r))<1e-9&&r[0]>=Math.min(p[0],q[0])-1e-9&&r[0]<=Math.max(p[0],q[0])+1e-9&&r[1]>=Math.min(p[1],q[1])-1e-9&&r[1]<=Math.max(p[1],q[1])+1e-9;
  return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
}
function simple(p){
  if(area(p)<1||p.some((a,i)=>p.some((b,j)=>j>i&&same(a,b))))return false;
  for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){
    if(j===i+1||(i===0&&j===p.length-1))continue;
    if(intersects(p[i],p[(i+1)%p.length],p[j],p[(j+1)%p.length]))return false;
  }
  return true;
}
export function measureFeatures(features,anchors,fit,reference,capture){
  assert(Array.isArray(features)&&features.length<=100,'features must be an array of at most 100 entries');
  const ids=new Set();
  return features.map(f=>{
    assert(f&&typeof f.id==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(f.id)&&!ids.has(f.id),'invalid or duplicate feature ID');ids.add(f.id);
    assert(['holdout','point','segment','contour'].includes(f.kind),'invalid feature kind');
    const n=f.kind==='segment'?2:f.kind==='contour'?3:1;
    const r=f.reference,c=f.capture;
    assert(Array.isArray(r)&&Array.isArray(c)&&r.length===c.length&&r.length>=n&&r.length<=(f.kind==='contour'?128:n),'invalid feature correspondences: '+f.id);
    assert(r.every(p=>inside(p,reference.width,reference.height))&&c.every(p=>inside(p,capture.width,capture.height)),'feature outside image: '+f.id);
    assert(!r.some((p,i)=>anchors.some(a=>same(p,a.slice(0,2))||same(c[i],a.slice(2)))),'feature overlaps an alignment anchor: '+f.id);
    const aligned=r.map(p=>transform(p,fit)), deltas=c.map((p,i)=>vector(aligned[i],p)), errors=deltas.map(d=>Math.hypot(...d));
    const result={id:f.id,kind:f.kind,reference:r,capture:c,alignedReference:aligned,offsets:deltas,meanOffsetPixels:mean(errors),maxOffsetPixels:Math.max(...errors),classification:'unassigned-review-required'};
    if(f.kind==='segment'){
      const expected=distance(...aligned),observed=distance(...c);
      assert(expected>=1&&observed>=1,'degenerate segment: '+f.id);
      Object.assign(result,{referenceLengthPixels:expected,captureLengthPixels:observed,lengthDeltaPercent:100*(observed/expected-1)});
    }
    if(f.kind==='contour'){
      assert(simple(r)&&simple(c),'invalid or self-intersecting contour: '+f.id);
      const expected=area(aligned),observed=area(c);
      assert(expected>=1&&observed>=1,'degenerate aligned contour: '+f.id);
      Object.assign(result,{referenceAreaPixels:expected,captureAreaPixels:observed,areaDeltaPercent:100*(observed/expected-1),
        vertexMeanOffset:result.meanOffsetPixels,vertexCentroidOffset:vector(centroid(aligned),centroid(c))});
    }
    return result;
  });
}
export function holdoutSummary(features,tolerance){
  const points=features.filter(f=>f.kind==='holdout');
  if(!points.length)return {status:'not-provided',count:0};
  const max=Math.max(...points.map(p=>p.maxOffsetPixels));
  return {status:max<=tolerance?'within-tolerance':'viewpoint-or-anchor-review-required',count:points.length,maxOffsetPixels:max,rmsPixels:Math.sqrt(mean(points.map(p=>p.maxOffsetPixels**2)))};
}
