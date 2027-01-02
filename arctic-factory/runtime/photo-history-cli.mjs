// Read only: stdout is a new history report; never change input evidence.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {defectHistory} from './photo-history.mjs';
const path=process.argv[2];
try{
  if(!path||process.argv.length!==3)throw Error('Usage: node photo-history-cli.mjs HISTORY-SPEC.json');
  const spec=JSON.parse(await readFile(path,'utf8'));
  if(!Array.isArray(spec.runs)||spec.runs.length<2||spec.runs.length>100)throw Error('provide 2–100 reports');
  const runs=[];
  for(const run of spec.runs){
    const bytes=await readFile(resolve(dirname(resolve(path)),run.path)), sha256=createHash('sha256').update(bytes).digest('hex');
    if(sha256!==run.sha256)throw Error('report hash mismatch: '+run.id);
    runs.push({id:run.id,sha256,report:JSON.parse(bytes.toString('utf8'))});
  }
  console.log(JSON.stringify(defectHistory(spec,runs),null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
