/** AR-09: decoded screen-space temporal diagnostics, not optical-flow or TAA acceptance. */
import { inflateSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readAnimation, compareAnimation } from './visual-capture-animation-compare.mjs';
import { sha256 } from './runtime-evidence.mjs';

const require = (ok, message) => { if (!ok) throw Error('Temporal screen: ' + message); };
const MAX_PIXELS = 3840 * 2160;
const MAX_BYTES = 64 * 1024 * 1024;
function paeth(a, b, c) {
  const p = a + b - c, da = Math.abs(p-a), db = Math.abs(p-b), dc = Math.abs(p-c);
  return da <= db && da <= dc ? a : db <= dc ? b : c;
}

/** Bounded decoder for original, opaque, non-interlaced 8-bit RGB/RGBA
 * Chromium screenshots. Reject unsupported formats rather than convert
 * silently. Source SHA-256 is checked independently before decoding. */
export function decodeScreenshot(bytes) {
  require(bytes.length >= 33 && bytes.length <= MAX_BYTES &&
    bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a', 'invalid PNG signature or size');
  let offset = 8, width, height, channels, ended = false, startedData = false, dataEnded = false;
  const compressed = [];
  while (offset + 12 <= bytes.length) {
    const n = bytes.readUInt32BE(offset), type = bytes.toString('ascii',offset+4,offset+8);
    require(n <= bytes.length-offset-12, 'truncated PNG chunk');
    const data = bytes.subarray(offset+8,offset+8+n);
    if (type === 'IHDR') {
      require(offset === 8 && n === 13, 'invalid header');
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      channels = data[9] === 2 ? 3 : data[9] === 6 ? 4 : 0;
      require(width > 0 && height > 0 && width*height <= MAX_PIXELS &&
        data[8] === 8 && channels && data[10] === 0 && data[11] === 0 && data[12] === 0,
        'unsupported PNG dimensions, depth, colour type or interlace');
    } else {
      require(width !== undefined, 'missing header');
      if (type === 'IDAT') {
        require(!dataEnded, 'non-contiguous image data');
        startedData = true;
        compressed.push(data);
      } else {
        if (startedData) dataEnded = true;
        if (type === 'IEND') {
          require(n === 0 && startedData && offset+12 === bytes.length, 'invalid end');
          ended = true; break;
        }
        // No palette, transparency, animation or unknown critical chunks.
        require(!['tRNS','acTL','fcTL','fdAT'].includes(type) && (type[0].charCodeAt(0)&32) !== 0,
          'unsupported PNG chunk ' + type);
      }
    }
    offset += 12+n;
  }
  require(ended, 'missing PNG end');
  const stride = width*channels, expected = (stride+1)*height;
  const raw = inflateSync(Buffer.concat(compressed),{maxOutputLength:expected});
  require(raw.length === expected, 'invalid inflated size');
  const rgb = new Uint8Array(width*height*3);
  let prev = new Uint8Array(stride), row = new Uint8Array(stride), target = 0;
  for (let y=0;y<height;y++) {
    const start=y*(stride+1), f=raw[start];
    require(f<=4,'invalid PNG filter');
    for (let x=0;x<stride;x++) {
      const a=x>=channels?row[x-channels]:0, b=prev[x], c=x>=channels?prev[x-channels]:0;
      const predictor=f===0?0:f===1?a:f===2?b:f===3?Math.floor((a+b)/2):paeth(a,b,c);
      row[x]=(raw[start+1+x]+predictor)&255;
    }
    for (let x=0;x<stride;x+=channels) {
      require(channels===3 || row[x+3]===255,'nonopaque screenshot');
      rgb[target++]=row[x]; rgb[target++]=row[x+1]; rgb[target++]=row[x+2];
    }
    [prev,row]=[row,prev];
  }
  return {width,height,rgb};
}

function compatible(a,b) {
  require(a.width===b.width && a.height===b.height && a.rgb.length===b.rgb.length &&
    a.rgb.length===a.width*a.height*3 && a.rgb.length>0, 'frame dimensions differ');
}

/** Screen-space encoded RGB variation, in [0,1]. No motion compensation. */
export function pairMetrics(a,b) {
  compatible(a,b);
  let absolute=0, changed=0;
  for(let i=0;i<a.rgb.length;i+=3) {
    const r=Math.abs(a.rgb[i]-b.rgb[i]), g=Math.abs(a.rgb[i+1]-b.rgb[i+1]), bl=Math.abs(a.rgb[i+2]-b.rgb[i+2]);
    absolute+=r+g+bl;
    if(r||g||bl) changed++;
  }
  return {meanAbsoluteRgb:absolute/(255*a.rgb.length),changedPixelFraction:changed/(a.width*a.height)};
}

/** A-B-A-like reversals: smallest opposite-signed step per channel.
 * Monotonic changes give zero. Motion, occlusion and intentional effects
 * can also reverse; never interpret this as an isolated flicker score. */
export function reversalMetrics(a,b,c) {
  compatible(a,b); compatible(b,c);
  let reversed=0;
  for(let i=0;i<a.rgb.length;i++) {
    const d=b.rgb[i]-a.rgb[i], e=c.rgb[i]-b.rgb[i];
    if(d*e<0) reversed+=Math.min(Math.abs(d),Math.abs(e));
  }
  return {meanReversalRgb:reversed/(255*a.rgb.length)};
}

async function screen(directory, evidence) {
  const captures=new Map(evidence.run.captures.map(c=>[c.id,c]));
  async function original(id) {
    const c=captures.get(id);
    require(c,'missing capture '+id);
    const bytes=await readFile(join(directory,'frames',c.file));
    require(bytes.length===c.bytes && sha256(bytes)===c.sha256,'original changed '+id);
    const frame=decodeScreenshot(bytes);
    require(frame.width===c.width && frame.height===c.height,'decoded dimensions mismatch '+id);
    return {id,tick:c.tick,sha256:c.sha256,frame};
  }
  const identity=({id,tick,sha256})=>({id,tick,sha256});
  const groups=[];
  for(const group of evidence.plan.groups) {
    const pairs=[],triples=[],skipped=[];
    let a,b;
    for(const id of group.frames) {
      const c=await original(id);
      if(b && c.tick!==b.tick+1) {
        skipped.push({from:identity(b),to:identity(c),reason:'nonconsecutive-simulation-ticks'});
        a=undefined; b=undefined;
      }
      if(b) pairs.push({from:identity(b),to:identity(c),...pairMetrics(b.frame,c.frame)});
      if(a && b) triples.push({from:identity(a),middle:identity(b),to:identity(c),...reversalMetrics(a.frame,b.frame,c.frame)});
      a=b; b=c;
    }
    groups.push({id:group.id,pairs,triples,skipped});
  }
  return groups;
}

export async function compareTemporalScreens(beforeDir,afterDir) {
  const before=await readAnimation(beforeDir), after=await readAnimation(afterDir);
  const matched=compareAnimation(before,after);
  const modelKey=m=>JSON.stringify([m.stage,m.revision,m.sha256]);
  require(modelKey(before.run.settings.model)===modelKey(after.run.settings.model),'model changed; isolate rendering changes');
  const a=await screen(beforeDir,before), b=await screen(afterDir,after);
  const groups=a.map((group,i)=>{
    const other=b[i];
    require(group.id===other.id && group.pairs.length===other.pairs.length &&
      group.triples.length===other.triples.length,'window mismatch');
    return {id:group.id,skipped:group.skipped,
      pairs:group.pairs.map((p,j)=>({before:p,after:other.pairs[j],
        deltaMeanAbsoluteRgb:other.pairs[j].meanAbsoluteRgb-p.meanAbsoluteRgb,
        deltaChangedPixelFraction:other.pairs[j].changedPixelFraction-p.changedPixelFraction})),
      triples:group.triples.map((p,j)=>({before:p,after:other.triples[j],
        deltaMeanReversalRgb:other.triples[j].meanReversalRgb-p.meanReversalRgb}))};
  });
  return {schema:1,status:groups.some(g=>g.pairs.length)?'screened-for-review':'insufficient-consecutive-evidence',
    scenario:matched.scenario,planSha256:matched.planSha256,before:matched.before,after:matched.after,
    backend:before.run.settings.backend,groups,visualInspection:'NOT_ATTESTED',
    limitations:['Decoded original PNG RGB code values, not linear radiance or perceptual colour difference.',
      'Adjacent simulation ticks are not necessarily adjacent physical display frames.',
      'No motion compensation, depth, reactive mask or region segmentation; movement and intentional effects contribute.',
      'Groups can overlap; do not aggregate them as independent samples.',
      'Lower variation can indicate blur or ghosting rather than improvement. No acceptance or hardware timing claim.']};
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  try {
    require(process.argv.length===4,'usage: node e2e/ar09-temporal-screen.mjs BEFORE AFTER');
    console.log(JSON.stringify(await compareTemporalScreens(process.argv[2],process.argv[3]),null,2));
  } catch(error) { console.error(String(error)); process.exitCode=1; }
}
