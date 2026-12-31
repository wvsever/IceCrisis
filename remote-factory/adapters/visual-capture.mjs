// REF-05: read-only operation adapter. Only invoke after REF-01 validation and REF-03 admission.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { posix } from 'node:path';
import factory from '../../games/arctic-leap/factory/polar_bear_stages.cjs';
import { selectStaticBear } from '../../games/arctic-leap/game/static-bear.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const registry = JSON.parse(readFileSync(new URL('../contracts/operations.json', import.meta.url))).operations['visual.capture'];
const assert = (ok, message) => { if (!ok) throw Error(message); };
const hex = (value, n) => typeof value === 'string' && value.length === n && /^[a-f0-9]+$/.test(value);
const git = args => execFileSync('git', ['--literal-pathspecs', '-C', repo, ...args], {encoding:'utf8'}).trim();

export function selectionFor(request, trustedMain) {
  assert(hex(trustedMain,40) && hex(request.baseCommit,40), 'immutable trusted main and base required');
  const p = request.parameters;
  assert(request.operation === 'visual.capture' && p.game === 'arctic-leap' && p.stage === 'DEV' &&
    p.model === 'frost' && p.backend === 'both' && p.profile === 'adult-dev-initial', 'unsupported capture');
  if (p.selection) {
    const {gameCommit,selectionCommit,revision} = p.selection;
    assert(hex(gameCommit,40) && hex(selectionCommit,40) && hex(revision,64), 'invalid explicit selection');
    return {gameCommit,selectionCommit,revision};
  }
  assert(request.baseCommit === trustedMain, 'stale alias: submit against observed trusted main');
  return {gameCommit:trustedMain,selectionCommit:trustedMain};
}

export function frostRegistration(record, read) {
  const path = posix.join(posix.dirname(record.runtime.path), 'registration-inputs.json');
  const refs = record.dependencies.filter(d => d.path === path && d.commit === record.runtime.commit);
  assert(refs.length === 1, 'missing hash-bound Frost registration');
  const bytes = read(refs[0].commit, path);
  assert(factory.sha256(bytes) === refs[0].sha256, 'registration hash mismatch');
  const registration = JSON.parse(bytes.toString('utf8'));
  assert(registration.schemaVersion === 1 && registration.variant === 'frost', 'not registered Frost');
}

export function dispatchInputs(resolved) {
  assert(hex(resolved.gameCommit,40) && hex(resolved.selectionCommit,40) && hex(resolved.revision,64) &&
    hex(resolved.glbSha256,64) && hex(resolved.levelsSha256,64), 'incomplete immutable resolution');
  return {...registry.fixedInputs, ...Object.fromEntries(Object.entries(registry.resolvedInputMapping)
    .map(([input, field]) => [input, resolved[field]]))};
}

export function resolveCapture(request, trustedMain) {
  assert(git(['rev-parse','HEAD']) === trustedMain, 'adapter must run at pinned trusted main');
  const selection = selectionFor(request,trustedMain);
  const ancestor = commit => {
    assert(hex(commit,40) && git(['cat-file','-t',commit]) === 'commit', 'not an immutable commit');
    git(['merge-base','--is-ancestor',commit,trustedMain]);
  };
  ancestor(request.baseCommit);
  ancestor(selection.gameCommit);
  ancestor(selection.selectionCommit);
  const rawRead = factory.gitReader(repo);
  const checked = new Set();
  const read = (commit,path) => {
    if (!checked.has(commit)) { ancestor(commit); checked.add(commit); }
    return rawRead(commit,path);
  };
  const record = factory.resolveStage(read,'DEV',selection.selectionCommit);
  assert(record.status === 'VERIFIED_BYTES_ONLY', 'DEV registration empty');
  frostRegistration(record.integrated,read);
  const {receipt} = selectStaticBear({stage:'DEV',commit:selection.selectionCommit,
    gameCommit:selection.gameCommit,read,resolve:()=>record});
  assert(receipt.stage === 'DEV' && receipt.releaseEligible === false && receipt.qualification === 'UNVERIFIED' &&
    receipt.selectionCommit === selection.selectionCommit && receipt.gameCheckoutCommit === selection.gameCommit &&
    (!selection.revision || receipt.revision === selection.revision), 'wrong staged selection');
  const game = 'games/arctic-leap/game/';
  for (const path of ['playwright.visual-capture.config.mjs','playwright.bear-anatomy.config.mjs',
    'playwright.visual-animation.config.mjs','playwright.visual-capture-environment.config.mjs',
    'e2e/bear-anatomy-catalogue.vpt.ts','e2e/visual-capture-animation.vpt.ts','e2e/visual-capture-environment.vpt.ts',
    'e2e/visual-provenance.mjs','static-bear.mjs','vite.config.ts']) read(selection.gameCommit,game+path);
  assert(read(selection.gameCommit,game+'playwright.visual-capture.config.mjs').includes('VPT_MODEL_SELECTION_COMMIT'),
    'pinned game lacks staged capture adapter');
  assert(read(selection.gameCommit,game+'vite.config.ts').includes('ARCTIC_LEAP_VPT_CAMERA'), 'pinned game lacks diagnostic camera');
  const resolved = {gameCommit:selection.gameCommit,selectionCommit:selection.selectionCommit,
    revision:receipt.revision,glbSha256:receipt.assets['models/polar-bear-cub.glb'],
    levelsSha256:receipt.assets['models/polar-bear-cub.levels']};
  return {resolved, workflow:registry.workflow, dispatchRef:registry.dispatchRef,
    inputs:dispatchInputs(resolved)};
}
