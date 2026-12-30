// ENV-03: Node-side static packaging. The browser only sees normal model data.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import factory from '../factory/polar_bear_stages.cjs';
import { selectStagedBear, checkGlb } from './staged-bear.mjs';

const game = fileURLToPath(new URL('./', import.meta.url));
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const { resolveStage, gitReader, sha256 } = factory;
const models = ['arctic-fish', 'ice-floe-a', 'ice-floe-b', 'ice-floe-c', 'ice-floe-d', 'ice-floe-e', 'iceberg'];
const backdrops = ['fjord-daylight.webp', 'fjord-overcast.webp', 'fjord-golden-hour.webp', 'fjord-aurora.webp', 'fjord-land.png'];
const publicRoot = 'games/arctic-leap/game/public/';
const modes = new Map([['bear-dev','DEV'], ['bear-tst','TST'], ['bear-prd','PRD']]);
function requireCondition(condition, message) {
  if (!condition) throw new Error('Staged build: ' + message);
}
function exactCommit(value) {
  requireCondition(typeof value === 'string' && /^[a-f0-9]{40}$/.test(value), 'exact commit required');
  return value;
}
export function assertReleaseEligible() {
  // ENV-04 must replace this with trusted production receipt verification.
  throw new Error('Production release blocked: trusted PRD authority and acceptance are not implemented');
}
export function staticBuildStage({ command, mode, isPreview, env = process.env }) {
  const stage = modes.get(mode);
  if (!stage) return null;
  if (stage === 'PRD') assertReleaseEligible();
  requireCondition(command === 'build' && !isPreview, 'bear-dev and bear-tst are static build modes only');
  requireCondition(env.ARCTIC_LEAP_BEAR_STAGE === undefined || env.ARCTIC_LEAP_BEAR_STAGE === stage,
    'conflicting stage selection');
  return stage;
}

// Check framing before packaging. The game performs geometry compatibility
// checks when it loads the pair. This is not structural/visual qualification.
export function checkLevels(bytes) {
  requireCondition(Buffer.isBuffer(bytes) && bytes.length >= 8 && bytes.length % 4 === 0, 'invalid levels framing');
  const length = bytes.readUInt32LE(0);
  requireCondition(length > 0 && length % 4 === 0 && length <= bytes.length - 4, 'invalid levels header');
  const parts = JSON.parse(bytes.subarray(4,4+length).toString('utf8'));
  requireCondition(Array.isArray(parts) && parts.length > 0, 'invalid levels parts');
}

export function selectStaticBear({stage, commit, gameCommit, read, resolve = resolveStage}) {
  requireCondition(stage === 'DEV' || stage === 'TST', 'only non-release DEV/TST packaging is enabled');
  exactCommit(commit);
  exactCommit(gameCommit);
  const record = resolve(read, stage, commit);
  const selected = selectStagedBear({stage, commit, read, resolve: () => record});
  const runtime = record.integrated.runtime;
  const levelsPath = runtime.path.replace(/\.glb$/, '.levels');
  requireCondition(levelsPath !== runtime.path, 'runtime must be GLB');
  const refs = record.integrated.dependencies.filter(dep => dep.path === levelsPath && dep.commit === runtime.commit);
  requireCondition(refs.length === 1, 'missing hash-bound same-snapshot bear levels dependency');
  const levels = read(refs[0].commit, refs[0].path);
  requireCondition(Buffer.isBuffer(levels) && sha256(levels) === refs[0].sha256, 'bear levels readback hash mismatch');
  checkLevels(levels);
  const files = new Map([
    ['models/polar-bear-cub.glb', selected.bytes],
    ['models/polar-bear-cub.levels', levels],
  ]);
  // Only runtime models go into the static build. Never copy a DEV source
  // directory, candidate directory, drafts folder, or the legacy bear.
  for (const id of models) {
    for (const extension of ['glb','levels']) {
      const file = id + '.' + extension;
      const bytes = read(gameCommit, publicRoot + 'models/' + file);
      requireCondition(Buffer.isBuffer(bytes), 'missing companion model ' + file);
      if (extension === 'glb') checkGlb(bytes); else checkLevels(bytes);
      files.set('models/' + file, bytes);
    }
  }
  for (const file of backdrops) {
    const bytes = read(gameCommit, publicRoot + 'backdrops/' + file);
    requireCondition(Buffer.isBuffer(bytes) && (file.endsWith('.png') ? bytes.toString('latin1', 1, 4) === 'PNG' : bytes.toString('latin1', 8, 12) === 'WEBP'), 'missing backdrop picture ' + file);
    files.set('backdrops/' + file, bytes);
  }
  const receipt = {
    schemaVersion: 1, stage, releaseEligible: false,
    qualification: 'UNVERIFIED',
    selectionCommit: commit, revision: selected.revision,
    gameCheckoutCommit: gameCommit,
    recordedGameCommit: selected.gameCommit ?? null,
    assets: Object.fromEntries([...files].map(([file, bytes]) => [file, sha256(bytes)])),
  };
  return {stage, files, receipt};
}

export function configuredStaticBear({stage, drafts, sounds, env = process.env}) {
  requireCondition(!drafts.length && !sounds.length, 'remove local drafts before staged packaging');
  const gameCommit = execFileSync('git', ['-C',repo,'rev-parse','HEAD'], {encoding:'utf8'}).trim();
  const dirty = execFileSync('git', ['-C',repo,'status','--porcelain','--untracked-files=normal','--','games/arctic-leap/game','games/arctic-leap/factory'], {encoding:'utf8'}).trim();
  requireCondition(!dirty, 'commit game and Factory changes before staged packaging');
  const commit = env.ARCTIC_LEAP_BEAR_COMMIT ?? gameCommit;
  return selectStaticBear({stage, commit, gameCommit, read:gitReader(repo)});
}

export function staticOutDir(stage) {
  requireCondition(stage === 'DEV' || stage === 'TST', 'invalid non-release output stage');
  return 'dist-staged/' + stage.toLowerCase();
}

function noSymlink(dir) {
  // lstat also detects dangling symlinks, unlike existsSync.
  try { requireCondition(lstatSync(dir).isDirectory(), 'output path is not a real directory: ' + dir); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export function checkStaticConfig(config, stage, root = game) {
  const expected = resolve(root, staticOutDir(stage));
  requireCondition(resolve(config.root) === resolve(root), 'unexpected game root');
  requireCondition(resolve(config.root, config.build.outDir) === expected, 'output must remain isolated in ' + staticOutDir(stage));
  requireCondition(!config.publicDir && config.build.copyPublicDir === false, 'public directory copying is forbidden');
  requireCondition(config.build.emptyOutDir === true && config.build.write !== false, 'isolated disk output required');
  requireCondition(!config.build.lib && !config.build.ssr, 'library/SSR builds are not staged game builds');
  noSymlink(dirname(expected));
  noSymlink(expected);
  return expected;
}

function manifestText(receipt) { return JSON.stringify(receipt, null, 2) + '\n'; }
function stageHtml(html, stage, revision) {
  const label = 'NON-RELEASE ' + stage + ' build' + (revision ? ' — bear ' + revision : '') + '. Not production qualified.';
  requireCondition(html.includes('Prototype. The sounds are made by the game.'), 'title stage marker missing');
  return html.replace('Prototype. The sounds are made by the game.', label)
    .replace('<title>Arctic Leap (greybox)</title>', '<title>Arctic Leap — NON-RELEASE ' + stage + '</title>');
}

export function staticBearPlugin(selection) {
  let output;
  return {
    name: 'arctic-leap-static-staged-bear',
    apply: 'build',
    configResolved(config) {
      output = checkStaticConfig(config, selection.stage);
    },
    transformIndexHtml(html) { return stageHtml(html, selection.stage, selection.receipt.revision); },
    generateBundle(_options, bundle) {
      for (const [file, source] of selection.files) {
        requireCondition(!Object.hasOwn(bundle, file), 'asset collision: ' + file);
        this.emitFile({type:'asset', fileName:file, source});
      }
      requireCondition(!Object.hasOwn(bundle, 'build-stage.json'), 'stage manifest collision');
      this.emitFile({type:'asset', fileName:'build-stage.json', source:manifestText(selection.receipt)});
    },
    writeBundle(options) {
      requireCondition(output && options.dir && resolve(options.dir) === output, 'unexpected final bundle destination');
      for (const [file, digest] of Object.entries(selection.receipt.assets)) {
        const path = resolve(output, file);
        requireCondition(lstatSync(path).isFile() && sha256(readFileSync(path)) === digest, 'final asset hash mismatch: ' + file);
      }
      requireCondition(readFileSync(resolve(output,'build-stage.json'),'utf8') === manifestText(selection.receipt), 'final stage receipt mismatch');
      requireCondition(readFileSync(resolve(output,'index.html'),'utf8').includes('NON-RELEASE ' + selection.stage), 'final title stage marker missing');
    },
  };
}

export function legacyBuildPlugin() {
  const receipt = {schemaVersion:1,stage:'LEGACY',releaseEligible:false,qualification:'UNVERIFIED'};
  return {
    name:'arctic-leap-legacy-non-release',
    apply:'build',
    transformIndexHtml(html) { return stageHtml(html,'LEGACY'); },
    generateBundle() { this.emitFile({type:'asset',fileName:'build-stage.json',source:manifestText(receipt)}); },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { assertReleaseEligible(); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
