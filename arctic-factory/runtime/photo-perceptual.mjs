// Descriptive CPU metrics, not a photorealism score.
const rad=Math.PI/180;
const linear=Array.from({length:256},(_,i)=>{const x=i/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});
export function rgbToLab(r,g,b){
  const [R,G,B]=[linear[r],linear[g],linear[b]];
  const f=t=>t>216/24389?Math.cbrt(t):(24389/27*t+16)/116;
  const x=f((.4124564*R+.3575761*G+.1804375*B)/.95047), y=f(.2126729*R+.7151522*G+.0721750*B), z=f((.0193339*R+.1191920*G+.9503041*B)/1.08883);
  return [116*y-16,500*(x-y),200*(y-z)];
}
export function deltaE2000([L1,a1,b1],[L2,a2,b2]){
  const c=(Math.hypot(a1,b1)+Math.hypot(a2,b2))/2,G=.5*(1-Math.sqrt(c**7/(c**7+25**7)));
  const A1=(1+G)*a1,A2=(1+G)*a2,C1=Math.hypot(A1,b1),C2=Math.hypot(A2,b2);
  const hue=(a,b)=>a===0&&b===0?0:(Math.atan2(b,a)/rad+360)%360;
  const h1=hue(A1,b1),h2=hue(A2,b2),dh=h2-h1;
  const dH=C1*C2===0?0:dh>180?dh-360:dh< -180?dh+360:dh;
  const DL=L2-L1,DC=C2-C1,DH=2*Math.sqrt(C1*C2)*Math.sin(dH*rad/2);
  const L=(L1+L2)/2,C=(C1+C2)/2,H=C1*C2===0?h1+h2:Math.abs(dh)<=180?(h1+h2)/2:h1+h2<360?(h1+h2+360)/2:(h1+h2-360)/2;
  const T=1-.17*Math.cos((H-30)*rad)+.24*Math.cos(2*H*rad)+.32*Math.cos((3*H+6)*rad)-.20*Math.cos((4*H-63)*rad);
  const SL=1+.015*(L-50)**2/Math.sqrt(20+(L-50)**2),SC=1+.045*C,SH=1+.015*C*T;
  const RT=-2*Math.sqrt(C**7/(C**7+25**7))*Math.sin(60*rad*Math.exp(-(((H-275)/25)**2)));
  return Math.sqrt(Math.max(0,(DL/SL)**2+(DC/SC)**2+(DH/SH)**2+RT*(DC/SC)*(DH/SH)));
}
const raw=Array.from({length:11},(_,i)=>Math.exp(-((i-5)**2)/4.5));
const kernel=raw.map(x=>x/raw.reduce((a,b)=>a+b,0));
const luma=(p,i)=>.2126*p[i*3]+.7152*p[i*3+1]+.0722*p[i*3+2];
const stat=()=>({sum:0,count:0}),add=(s,v)=>{s.sum+=v;s.count++;};
const summary=s=>({mean:s.count?s.sum/s.count:null,count:s.count});
export function perceptualMetrics(capture,aligned,mask,{stride=4,tile=64}={}){
  const {width:w,height:h,pixels:p}=capture,q=aligned.pixels;
  if(w!==aligned.width||h!==aligned.height||p.length!==w*h*3||q.length!==p.length||mask.length!==w*h||!Number.isInteger(stride)||stride<1||stride>16||!Number.isInteger(tile)||tile<16)throw Error('invalid perceptual inputs');
  const cols=Math.ceil(w/tile),rows=Math.ceil(h/tile),make=()=>({ssim:stat(),deltaE:stat(),gradient:stat()});
  const all=make(),cells=Array.from({length:cols*rows},make);
  for(let y=0;y<h;y+=stride)for(let x=0;x<w;x+=stride){
    const i=y*w+x;if(!mask[i])continue;
    const c=cells[Math.floor(y/tile)*cols+Math.floor(x/tile)],j=i*3;
    const de=deltaE2000(rgbToLab(p[j],p[j+1],p[j+2]),rgbToLab(q[j],q[j+1],q[j+2]));
    add(all.deltaE,de);add(c.deltaE,de);
    if(x>0&&x<w-1&&y>0&&y<h-1&&[i-1,i+1,i-w,i+w].every(k=>mask[k])){
      const dx=(luma(p,i+1)-luma(p,i-1)-luma(q,i+1)+luma(q,i-1))/2,dy=(luma(p,i+w)-luma(p,i-w)-luma(q,i+w)+luma(q,i-w))/2;
      const g=Math.hypot(dx,dy);add(all.gradient,g);add(c.gradient,g);
    }
    if(x<5||y<5||x>=w-5||y>=h-5)continue;
    let valid=true,m=0,n=0,mm=0,nn=0,mn=0;
    for(let dy=-5;dy<=5&&valid;dy++)for(let dx=-5;dx<=5;dx++){
      const k=i+dy*w+dx;if(!mask[k]){valid=false;break;}
      const a=luma(p,k),b=luma(q,k),weight=kernel[dx+5]*kernel[dy+5];
      m+=weight*a;n+=weight*b;mm+=weight*a*a;nn+=weight*b*b;mn+=weight*a*b;
    }
    if(!valid)continue;
    const va=Math.max(0,mm-m*m),vb=Math.max(0,nn-n*n),cov=mn-m*n;
    const s=Math.max(-1,Math.min(1,(2*m*n+6.5025)*(2*cov+58.5225)/((m*m+n*n+6.5025)*(va+vb+58.5225))));
    add(all.ssim,s);add(c.ssim,s);
  }
  const summarize=c=>({ssim:summary(c.ssim),deltaE2000:summary(c.deltaE),gradientVectorDifference:summary(c.gradient)});
  return {method:{stride,tile,gridOrigin:[0,0],ssimWindow:11,ssimSigma:1.5,ssimDataRange:255,ssimCovariance:'population',colour:'sRGB to CIELAB D65; CIEDE2000 unit weights',gradient:'central-difference luma vector error',maskPolicy:'all window/support pixels valid'},...summarize(all),tiles:cells.map((c,i)=>{const x=i%cols*tile,y=Math.floor(i/cols)*tile;return {box:[x,y,Math.min(tile,w-x),Math.min(tile,h-y)],...summarize(c)};})};
}
