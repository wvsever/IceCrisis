// Uses the existing exact-capture checker; no renderer or original image modification.
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {matchedLods,lodMetrics} from './photo-lod-regression.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const json=async p=>JSON.parse(await readFile(p,'utf8'));
async function read(dir,caseId){
  const manifest=await json(join(dir,'captures.json'));
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*$/.test(caseId)||!manifest.expected?.includes(caseId))throw Error('invalid or missing case');
  const bytes=await readFile(join(dir,caseId+'.json')), record=JSON.parse(bytes.toString('utf8'));
  const entry=manifest.cases.find(x=>x.caseId===caseId);
  execFileSync(process.env.AF_PYTHON??'python3',[fileURLToPath(new URL('../tests/check_captures.py',import.meta.url)),dir,'--commit',manifest.commit,'--cases',manifest.expected.map(c=>c.replace('--',':')).join(','),'--size',record.image.width+'x'+record.image.height,'--backend','webgpu'],{stdio:['ignore','pipe','pipe']});
  const png=await readFile(join(dir,caseId+'.png'));
  if(sha(bytes)!==entry.receiptSha256||sha(png)!==entry.imageSha256)throw Error('evidence changed or invalid hash');
  const {data,info}=await sharp(png,{limitInputPixels:8500000,failOn:'warning'}).toColourspace('srgb').removeAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==record.image.width||info.height!==record.image.height||info.channels!==3)throw Error('decoded image mismatch');
  return {record,receiptSha256:sha(bytes),image:{width:info.width,height:info.height,pixels:data}};
}
try{
  const [before,after,caseId,instance,roi,...rest]=process.argv.slice(2);
  if(!before||!after||!caseId||!instance||!roi||rest.length)throw Error('Usage: node photo-lod-cli.mjs FINE_DIR COARSE_DIR CASE INSTANCE X,Y,W,H');
  const a=await read(resolve(before),caseId),b=await read(resolve(after),caseId);
  const identity=matchedLods(a.record,b.record,instance);
  console.log(JSON.stringify({schemaVersion:1,kind:'matched-lod-diagnostics-not-acceptance',identity,beforeReceiptSha256:a.receiptSha256,afterReceiptSha256:b.receiptSha256,...lodMetrics(a.image,b.image,roi.split(',').map(Number))},null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
