// CPU-only photographic diagnostics; not a photorealism score.
export function fitSimilarity(pairs) {
  if (!Array.isArray(pairs) || pairs.length < 3 || pairs.length > 100 ||
      pairs.some(p => !Array.isArray(p) || p.length !== 4 || p.some(x => !Number.isFinite(x))))
    throw new Error('need 3–100 corresponding [referenceX, referenceY, captureX, captureY] landmarks');
  const mean = [0,0,0,0];
  for (const p of pairs) for (let k=0;k<4;k++) mean[k] += p[k]/pairs.length;
  let denom=0, dot=0, cross=0;
  for (const [x,y,u,v] of pairs) {
    const X=x-mean[0], Y=y-mean[1], U=u-mean[2], V=v-mean[3];
    denom+=X*X+Y*Y; dot+=X*U+Y*V; cross+=X*V-Y*U;
  }
  if (denom < 16) throw new Error('landmarks have insufficient spread');
  const a=dot/denom, b=cross/denom, tx=mean[2]-a*mean[0]+b*mean[1], ty=mean[3]-b*mean[0]-a*mean[1];
  const scale=Math.hypot(a,b);
  if (!(scale >= 0.1 && scale <= 10)) throw new Error('implausible alignment scale');
  const residuals=pairs.map(([x,y,u,v])=>Math.hypot(a*x-b*y+tx-u,b*x+a*y+ty-v));
  return {a,b,tx,ty,scale,rotationDegrees:Math.atan2(b,a)*180/Math.PI,residuals,
    rms:Math.sqrt(residuals.reduce((s,x)=>s+x*x,0)/pairs.length),max:Math.max(...residuals)};
}
export function align(reference, width, height, t) {
  const pixels=new Uint8Array(width*height*3), mask=new Uint8Array(width*height);
  const d=t.a*t.a+t.b*t.b;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const u=(t.a*(x-t.tx)+t.b*(y-t.ty))/d, v=(-t.b*(x-t.tx)+t.a*(y-t.ty))/d;
    if(u<0 || v<0 || u>reference.width-1 || v>reference.height-1) continue;
    const i=y*width+x, x0=Math.floor(u), y0=Math.floor(v), x1=Math.min(x0+1,reference.width-1), y1=Math.min(y0+1,reference.height-1);
    const fx=u-x0, fy=v-y0; mask[i]=1;
    for(let c=0;c<3;c++) {
      const get=(xx,yy)=>reference.pixels[(yy*reference.width+xx)*3+c];
      pixels[i*3+c]=Math.round((1-fy)*((1-fx)*get(x0,y0)+fx*get(x1,y0))+fy*((1-fx)*get(x0,y1)+fx*get(x1,y1)));
    }
  }
  return {width,height,pixels,mask};
}
const luma=(p,i)=>0.2126*p[i*3]+0.7152*p[i*3+1]+0.0722*p[i*3+2];
// Non-overlapping windows: descriptive SSIM-style luminance statistic (not canonical sliding SSIM).
export function diagnose(capture, aligned, exclusions=[], tile=64) {
  const {width:w,height:h,pixels:p}=capture, q=aligned.pixels, mask=aligned.mask.slice();
  if(w!==aligned.width || h!==aligned.height || !Number.isInteger(tile) || tile<8) throw new Error('incompatible images or tile');
  for(const [x,y,bw,bh] of exclusions) for(let yy=y;yy<y+bh;yy++) mask.fill(0,yy*w+x,yy*w+x+bw);
  const overlay=new Uint8Array(p.length), difference=new Uint8Array(p.length), tiles=[];
  let valid=0, total=0;
  for(let i=0;i<mask.length;i++) {
    if(!mask[i]) { overlay.set(p.subarray(i*3,i*3+3),i*3); difference.set([96,96,96],i*3); continue; }
    valid++;
    for(let c=0;c<3;c++){const j=i*3+c, delta=Math.abs(p[j]-q[j]); total+=delta; difference[j]=Math.min(255,delta*4); overlay[j]=Math.round((p[j]+q[j])/2);}
  }
  for(let y=0;y<h;y+=tile) for(let x=0;x<w;x+=tile) {
    const bw=Math.min(tile,w-x),bh=Math.min(tile,h-y);
    let n=0,s=0,t=0,ss=0,tt=0,st=0,edge=0,en=0,mae=0, rgb=[0,0,0];
    for(let yy=y;yy<y+bh;yy++) for(let xx=x;xx<x+bw;xx++) {
      const i=yy*w+xx;if(!mask[i]) continue;
      const a=luma(p,i),b=luma(q,i); n++;s+=a;t+=b;ss+=a*a;tt+=b*b;st+=a*b;
      for(let c=0;c<3;c++){const d=p[i*3+c]-q[i*3+c];rgb[c]+=d;mae+=Math.abs(d);}
      for(const j of [xx+1<x+bw?i+1:-1,yy+1<y+bh?i+w:-1]) if(j>=0&&mask[j]){
        edge+=Math.abs(Math.abs(a-luma(p,j))-Math.abs(b-luma(q,j)));en++;
      }
    }
    if(n<Math.max(16,0.75*bw*bh)) continue;
    const m=s/n,k=t/n, va=Math.max(0,ss/n-m*m),vb=Math.max(0,tt/n-k*k), cov=st/n-m*k;
    const c1=6.5025,c2=58.5225;
    const structural=(2*m*k+c1)*(2*cov+c2)/((m*m+k*k+c1)*(va+vb+c2));
    tiles.push({box:[x,y,bw,bh],coverage:n/(bw*bh),mae:mae/(3*n),lumaBias:m-k,contrastDelta:Math.sqrt(va)-Math.sqrt(vb),
      rgbBias:rgb.map(v=>v/n),edgeDelta:en?edge/en:null,windowSimilarity:structural,classification:'unassigned-review-required'});
  }
  tiles.sort((a,b)=>b.mae-a.mae);
  return {overlay,difference,mask,coverage:valid/(w*h),mae:valid?total/(3*valid):null,tiles};
}
