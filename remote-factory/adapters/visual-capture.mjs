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
const gitAt = (checkout, args) => execFileSync('git', ['--literal-pathspecs', '-C', checkout, ...args], {encoding:'utf8'}).trim();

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
  // Without a selection the request means: Frost as registered at baseCommit. Main may
  // move on before the request is handled; the resolver checks that baseCommit is on main.
  return {gameCommit:request.baseCommit,selectionCommit:request.baseCommit};
}

export function frostRegistration(record, read) {
  const directory = posix.dirname(record.runtime.path);
  function boundJson(name, label) {
    const path = posix.join(directory, name);
    const refs = record.dependencies.filter(d => d.path === path && d.commit === record.runtime.commit);
    assert(refs.length === 1, 'missing hash-bound Frost ' + label);
    const bytes = read(refs[0].commit, path);
    assert(factory.sha256(bytes) === refs[0].sha256, label + ' hash mismatch');
    return JSON.parse(bytes.toString('utf8'));
  }
  const registration = boundJson('registration-inputs.json', 'registration');
  assert(registration.schemaVersion === 1, 'not registered Frost');
  // Original integrated registration carries an explicit variant. Never let a
  // contrary variant fall through to the successor format.
  if (Object.hasOwn(registration, 'variant')) {
    assert(registration.variant === 'frost', 'not registered Frost');
    return;
  }
  // FR2-01 successor registration carries the variant in its separately
  // hash-bound assembly receipt, and binds its previous registered DEV pointer.
  assert(hex(registration.assemblyCommit,40) && hex(registration.registrationBase,40) &&
    hex(registration.previousStageRevision,64) && registration.runtimeAcceptance === false &&
    registration.artisticAcceptance === false, 'not registered Frost successor');
  const assembly = boundJson('assembly.json', 'assembly');
  assert(assembly.schemaVersion === 1 && assembly.variant === 'frost' &&
    assembly.head === registration.assemblyCommit &&
    assembly.classification === 'regenerated-review-only-dev-draft' &&
    assembly.approvedMaster === false && assembly.published === false &&
    assembly.artisticAcceptance === false &&
    record.source?.commit === record.runtime.commit &&
    posix.dirname(record.source.path) === directory &&
    assembly.files?.[posix.basename(record.source.path)]?.sha256 === record.source.sha256 &&
    assembly.files?.[posix.basename(record.runtime.path)]?.sha256 === record.runtime.sha256,
    'not registered Frost successor: assembly identity mismatch');
  // read() enforces immutable ancestry in the production resolver.
  const previous = JSON.parse(read(registration.registrationBase,
    factory.stageRoot('DEV') + 'manifest.json').toString('utf8'));
  assert(previous.schemaVersion === 1 && previous.id === 'polar-bear-cub' &&
    previous.stage === 'DEV' && previous.revision === registration.previousStageRevision,
    'Frost successor previous DEV pointer mismatch');
}

export function dispatchInputs(resolved) {
  assert(hex(resolved.gameCommit,40) && hex(resolved.selectionCommit,40) && hex(resolved.revision,64) &&
    hex(resolved.glbSha256,64) && hex(resolved.levelsSha256,64), 'incomplete immutable resolution');
  return {...registry.fixedInputs, ...Object.fromEntries(Object.entries(registry.resolvedInputMapping)
    .map(([input, field]) => [input, resolved[field]]))};
}

export function resolveCapture(request, trustedMain) {
  return resolveCaptureAgainstCheckout(request, trustedMain, repo);
}

// Read-only qualification seam: CI can exercise the exact PR implementation
// against a separate immutable main checkout. Never accept checkout from a request.
export function resolveCaptureAgainstCheckout(request, trustedMain, checkout) {
  const git = args => gitAt(checkout, args);
  assert(git(['rev-parse','HEAD']) === trustedMain, 'adapter must run against pinned trusted main');
  const selection = selectionFor(request,trustedMain);
  const ancestor = commit => {
    assert(hex(commit,40) && git(['cat-file','-t',commit]) === 'commit', 'not an immutable commit');
    git(['merge-base','--is-ancestor',commit,trustedMain]);
  };
  ancestor(request.baseCommit);
  ancestor(selection.gameCommit);
  ancestor(selection.selectionCommit);
  const rawRead = factory.gitReader(checkout);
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
