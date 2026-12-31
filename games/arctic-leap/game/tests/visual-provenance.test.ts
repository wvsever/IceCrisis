import { describe, expect, it } from 'vitest';
import { verifyCaptureProvenance } from '../e2e/visual-provenance.mjs';
import { inventoryDigest, sha256 } from '../e2e/runtime-evidence.mjs';
import { BACKDROP_PATHS, packagedAssets } from '../e2e/packaged-assets.mjs';
import { requireStagedCaptureManifest } from '../e2e/visual-capture-contract';
import provenanceSource from '../e2e/visual-provenance.mjs?raw';
import { selectedSchema, stagedBuild, type StagedReceipt } from './staged-build.mjs';

const head = 'a'.repeat(40), hash = 'b'.repeat(64), revision = 'c'.repeat(64);
const clipNames = ['idle', 'walk', 'run', 'crouch', 'launch', 'airborne', 'land', 'catch', 'swim', 'climb'];
function fixture() {
  const files = ['polar-bear-cub', 'arctic-fish', 'ice-floe-a', 'ice-floe-b', 'iceberg']
    .flatMap(id => ['glb', 'levels'].map(ext => ({ path: 'models/' + id + '.' + ext, bytes: 42, sha256: hash })));
  const build = { status: 'hashed-static-build', commit: head, digest: hash, files: [...files, ...['build-stage.json', 'index.html', 'assets/main.js', 'assets/main.css'].map(path => ({ path, bytes: 42, sha256: hash }))] };
  const runtime = { status: 'response-bytes-matched', sessions: [{ count: files.length, digest: hash, files }] };
  const graphics = { backend: 'webgpu', phase: 'ready', startup: { requested: 'webgpu', selected: 'webgpu', reason: 'native-webgpu' },
    gpuStage: 'ready', gpuFramesCompleted: 1, nodePresentedFrames: 1, gpuFailure: null as string | null, lastDeviceLoss: null as object | null,
    rendererIdentity: { threeRevision: '188', adapter: { vendor: 'google', architecture: 'swiftshader', device: '', description: '' },
      device: { features: [], maxTextureDimension2D: 8192, maxBindGroups: 4 } } };
  const frame = { graphics, context: 'webgpu', bearProvenance: { tick: 0, surface: 'coat', sceneAssets: ['polar-bear-cub', 'ice-floe-a'].map((id, index) => ({ index, id, meshes: 1, glbSha256: hash, levelsSha256: hash })), readiness: { backend: 'webgpu', stage: 'presented', completedFrames: 1, texturePreparation: null as null | { distinctTextures: number; initialized: number; interrupted: boolean }, programs: null as null | { count: number; ready: number } }, coat: { shellLayers: 1 }, instance: { schemaVersion: 3, source: { glbSha256: hash, levelsSha256: hash }, animationClips: [...clipNames], rig: { schemaVersion: 1, skeletons: [{ index: 0, bones: [{ name: 'root', parent: -1 }] }], meshBindings: [{ index: 0, skeleton: 0 }], shellSkeleton: 0, clips: clipNames.map(name => ({ name, duration: 1, tracks: 1, targets: 1, keys: 2 })) }, meshes: [{ index: 0, lod: 0, lodCount: 1, positions: 3, triangles: 1, visible: true, materials: [{ type: 'MeshStandardMaterial', variant: { kind: 'decoded-source' }, textures: [] }] }], shell: { visible: true, base: { kind: 'lod', index: 0 }, materials: [{ type: 'MeshStandardMaterial', variant: { kind: 'fur', part: 'shell', soft: true, steps: 4, strandTexture: { sha256: hash, bytes: 4, encoding: 'rgba8-volume', dimensions: [1,1,1] }, shader: { pipeline: 'webgpu-tsl', programKey: null as string | null, nodeSlots: ['positionNode', 'colorNode', 'roughnessNode', 'outputNode'] } }, textures: [] }] } } }, state: { tick: 0 }, camera: { tick: 0 }, animation: { schema: 1, tick: 0, clips: clipNames.map((name, i) => ({ name, duration: 1, time: 0, weight: i === 0 ? 1 : 0 })) }, drawn: { renderer: 'WebGPU', main: { calls: 1, triangles: 1 }, hair: null, quality: 'low' } };
  const evidence = { captureProtocol: 1, status: 'captured', checkout: head, settings: { backend: 'webgpu',
    model: { stage: 'legacy-approved', revision, sha256: hash } }, stageManifest: { schemaVersion: 1, stage: 'LEGACY', releaseEligible: false, qualification: 'UNVERIFIED' },
    stageManifestSha256: hash, servedBuild: { buildInventorySha256: hash, responses: ['document', 'script', 'stylesheet'].map((type, i) => ({ type, path: ['index.html', 'assets/main.js', 'assets/main.css'][i]!, status: 200, bytes: 42, sha256: hash })) }, assets: { digest: hash, count: files.length, files: [...files] }, browser: 'Chromium', userAgent: 'test',
    captures: [{ id: 'spawn', tick: 0, sha256: hash, frame }] };
  const policy = { expectedHead: head, expectedBackend: 'webgpu', requireSoftware: true, expectedPaths: files.map(file => file.path), expectedSceneIds: ['polar-bear-cub', 'ice-floe-a'] };
  const f = { evidence, build, runtime, policy, graphics, frame };
  bindInventories(f);
  return f;
}
function bindInventories(f: { evidence: { servedBuild: { buildInventorySha256: string; responses: { type: string; path: string; status: number; bytes: number; sha256: string }[] }; assets: { digest: string; count: number; files: {path:string; bytes:number; sha256:string}[] } }; build: { digest: string; files: {path:string; bytes:number; sha256:string}[] }; runtime: {sessions: { digest: string; count: number; files: {path:string; bytes:number; sha256:string}[] }[]} }) {
  const session = f.runtime.sessions[0]!;
  f.build.digest = f.evidence.servedBuild.buildInventorySha256 = inventoryDigest(f.build.files);
  session.digest = f.evidence.assets.digest = inventoryDigest(session.files);
  session.count = f.evidence.assets.count = session.files.length;
  f.evidence.assets.files = structuredClone(session.files);
  f.evidence.servedBuild.responses = [...f.evidence.servedBuild.responses.filter(row => !row.path.startsWith('models/')),
    ...session.files.map(file => ({ ...file, type: 'fetch', status: 200 }))];
}
const verify = (f: ReturnType<typeof fixture>) => verifyCaptureProvenance(f.evidence, f.build, f.runtime, f.policy);
describe('VPT-01F capture provenance gate (synthetic receipt fixtures)', () => {
  it('binds native WebGPU and the observed model bytes without claiming physical GPU performance', () => {
    const result = verify(fixture());
    expect(result.status).toBe('verified-crossbound-scene-asset-provenance');
    expect(result.model.observedGlbSha256).toBe(hash);
    expect(result.frames[0]?.environment).toBe('software-observed');
  });
  it('checks explicit WebGL2 on the actual canvas independently', () => {
    const f = fixture();
    f.evidence.settings.backend = f.policy.expectedBackend = f.frame.context = f.graphics.backend = 'webgl2';
    f.graphics.startup = { requested: 'webgl2', selected: 'webgl2', reason: 'explicit-webgl2' };
    f.frame.drawn.renderer = 'ANGLE (SwiftShader)';
    f.frame.bearProvenance.readiness = { backend: 'webgl2', stage: '', completedFrames: 0, texturePreparation: { distinctTextures: 2, initialized: 2, interrupted: false }, programs: { count: 3, ready: 3 } };
    f.frame.bearProvenance.instance.shell.materials[0]!.variant.shader = { pipeline: 'webgl2-glsl', programKey: 'fur-pb09-shell-4', nodeSlots: [] };
    expect(verify(f).frames[0]?.environment).toBe('software-observed');
    f.frame.bearProvenance.readiness.programs!.ready = 2;
    expect(() => verify(f)).toThrow('pipeline readiness');
    f.frame.bearProvenance.readiness.programs!.ready = 3;
    f.frame.bearProvenance.readiness.texturePreparation!.initialized = 1;
    expect(() => verify(f)).toThrow('pipeline readiness');
  });
  it('rejects fallback, wrong canvas, initialization failure and device loss', () => {
    let f = fixture(); f.graphics.startup.selected = 'webgl2'; expect(() => verify(f)).toThrow('backend');
    f = fixture(); f.frame.context = 'webgl2'; expect(() => verify(f)).toThrow('backend');
    f = fixture(); f.graphics.phase = 'lost'; expect(() => verify(f)).toThrow('startup');
    f = fixture(); f.graphics.gpuFailure = 'shader failed'; expect(() => verify(f)).toThrow('failure');
    f = fixture(); f.graphics.lastDeviceLoss = {}; expect(() => verify(f)).toThrow('device loss');
    f = fixture(); f.graphics.gpuFramesCompleted = 0; expect(() => verify(f)).toThrow('submission');
  });
  it('rejects wrong bear, missing asset, stage substitution and stale checkout', () => {
    let f = fixture(); f.evidence.settings.model.sha256 = 'd'.repeat(64); expect(() => verify(f)).toThrow('bear GLB');
    f = fixture(); f.runtime.sessions[0]!.files = f.runtime.sessions[0]!.files.slice(1); expect(() => verify(f)).toThrow('inventory');
    f = fixture(); f.evidence.stageManifest.stage = 'DEV'; expect(() => verify(f)).toThrow('selection');
    f = fixture(); f.build.commit = 'd'.repeat(40); expect(() => verify(f)).toThrow('checkout');
    f = fixture(); f.evidence.stageManifestSha256 = 'd'.repeat(64); expect(() => verify(f)).toThrow('receipt');
  });
  it('rejects wrong decoded bytes, mismatched tick, invalid LOD and missing coat', () => {
    let f = fixture(); f.frame.bearProvenance.instance.source.glbSha256 = 'd'.repeat(64); expect(() => verify(f)).toThrow('decoded bear instance');
    f = fixture(); f.frame.bearProvenance.instance.source.levelsSha256 = 'd'.repeat(64); expect(() => verify(f)).toThrow('decoded bear instance');
    f = fixture(); f.frame.bearProvenance.tick = 2; expect(() => verify(f)).toThrow('decoded bear instance');
    f = fixture(); f.frame.bearProvenance.instance.meshes[0]!.lod = 2; expect(() => verify(f)).toThrow('mesh/LOD');
    f = fixture(); f.frame.bearProvenance.instance.shell.visible = false; expect(() => verify(f)).toThrow('coat/surface');
  });
  it('rejects invalid source texture hash and unauthorized presentation material', () => {
    let f = fixture();
    const material = f.frame.bearProvenance.instance.meshes[0]!.materials[0]!;
    (material.textures as unknown[]).push({ sha256: 'wrong', encoding: 'typed-array', width: 4, height: 8 });
    expect(() => verify(f)).toThrow('mesh/LOD');
    f = fixture(); f.frame.bearProvenance.instance.meshes[0]!.materials[0]!.variant.kind = 'diagnostic-wireframe';
    expect(() => verify(f)).toThrow('material variant');
  });
  it('rejects mismatched strand volume and backend shader configuration', () => {
    let f = fixture(); f.frame.bearProvenance.instance.shell.materials[0]!.variant.strandTexture.bytes = 8;
    expect(() => verify(f)).toThrow('procedural strand');
    f = fixture(); f.frame.bearProvenance.instance.shell.materials[0]!.variant.shader.nodeSlots = [];
    expect(() => verify(f)).toThrow('shader provenance');
  });
  it('rejects wrong environmental model bytes and incomplete actual presentation readiness', () => {
    let f = fixture(); f.frame.bearProvenance.sceneAssets[1]!.glbSha256 = 'f'.repeat(64);
    expect(() => verify(f)).toThrow('scene asset identity');
    f = fixture(); f.frame.bearProvenance.readiness.stage = 'compile';
    expect(() => verify(f)).toThrow('pipeline readiness');
    f = fixture(); f.frame.bearProvenance.readiness.completedFrames = 0;
    expect(() => verify(f)).toThrow('pipeline readiness');
  });
  it('admits additional paired floe types only with exact response inventory', () => {
    const f = fixture();
    const extra = ['glb', 'levels'].map(ext => ({ path: 'models/ice-floe-c.' + ext, bytes: 42, sha256: hash }));
    f.build.files.push(...extra);
    // A packaged but unused floe need not be fetched by this course.
    bindInventories(f);
    expect(verify(f).schemaVersion).toBe(7);
    f.policy.expectedPaths.push(...extra.map(file => file.path));
    f.runtime.sessions[0]!.files.push(...extra);
    f.runtime.sessions[0]!.count += extra.length;
    bindInventories(f);
    expect(verify(f).schemaVersion).toBe(7);
    f.runtime.sessions[0]!.files.pop();
    expect(() => verify(f)).toThrow('inventory');
  });
  it('rejects incomplete scene rosters, omitted served assets and forged matching inventory digests', () => {
    let f = fixture(); f.policy.expectedSceneIds.push('arctic-fish');
    expect(() => verify(f)).toThrow('scene asset roster');
    f = fixture(); f.evidence.servedBuild.responses.pop();
    expect(() => verify(f)).toThrow('ledgers disagree');
    f = fixture(); f.runtime.sessions[0]!.digest = f.evidence.assets.digest = 'f'.repeat(64);
    expect(() => verify(f)).toThrow('runtime asset ledger');
    f = fixture(); f.build.digest = f.evidence.servedBuild.buildInventorySha256 = 'f'.repeat(64);
    expect(() => verify(f)).toThrow('static build inventory digest');
  });
  it('checks unused staged companions and the complete DEV/TST stage inventory', () => {
    const f = fixture();
    const extra = ['models/ice-floe-c.glb', 'models/ice-floe-c.levels', ...BACKDROP_PATHS].map(path => ({ path, bytes: 42, sha256: hash }));
    f.build.files.push(...extra);
    bindInventories(f);
    const selectionCommit = 'd'.repeat(40);
    Object.assign(f.evidence.settings.model, { stage: 'DEV', selectionCommit });
    const assets = Object.fromEntries(f.build.files.filter(file => /^(models|backdrops)\//.test(file.path)).map(file => [file.path, file.sha256]));
    Object.assign(f.evidence.stageManifest, { stage: 'DEV', selectionCommit, revision, gameCheckoutCommit: head, recordedGameCommit: null, assets });
    expect(verify(f).schemaVersion).toBe(7);
    assets['models/ice-floe-c.glb'] = 'f'.repeat(64);
    expect(() => verify(f)).toThrow('stage inventory');
    assets['models/ice-floe-c.glb'] = hash;
    Object.assign(f.evidence.settings.model, { stage: 'TST' });
    Object.assign(f.evidence.stageManifest, { stage: 'TST', recordedGameCommit: head });
    expect(verify(f).schemaVersion).toBe(7);
    Object.assign(f.evidence.stageManifest, { recordedGameCommit: selectionCommit });
    expect(() => verify(f)).toThrow('stage or model selection');
  });
  it('rejects missing rig, wrong shell skeleton, substituted clip and stale mixer state', () => {
    let f = fixture(); f.frame.bearProvenance.instance.rig.skeletons = [];
    expect(() => verify(f)).toThrow('decoded skeleton');
    f = fixture(); f.frame.bearProvenance.instance.rig.shellSkeleton = 2;
    expect(() => verify(f)).toThrow('coat skeleton');
    f = fixture(); f.frame.bearProvenance.instance.rig.clips[0]!.name = 'fake-idle';
    expect(() => verify(f)).toThrow('decoded animation clips');
    f = fixture(); f.frame.animation.tick = 2;
    expect(() => verify(f)).toThrow('mixer state');
    f = fixture(); f.frame.animation.clips[0]!.weight = 0;
    expect(() => verify(f)).toThrow('mixer state');
  });
  it('does not infer software from a CI flag or a generic WebGPU label', () => {
    const f = fixture(); f.graphics.rendererIdentity.adapter.architecture = 'unknown';
    expect(() => verify(f)).toThrow('unsupported software environment');
    f.policy.requireSoftware = false;
    expect(verify(f).frames[0]?.environment).toBe('unclassified');
  });
});

describe('packaged inventory of a staged build', () => {
  type Build = ReturnType<typeof stagedBuild>;
  const bearGlb = 'models/polar-bear-cub.glb';
  const modelOf = (receipt: StagedReceipt) => ({ stage: 'DEV' as const, revision: receipt.revision,
    sha256: receipt.assets[bearGlb]!, selectionCommit: receipt.selectionCommit });
  const provenance = (build: Build) => {
    const f = fixture(), files = build.files(), stage = build.receipt(), checkout = stage.gameCheckoutCommit;
    const real = new Map(files.map(file => [file.path, file])), digest = (path: string) => real.get(path)?.sha256 ?? hash;
    f.build.files = files;
    f.build.commit = f.evidence.checkout = f.policy.expectedHead = checkout;
    f.runtime.sessions[0]!.files = f.policy.expectedPaths.flatMap(path => real.get(path) ?? []);
    f.evidence.settings.model = modelOf(stage);
    Object.assign(f.evidence, { stageManifest: stage, stageManifestSha256: digest('build-stage.json') });
    f.evidence.servedBuild.responses = [['document', /^index\.html$/], ['script', /\.js$/], ['stylesheet', /\.css$/]].map(([type, name]) =>
      ({ ...files.find(file => (name as RegExp).test(file.path))!, type: type as string, status: 200 }));
    const witness = f.frame.bearProvenance;
    Object.assign(witness.instance.source, { glbSha256: digest(bearGlb), levelsSha256: digest('models/polar-bear-cub.levels') });
    for (const asset of witness.sceneAssets)
      Object.assign(asset, { glbSha256: digest(`models/${asset.id}.glb`), levelsSha256: digest(`models/${asset.id}.levels`) });
    bindInventories(f);
    return verify(f);
  };
  /** The checks that a staged capture passes, in their order. The receipt resolved from Git is the one of the untouched build. */
  const checks = (build: Build, resolved: StagedReceipt) => ({
    transfer: () => build.transfer(),
    capture: () => requireStagedCaptureManifest(build.receipt(), resolved, modelOf(resolved), resolved.gameCheckoutCommit, packagedAssets(build.files())),
    provenance: () => provenance(build),
  });
  const altered = (change: (build: Build) => void, run: (all: ReturnType<typeof checks>) => void) => {
    const build = stagedBuild();
    try { const resolved = build.receipt(); change(build); run(checks(build, resolved)); } finally { build.dispose(); }
  };
  const list = (build: Build, path: string, digest: string | undefined) => {
    const receipt = build.receipt();
    if (digest) receipt.assets[path] = digest; else delete receipt.assets[path];
    build.write('build-stage.json', JSON.stringify(receipt));
  };

  it('passes all three checks with models and backdrops', () => altered(build => {
    const paths = Object.keys(build.receipt().assets);
    expect(paths.filter(path => path.startsWith('models/'))).toHaveLength(16);
    expect(paths.filter(path => !path.startsWith('models/'))).toEqual(BACKDROP_PATHS);
  }, all => {
    expect(all.transfer).not.toThrow();
    expect(all.capture).not.toThrow();
    expect(all.provenance().schemaVersion).toBe(7);
  }));
  it.each<[string, (build: Build) => void]>([
    ['a missing model', build => build.remove('models/ice-floe-c.glb')],
    ['a missing backdrop', build => build.remove('backdrops/fjord-land.png')],
    ['an unlisted model', build => { build.write('models/walrus.glb', 'x'); build.write('models/walrus.levels', 'x'); }],
    ['an unlisted backdrop', build => build.write('backdrops/fjord-other.webp', 'x')],
    ['an unlisted file beside them', build => build.write('drafts/polar-bear-cub.glb', 'x')],
    ['a model among the scripts', build => build.write('assets/polar-bear-cub.glb', 'x')],
    ['a listed file of an unknown kind', build => { build.write('notes.txt', 'x'); list(build, 'notes.txt', sha256('x')); }],
    ['a listed file that is absent', build => list(build, 'backdrops/fjord-other.webp', hash)],
    ['a backdrop missing from the receipt', build => list(build, 'backdrops/fjord-land.png', undefined)],
    ['altered model bytes', build => build.write('models/ice-floe-c.glb', 'x')],
    ['altered backdrop bytes', build => build.write('backdrops/fjord-aurora.webp', 'x')],
    ['a wrong backdrop hash in the receipt', build => list(build, 'backdrops/fjord-aurora.webp', hash)],
  ])('each check refuses %s', (_name, change) => altered(change, all => {
    expect(all.transfer).toThrow(/Packaged runtime inventory|Stage asset digest/);
    expect(all.capture).toThrow(/asset inventory|Unknown packaged|Missing packaged/);
    expect(all.provenance).toThrow(/stage inventory|paired model|Unknown packaged|Missing packaged/);
  }));
  it('the comprehensive gate of the workflow knows the provenance version of this checkout', () => {
    expect(selectedSchema(provenanceSource)).toBe('7');
    expect(() => selectedSchema(provenanceSource.replace('schemaVersion: 7,', 'schemaVersion: 8,'))).toThrow('Unknown or ambiguous');
  });
});
