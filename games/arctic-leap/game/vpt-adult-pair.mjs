// VPT-01L: read-only staged pair planning, not browser or artistic qualification.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import factory from '../factory/polar_bear_stages.cjs';
import { selectStaticBear } from './static-bear.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const bear = 'models/polar-bear-cub.glb';
const levels = 'models/polar-bear-cub.levels';
const isCommit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const require = (condition, message) => { if (!condition) throw Error('VPT-01L: ' + message); };

export function planAdultPair({ gameCommit, baseline, correction, read, select = selectStaticBear }) {
  require(isCommit(gameCommit), 'exact game checkout required');
  require(baseline && correction && ['DEV', 'TST'].includes(baseline.stage) &&
    baseline.stage === correction.stage, 'matched DEV or matched TST required');
  for (const selection of [baseline, correction]) {
    require(isCommit(selection.commit) && isDigest(selection.revision), 'explicit immutable selection commit and revision required');
  }
  function checked(selection) {
    const { receipt } = select({ stage: selection.stage, commit: selection.commit, gameCommit, read });
    require(receipt.schemaVersion === 1 && receipt.stage === selection.stage &&
      receipt.selectionCommit === selection.commit && receipt.revision === selection.revision &&
      receipt.gameCheckoutCommit === gameCommit && receipt.releaseEligible === false &&
      receipt.qualification === 'UNVERIFIED', 'stage receipt mismatch');
    require(selection.stage !== 'TST' || receipt.recordedGameCommit === gameCommit, 'TST recorded game checkout mismatch');
    require(receipt.assets && isDigest(receipt.assets[bear]) && isDigest(receipt.assets[levels]) &&
      Object.values(receipt.assets).every(isDigest), 'invalid asset receipt');
    return receipt;
  }
  const before = checked(baseline), after = checked(correction);
  require(before.revision !== after.revision && before.assets[bear] !== after.assets[bear],
    'correction must select different model bytes and revision');
  const keys = Object.keys(before.assets).sort();
  require(JSON.stringify(keys) === JSON.stringify(Object.keys(after.assets).sort()), 'asset inventory differs');
  require(keys.every(key => key === bear || key === levels || before.assets[key] === after.assets[key]),
    'companion asset bytes differ');
  function inputs(receipt, profile, catalogue_slice, backend) {
    return { commit: gameCommit, model_stage: receipt.stage, model_revision: receipt.revision,
      model_selection_commit: receipt.selectionCommit, profile, catalogue_slice, backend, build_run: 'off' };
  }
  // Ordered, opt-in waves. Do not dispatch the entire catalogue as one job.
  // VPT-01G's current importer supports engine witnesses and anatomy:slice only.
  const routes = [
    ['preflight', 'preflight', 'all', 'both', 0, 'build-only'],
    ['gameplay', 'targeted', 'all', 'both', 1, 'vpt-evidence'],
    ['anatomy-slice', 'comprehensive', 'anatomy:slice', 'both', 1, 'vpt-evidence'],
    ['anatomy-preview', 'comprehensive', 'anatomy:preview', 'both', 2, 'archive-review-required'],
    ['anatomy-isolated', 'comprehensive', 'anatomy:isolated', 'both', 2, 'archive-review-required'],
    ['anatomy-isolated-geometry', 'comprehensive', 'anatomy:isolated-geometry', 'both', 2, 'archive-review-required'],
    ['anatomy-reference', 'comprehensive', 'anatomy:reference', 'both', 3, 'archive-review-required'],
    ['anatomy-features', 'comprehensive', 'anatomy:features', 'both', 3, 'archive-review-required'],
    ['anatomy-extended', 'comprehensive', 'anatomy:extended', 'both', 3, 'archive-review-required'],
    ['anatomy-geometry', 'comprehensive', 'anatomy:geometry', 'both', 3, 'archive-review-required'],
    ['anatomy-metrics', 'comprehensive', 'anatomy:metrics', 'both', 3, 'archive-review-required'],
    ['anatomy-isolated-topology', 'comprehensive', 'anatomy:isolated-topology', 'webgl2', 4, 'archive-review-required'],
    ['anatomy-wireframe', 'comprehensive', 'anatomy:wireframe', 'webgl2', 4, 'archive-review-required'],
    ['anatomy-skeleton', 'comprehensive', 'anatomy:skeleton', 'webgl2', 4, 'archive-review-required'],
    ['locomotion', 'comprehensive', 'animation:locomotion', 'both', 5, 'archive-review-required'],
    ['catch', 'comprehensive', 'animation:catch', 'both', 5, 'archive-review-required'],
    ['recovery', 'comprehensive', 'animation:recovery', 'both', 5, 'archive-review-required'],
  ];
  return {
    schemaVersion: 1, status: 'PLAN_ONLY', gameCommit, workflow: 'arctic-leap-visual-playtesting.yml',
    baseline: before, correction: after,
    phases: routes.map(([name, profile, slice, backend, wave, evidenceImport]) => ({
      name, wave, evidenceImport,
      baseline: inputs(before, profile, slice, backend),
      correction: inputs(after, profile, slice, backend),
    })),
    limitations: ['No Actions dispatch, render, screenshot retrieval or acceptance performed.',
      'Run waves selectively; both preflights must pass before browser capture. Later waves are not automatic.',
      'Archive-review-required routes are not supported by the current VPT-01G manifest importer; do not claim imported comparison coverage.',
      'Topology overlays require explicit WebGL2; no substitute WebGPU evidence.',
      'Isolated neutral-light views are perspective, not neutral orthographic evidence.',
      'Verify every original PNG and actual backend before comparing; no artistic or release qualification.'],
  };
}

function main(args) {
  require(args.length === 6, 'usage: node vpt-adult-pair.mjs GAME_SHA DEV|TST BASE_SELECTION BASE_REVISION CORRECTION_SELECTION CORRECTION_REVISION');
  const [gameCommit, stage, baseCommit, baseRevision, correctionCommit, correctionRevision] = args;
  const git = (...arguments_) => execFileSync('git', ['-C', root, ...arguments_], { encoding: 'utf8' }).trim();
  require(isCommit(gameCommit) && git('rev-parse', 'HEAD') === gameCommit, 'run from exact game checkout');
  require(!git('status', '--porcelain', '--untracked-files=normal', '--', 'games/arctic-leap/game', 'games/arctic-leap/factory'),
    'game and Factory checkout must be clean');
  const plan = planAdultPair({ gameCommit, baseline: { stage, commit: baseCommit, revision: baseRevision },
    correction: { stage, commit: correctionCommit, revision: correctionRevision }, read: factory.gitReader(root) });
  console.log(JSON.stringify(plan, null, 2));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
