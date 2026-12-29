// Initial weights: hosted GitHub Actions run 52381324476; estimates, not cached results.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const weights = new Map([
  ['volume survives mute, pause, restart, exit and reload',16],
  ['proxy front, side, rear and gameplay-distance comparison',2],
  ['daylight atmosphere evidence at the starting floe',52],
  ['fur material renders under five fixed illumination and camera conditions',23],
  ['synthetic node base coat: webgl',4],
  ['jump, miss, swim, climb out and jump again',122],
  ['pause, focus loss, restart and exit',45],
  ['the mouse is captured, aims, and is released by pausing',20],
  ['awkward input: held keys, mixed mouse buttons and a refused capture',35],
  ['medium graphics draw the scene without shader errors, and the choice is kept',26],
  ['high graphics draw the scene without shader errors, and the choice is kept',35],
  ['a jump and a splash with every effect stay within the drawing budget',237],
  ['sound starts only after Start, and M mutes without dropping held keys',29],
  ['the game plays without sound where the browser has none',13],
  ['without ?debug nothing is measured or exposed',11],
  ['the built page carries the content policy and uses relative paths',10],
  ['the content policy lets textures inside a model through, and nothing from outside',1],
  ['GPU-06 isolated daylight illumination: webgl',4],
  ['HUD exposes authoritative score, progress and charge without relying on colour',64],
  ['playable WebGL 2 context loss freezes simulation, restores drawing and releases sessions',49],
  ['VP-06 daylight scenery from two gameplay bearings on low',50],
  ['VP-06 daylight scenery from two gameplay bearings on high',104],
  ['GPU-02 shared TSL graph on actual webgl2',3],
]);
const prefix = 'crosses all ten floes, catches fish and falls in once, with ';
const crossings = [prefix+'the models of the game',prefix+'temporary shapes'];
const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const key = t => JSON.stringify([t.project,t.file,t.listFile,t.titles]);
const title = t => t.titles.at(-1);
const replay = t => t.file === 'e2e/playthrough.spec.ts' && crossings.includes(title(t));
export function selector(t) {
  if (!t || typeof t.file !== 'string' || !/^e2e\/.+\.spec\.[cm]?[jt]sx?$/.test(t.file)
      || typeof t.listFile !== 'string' || !t.listFile || t.listFile.startsWith('/')
      || t.listFile.split('/').some(part => !part || part === '.' || part === '..')
      || !(t.file === t.listFile || t.file.endsWith('/' + t.listFile))
      || typeof t.project !== 'string' || !Array.isArray(t.titles) || !t.titles.length
      || [t.file,t.listFile,t.project,...t.titles].some(x => typeof x !== 'string' || /[\r\n›>]/.test(x))
      || /[\[\]]/.test(t.project) || t.titles.some(x => !x.trim()))
    throw new Error('Unrepresentable test identity: '+JSON.stringify(t));
  return (t.project ? '['+t.project+'] › ' : '') + [t.listFile,...t.titles].join(' › ');
}
function canonical(tests) {
  if (!Array.isArray(tests) || !tests.length) throw new Error('Empty browser inventory');
  const seen = new Set();
  for (const t of tests) {
    selector(t);
    if (seen.has(key(t))) throw new Error('Duplicate browser identity: '+key(t));
    seen.add(key(t));
  }
  return [...tests].sort((a,b)=>cmp(key(a),key(b)));
}
export function plan(tests) {
  const all=canonical(tests);
  const fixed=crossings.map(name=>all.filter(t=>replay(t)&&title(t)===name));
  if(fixed.some(x=>x.length!==1)) throw new Error('Exactly one mandatory crossing of each kind required');
  const loads=[445+35,199], shards=[[],[]], groups=new Map();
  for(const t of all.filter(t=>!replay(t))) {
    // Split existing independent top-level game tests, keep other files and nested suites together.
    const group=t.file==='e2e/game.spec.ts'&&t.titles.length===1 ? key(t) : JSON.stringify([t.project,t.file]);
    if(!groups.has(group)) groups.set(group,[]);
    groups.get(group).push(t);
  }
  const ranked=[...groups].map(([group,items])=>({group,items,seconds:items.reduce((n,t)=>n+(weights.get(title(t))??60),0)}))
    .sort((a,b)=>b.seconds-a.seconds||cmp(a.group,b.group));
  for(const group of ranked) {
    const i=loads[0]<=loads[1]?0:1;
    shards[i].push(...group.items); loads[i]+=group.seconds;
  }
  if(shards.some(s=>!s.length)) throw new Error('Empty regular shard');
  return {version:1,sourceRun:'52381324476',unknownTestSeconds:60,estimatedSeconds:loads,
    fixedCrossings:fixed.map(x=>x[0]),regular:shards.map(canonical)};
}
export function verify(p,selected,shard) {
  if(![1,2].includes(shard)) throw new Error('Invalid shard');
  if(JSON.stringify(canonical(p.regular[shard-1]).map(key))!==JSON.stringify(canonical(selected).map(key)))
    throw new Error('Selected Playwright tests differ from planned shard');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [mode,input,output,shardText,list]=process.argv.slice(2), shard=Number(shardText);
  if(![1,2].includes(shard)) throw new Error('Invalid shard');
  const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
  if(mode==='plan') {
    const p=plan(read(input));
    fs.writeFileSync(output,JSON.stringify(p,null,2)+'\n');
    fs.writeFileSync(list,p.regular[shard-1].map(selector).join('\n')+'\n');
    console.log('Estimated shard seconds (not measured):',p.estimatedSeconds);
  } else if(mode==='verify') verify(read(input),read(output),shard);
  else throw new Error('Unknown command');
}
