'use strict';
// ITU-R BS.1770-5 Annex 1 (mono/stereo) and Annex 2 reference 48 kHz FIR.
// https://www.itu.int/rec/R-REC-BS.1770/en
// Review-only estimates, not meter conformity certification or playback acceptance.
const MAX_LOUDNESS_SAMPLES=24*1024*1024;
const MAX_PEAK_MULTIPLICATIONS=1600000000;
const STAGES=[
 {b:[1.53512485958697,-2.69169618940638,1.19839281085285],a:[1,-1.69065929318241,0.73248077421585]},
 {b:[1,-2,1],a:[1,-1.99004745483398,0.99007225036621]}
];
const phase0=[.001708984375,.010986328125,-.0196533203125,.033203125,-.0594482421875,.1373291015625,.97216796875,-.102294921875,.047607421875,-.026611328125,.014892578125,-.00830078125];
const phase1=[-.0291748046875,.029296875,-.0517578125,.089111328125,-.16650390625,.465087890625,.77978515625,-.2003173828125,.1015625,-.0582275390625,.0330810546875,-.0189208984375];
const REFERENCE=[phase0,phase1,[...phase1].reverse(),[...phase0].reverse()];
function ensure(ok,message){if(!ok)throw Error(message);}
function budgets(){return {loudnessSamples:MAX_LOUDNESS_SAMPLES,peakMultiplications:MAX_PEAK_MULTIPLICATIONS};}
function coefficients(rate){
  if(rate===48000)return STAGES;
  // Reverse the 48 kHz bilinear transform, then apply at the target rate.
  // q_old = (u+v*q_new)/(v+u*q_new), u=1-k, v=1+k, k=rate/48000.
  const k=rate/48000,u=1-k,v=1+k;
  function transform([c0,c1,c2]){
    return [c0*v*v+c1*u*v+c2*u*u,
      2*c0*u*v+c1*(u*u+v*v)+2*c2*u*v,
      c0*u*u+c1*u*v+c2*v*v];
  }
  return STAGES.map(({a,b})=>{
    const A=transform(a),B=transform(b);
    return {a:A.map(x=>x/A[0]),b:B.map(x=>x/A[0])};
  });
}
function biquad({a,b}){
  let z1=0,z2=0;
  return x=>{
    const y=b[0]*x+z1;
    z1=b[1]*x-a[1]*y+z2;z2=b[2]*x-a[2]*y;
    return y;
  };
}
const lkfs=power=>power>0?-0.691+10*Math.log10(power):null;
function gate(blocks){
  const absolute=blocks.filter(p=>p>0&&lkfs(p)>-70);
  if(!absolute.length)return {status:'unmeasured-below-absolute-gate',integratedLufs:null,absoluteGatedBlocks:0,relativeGatedBlocks:0,relativeThresholdLufs:null};
  const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
  const relativeThresholdLufs=lkfs(mean(absolute))-10;
  const relative=absolute.filter(p=>lkfs(p)>relativeThresholdLufs);
  return {status:'measured-bs1770-5-estimate',integratedLufs:relative.length?lkfs(mean(relative)):null,
    absoluteGatedBlocks:absolute.length,relativeGatedBlocks:relative.length,relativeThresholdLufs};
}
function loudness(data,rate,channels,remaining){
  const frames=data.length/(2*channels),hop=rate/10,block=4*hop;
  if(frames<block)return {status:'unmeasured-shorter-than-400ms',integratedLufs:null};
  if(frames*channels>(remaining.loudnessSamples??0))return {status:'unmeasured-loudness-sample-budget',integratedLufs:null};
  remaining.loudnessSamples-=frames*channels;
  const filters=Array.from({length:channels},()=>coefficients(rate).map(biquad));
  const hops=[],blocks=[];
  let sum=0;
  for(let i=0;i<frames;i++){
    for(let c=0;c<channels;c++){
      const x=data.readInt16LE((i*channels+c)*2)/32768;
      const y=filters[c][1](filters[c][0](x));
      sum+=y*y;
    }
    if((i+1)%hop===0){
      hops.push(sum);sum=0;
      if(hops.length===4){
        blocks.push(hops.reduce((a,b)=>a+b,0)/block);
        hops.shift();
      }
    }
  }
  return {...gate(blocks),blockCount:blocks.length,blockSeconds:.4,hopSeconds:.1,
    framesInCompleteBlocks:block+(blocks.length-1)*hop,
    coefficientProfile:rate===48000?'annex-1-48khz':'bilinear-retargeted-44.1khz'};
}
function phases(rate){
  if(rate===48000)return REFERENCE;
  // At 44.1 kHz use an explicitly different 8x windowed-sinc estimator.
  // 352.8 kHz output; not the Annex 2 reference coefficient set.
  const sinc=x=>Math.abs(x)<1e-14?1:Math.sin(Math.PI*x)/(Math.PI*x);
  return Array.from({length:8},(_,phase)=>{
    const frac=phase/8;
    const values=Array.from({length:12},(_,i)=>{
      const x=i-5-frac;return Math.abs(x)<6?sinc(x)*sinc(x/6):0;
    });
    const sum=values.reduce((a,b)=>a+b,0);
    return values.map(x=>x/sum);
  });
}
function peak(data,rate,channels,remaining){
  const frames=data.length/(channels*2),bank=phases(rate),taps=bank[0].length;
  // Include zero-extended filter tail and all phases/channels in the bound.
  const work=(frames+taps-1)*channels*bank.length*taps;
  if(work>(remaining.peakMultiplications??0))return {status:'unmeasured-peak-work-budget',estimatedTruePeakDbTP:null,estimatedWork:work};
  remaining.peakMultiplications-=work;
  const peaks=[];
  for(let c=0;c<channels;c++){
    const ring=new Float64Array(2*taps);
    let at=0,max=0;
    for(let i=0;i<frames+taps-1;i++){
      const x=i<frames?data.readInt16LE((i*channels+c)*2)/32768:0;
      ring[at]=ring[at+taps]=x;
      at=(at+1)%taps;
      for(const row of bank){
        let y=0;
        for(let j=0;j<taps;j++)y+=row[j]*ring[at+j];
        max=Math.max(max,Math.abs(y));
      }
    }
    peaks.push(max);
  }
  const db=v=>v>0?20*Math.log10(v):null;
  return {status:'measured-interpolation-estimate',estimatedTruePeakDbTP:db(Math.max(...peaks)),
    perChannelEstimatedTruePeakDbTP:peaks.map(db),oversamplingFactor:bank.length,
    oversampledRate:rate*bank.length,tapsPerPhase:taps,multiplications:work,
    filterProfile:rate===48000?'annex-2-reference-4phase':'lanczos-12tap-8phase',
    boundaryPolicy:'zero-extended-file'};
}
function measurePcm(data,rate,channels,remaining){
  ensure(Buffer.isBuffer(data)&&[44100,48000].includes(rate)&&[1,2].includes(channels)
    &&data.length>0&&data.length%(2*channels)===0&&data.length<=48*1024*1024,'Invalid bounded PCM input');
  const start=performance.now();
  const l=loudness(data,rate,channels,remaining);
  const mid=performance.now();
  const p=peak(data,rate,channels,remaining);
  return {loudness:l,truePeak:p,loudnessElapsedMilliseconds:mid-start,
    peakElapsedMilliseconds:performance.now()-mid,processPeakRssKiB:process.resourceUsage().maxRSS,
    interpretation:'Review-only loudness and finite interpolation estimates; no conformity suite, device playback or acceptance claim.'};
}
module.exports={budgets,measurePcm,gate};
