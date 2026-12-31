/** VPT-01F: independent gate for the observed capture receipt, not artistic acceptance.
 * The caller has already checked response bodies against the static build and
 * the stage selector. Do not equate transport integrity with per-mesh visibility.
 */
import { verifyServedBuild } from './served-build.mjs';
import { verifyRigProvenance } from './visual-rig-provenance.mjs';
import { packagedAssets } from './packaged-assets.mjs';
import { createHash } from 'node:crypto';

const hex = (value, length) => typeof value === 'string' && value.length === length && /^[0-9a-f]+$/.test(value);
const require = (condition, message) => { if (!condition) throw Error('VPT provenance: ' + message); };
const bear = 'models/polar-bear-cub';
const hashJson = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const orderedFiles = rows => [...rows].sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
  .map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 }));
const requiredModelIds = ['polar-bear-cub', 'arctic-fish', 'ice-floe-a', 'ice-floe-b', 'iceberg'];
const software = value => /swiftshader|llvmpipe|lavapipe|software rasterizer/i.test(value);
const materialWitness = material => typeof material.type === 'string' &&
  ['decoded-source', 'fur', 'diagnostic-wireframe'].includes(material.variant?.kind) &&
  Array.isArray(material.textures) && material.textures.every(texture => hex(texture.sha256, 64) &&
    ['rgba8-canvas', 'typed-array'].includes(texture.encoding) && texture.width > 0 && texture.height > 0);

const furWitness = (variant, backend) => {
  const texture = variant.strandTexture, shader = variant.shader, dims = texture?.dimensions;
  return ['shell', 'skin', 'lock'].includes(variant.part) && typeof variant.soft === 'boolean' &&
    Number.isInteger(variant.steps) && variant.steps > 0 && hex(texture?.sha256, 64) &&
    texture.encoding === 'rgba8-volume' && Array.isArray(dims) && dims.length === 3 &&
    dims.every(v => Number.isSafeInteger(v) && v > 0) && texture.bytes === dims.reduce((a,b) => a*b, 4) &&
    texture.bytes <= 32 * 1024 * 1024 && Array.isArray(shader?.nodeSlots) &&
    (backend === 'webgl2' ? shader.pipeline === 'webgl2-glsl' &&
      shader.programKey === `fur-pb09-${variant.part}-${variant.steps}` && shader.nodeSlots.length === 0 :
      shader.pipeline === 'webgpu-tsl' && shader.programKey === null &&
      ['positionNode', 'colorNode', 'roughnessNode', 'outputNode'].every(slot => shader.nodeSlots.includes(slot)));
};

export function verifyCaptureProvenance(evidence, build, runtimeAssets, policy) {
  require(evidence.captureProtocol === 1 && evidence.status === 'captured', 'unsupported or incomplete capture protocol');
  require(hex(policy.expectedHead, 40) && evidence.checkout === policy.expectedHead &&
    build.status === 'hashed-static-build' && build.commit === policy.expectedHead && hex(build.digest, 64),
    'unbound or wrong checkout/build');
  const settings = evidence.settings, model = settings?.model, backend = settings?.backend;
  require(['webgpu', 'webgl2'].includes(backend) && (!policy.expectedBackend || policy.expectedBackend === backend),
    'wrong requested backend');
  require(['legacy-approved', 'DEV', 'TST'].includes(model?.stage) && hex(model.revision, 64) && hex(model.sha256, 64),
    'unsupported or missing model identity');
  const stage = evidence.stageManifest;
  require(stage?.schemaVersion === 1 && stage.releaseEligible === false && stage.qualification === 'UNVERIFIED',
    'missing non-release stage receipt');
  require(model.stage === 'legacy-approved' ? stage.stage === 'LEGACY' && model.selectionCommit === undefined :
    stage.stage === model.stage && hex(model.selectionCommit, 40) && stage.selectionCommit === model.selectionCommit &&
      stage.revision === model.revision && stage.gameCheckoutCommit === evidence.checkout &&
      (model.stage === 'TST' ? stage.recordedGameCommit === evidence.checkout : stage.recordedGameCommit === null),
    'wrong stage or model selection');
  const bundled = new Map(build.files?.map(file => [file.path, file]));
  // Check all packaged pairs, then the exact independently planned course subset.
  // Unused packaged floe types must not be required as browser responses.
  const modelPaths = [...bundled.keys()].filter(path => /^models\/[a-z0-9-]+\.(?:glb|levels)$/.test(path));
  const modelIds = new Set(modelPaths.map(path => path.slice(7, path.lastIndexOf('.'))));
  require(requiredModelIds.every(id => modelIds.has(id)) && modelPaths.length === modelIds.size * 2 &&
    [...modelIds].every(id => bundled.has('models/' + id + '.glb') && bundled.has('models/' + id + '.levels')),
    'incomplete paired model inventory');
  if (model.stage !== 'legacy-approved') {
    // Models and backdrops: the receipt must name every packaged file, and no other.
    const packaged = packagedAssets([...bundled.values()]);
    require(stage.assets && typeof stage.assets === 'object' &&
      Object.keys(stage.assets).length === packaged.length &&
      packaged.every(file => hex(file.sha256, 64) && Object.hasOwn(stage.assets, file.path) && stage.assets[file.path] === file.sha256),
      'stage inventory differs from full packaged assets');
  }
  require(hex(evidence.stageManifestSha256, 64) &&
    bundled.get('build-stage.json')?.sha256 === evidence.stageManifestSha256, 'stage receipt differs from hashed build');
  require(runtimeAssets?.status === 'response-bytes-matched' && runtimeAssets.sessions?.length === 1,
    'missing verified response session');
  const session = runtimeAssets.sessions[0], loaded = new Map(session.files?.map(file => [file.path, file]));
  const expectedPaths = policy.expectedPaths;
  require(Array.isArray(expectedPaths) && new Set(expectedPaths).size === expectedPaths.length &&
    expectedPaths.every(path => modelPaths.includes(path)) &&
    ['polar-bear-cub', 'arctic-fish', 'iceberg'].every(id => ['.glb', '.levels'].every(ext => expectedPaths.includes('models/' + id + ext))) &&
    expectedPaths.every(path => expectedPaths.includes(path.endsWith('.glb') ? path.slice(0, -4) + '.levels' : path.slice(0, -7) + '.glb')),
    'invalid independently planned runtime inventory');
  require(loaded.size === expectedPaths.length && session.count === loaded.size && session.files.length === loaded.size &&
    session.digest === evidence.assets?.digest && hex(session.digest, 64), 'missing, duplicate or wrong runtime inventory');
  for (const path of expectedPaths) {
    const file = loaded.get(path), expected = bundled.get(path);
    require(file && expected && file.bytes === expected.bytes && file.bytes > 0 && hex(file.sha256, 64) &&
      file.sha256 === expected.sha256, 'missing or wrong runtime asset ' + path);
    if (model.stage !== 'legacy-approved') require(stage.assets?.[path] === file.sha256, 'wrong stage asset ' + path);
  }
  require(loaded.get(bear + '.glb').sha256 === model.sha256, 'wrong loaded bear GLB');
  require(typeof evidence.browser === 'string' && evidence.browser.length > 0 &&
    typeof evidence.userAgent === 'string' && evidence.userAgent.length > 0, 'missing browser identity');
  require(Array.isArray(evidence.captures) && evidence.captures.length > 0, 'missing capture frames');
  const frames = evidence.captures.map(item => {
    const frame = item.frame, graphics = frame?.graphics, identity = graphics?.rendererIdentity;
    require(graphics?.backend === backend && frame.context === backend && graphics.phase === 'ready' &&
      graphics.startup?.requested === backend && graphics.startup.selected === backend &&
      graphics.startup.reason === (backend === 'webgpu' ? 'native-webgpu' : 'explicit-webgl2'), 'wrong initialized backend or failed startup');
    require(!graphics.gpuFailure && !graphics.lastDeviceLoss && !graphics.recoveryCleanupFailure, 'rendering failure or device loss');
    require(identity && typeof identity.threeRevision === 'string' && /^[0-9]+$/.test(identity.threeRevision), 'missing live Three.js revision');
    require(frame.drawn?.main?.calls > 0 && frame.drawn.main.triangles > 0 &&
      frame.state?.tick === item.tick && frame.camera?.tick === item.tick, 'missing completed frame');
    if (backend === 'webgpu') require(graphics.gpuStage === 'ready' && graphics.gpuFramesCompleted > 0 &&
      graphics.nodePresentedFrames > 0 && identity.adapter && identity.device &&
      identity.device.maxTextureDimension2D > 0 && identity.device.maxBindGroups > 0 &&
      Array.isArray(identity.device.features), 'missing native device or completed submission');
    const renderer = frame.drawn.renderer;
    require(typeof renderer === 'string' && renderer.length > 0, 'missing observed renderer');
    const adapter = identity.adapter ?? null;
    const observedSoftware = software(backend === 'webgpu' ?
      [adapter?.vendor, adapter?.architecture, adapter?.device, adapter?.description].join(' ') : renderer);
    const environment = observedSoftware ? 'software-observed' : 'unclassified';
    require(!policy.requireSoftware || observedSoftware, 'unsupported software environment: no explicit software renderer identity');
    require(hex(item.sha256, 64), 'missing screenshot digest');
    const witness = frame.bearProvenance, instance = witness?.instance;
    require(witness?.tick === item.tick && instance?.schemaVersion === 3 &&
      instance.source?.glbSha256 === model.sha256 && instance.source?.levelsSha256 === loaded.get(bear + '.levels').sha256,
      'missing or wrong decoded bear instance');
    require(Array.isArray(instance.animationClips) && instance.animationClips.length > 0 &&
      Array.isArray(instance.meshes) && instance.meshes.length > 0 &&
      instance.meshes.every((mesh, index) => mesh.index === index && Number.isInteger(mesh.lod) &&
        Number.isInteger(mesh.lodCount) && mesh.lod >= 0 && mesh.lod < mesh.lodCount &&
        Number.isInteger(mesh.positions) && mesh.positions > 0 && Number.isInteger(mesh.triangles) && mesh.triangles > 0 &&
        Array.isArray(mesh.materials) && mesh.materials.length > 0 &&
        mesh.materials.every(materialWitness)) &&
      instance.meshes.some(mesh => mesh.visible), 'missing or invalid decoded mesh/LOD bindings');
    const assets = witness.sceneAssets, ready = witness.readiness;
    require(Array.isArray(assets) && assets.length > 1 && assets[0]?.id === 'polar-bear-cub' &&
      assets.filter(asset => asset.id === 'polar-bear-cub').length === 1 &&
      assets.every((asset, index) => asset.index === index && modelIds.has(asset.id) &&
        Number.isSafeInteger(asset.meshes) && asset.meshes > 0 &&
        asset.glbSha256 === loaded.get('models/' + asset.id + '.glb')?.sha256 &&
        asset.levelsSha256 === loaded.get('models/' + asset.id + '.levels')?.sha256),
      'missing or wrong decoded scene asset identity');
    require(Array.isArray(policy.expectedSceneIds) && policy.expectedSceneIds.length === assets.length &&
      policy.expectedSceneIds.every((id, index) => assets[index].id === id),
      'scene asset roster differs from independently planned course');
    require(ready?.backend === backend && (backend === 'webgpu' ?
      ready.stage === 'presented' && ready.completedFrames === graphics.nodePresentedFrames && ready.completedFrames > 0 :
      ready.texturePreparation?.interrupted === false &&
      Number.isSafeInteger(ready.texturePreparation.distinctTextures) && ready.texturePreparation.distinctTextures > 0 &&
      ready.texturePreparation.initialized === ready.texturePreparation.distinctTextures &&
      Number.isSafeInteger(ready.programs?.count) && ready.programs.count > 0 && ready.programs.ready === ready.programs.count),
      'incomplete actual backend asset or pipeline readiness');
    const surface = settings.diagnosticSurface ?? 'coat';
    require(instance.meshes.every(mesh => mesh.materials.every(material => surface === 'wireframe' ?
      (!mesh.visible || (material.variant.kind === 'diagnostic-wireframe' && material.wireframe === true)) :
      material.variant.kind !== 'diagnostic-wireframe' && (surface === 'coat' || material.variant.kind !== 'fur'))),
      'wrong material variant for requested diagnostic surface');
    require(witness.surface === surface && (surface === 'coat' ?
      witness.coat && instance.shell && Number.isInteger(witness.coat.shellLayers) && witness.coat.shellLayers >= 0 &&
        instance.shell.visible === (witness.coat.shellLayers > 0) &&
        ['fur-derivative', 'lod'].includes(instance.shell.base?.kind) && Number.isInteger(instance.shell.base.index) &&
        instance.shell.base.index >= 0 && instance.shell.materials?.length === 1 &&
        materialWitness(instance.shell.materials[0]) && instance.shell.materials[0].variant.kind === 'fur' && instance.shell.materials[0].variant.part === 'shell' :
      witness.coat === null && instance.shell === null), 'wrong actual coat/surface binding');
    const coatVariants = [...instance.meshes, ...(instance.shell ? [instance.shell] : [])]
      .flatMap(mesh => mesh.materials).map(material => material.variant).filter(variant => variant.kind === 'fur');
    require(coatVariants.every(variant => furWitness(variant, backend)), 'invalid procedural strand or shader provenance');
    require(surface !== 'coat' || (coatVariants.length > 0 && coatVariants.every(variant =>
      JSON.stringify(variant.strandTexture) === JSON.stringify(coatVariants[0].strandTexture))),
      'inconsistent procedural coat texture');
    const rigIdentity = verifyRigProvenance(instance, frame.animation, item.tick, surface);
    return { id: item.id, tick: item.tick, pngSha256: item.sha256, requestedBackend: backend,
      actualBackend: graphics.backend, context: frame.context, startup: graphics.startup,
      renderer, threeRevision: identity.threeRevision, adapter, device: identity.device ?? null,
      environment, groomingReport: frame.drawn.hair ?? null, quality: frame.drawn.quality,
      bearInstance: witness, rigIdentity, lodIdentity: 'observed-source-geometry-membership', materialVariantIdentity: 'authorized-source-or-presentation-variant', textureVariantIdentity: 'decoded-source-pixel-digests-and-live-slot-identity',
      furPipelineIdentity: 'procedural-volume-digest-and-registered-shader-configuration',
      sceneAssetIdentity: 'decoded-attached-source-geometry-and-backend-readiness' };
  });
  const servedBuild = verifyServedBuild(evidence.servedBuild, build);
  // Cross-bind the independent inventories rather than trust two matching
  // digest strings or allow a ledger to omit a loaded resource.
  require(build.files.length === bundled.size && hashJson(orderedFiles(build.files)) === build.digest,
    'static build inventory digest mismatch');
  const runtimeFiles = orderedFiles(session.files);
  require(hashJson(runtimeFiles) === session.digest && Array.isArray(evidence.assets?.files) &&
    evidence.assets.count === runtimeFiles.length &&
    JSON.stringify(orderedFiles(evidence.assets.files)) === JSON.stringify(runtimeFiles),
    'runtime asset ledger digest or file set mismatch');
  const servedModels = servedBuild.responses.filter(row => modelPaths.includes(row.path));
  require(servedModels.length === runtimeFiles.length && new Set(servedModels.map(row => row.path)).size === runtimeFiles.length &&
    JSON.stringify(orderedFiles(servedModels)) === JSON.stringify(runtimeFiles),
    'served and decoded model response ledgers disagree');
  const scenePlan = { ids: [...policy.expectedSceneIds], sha256: hashJson(policy.expectedSceneIds) };
  return { schemaVersion: 7, status: 'verified-crossbound-scene-asset-provenance', servedBuild, scenePlan,
    runtimeAssetInventorySha256: session.digest, rigExtension: { schemaVersion: 1, status: 'required-per-frame' }, checkout: evidence.checkout,
    buildInventorySha256: build.digest, stageReceiptSha256: evidence.stageManifestSha256,
    model: { ...model, observedGlbSha256: loaded.get(bear + '.glb').sha256,
      observedLevelsSha256: loaded.get(bear + '.levels').sha256, observation: 'decoded-buffer-and-live-instance-matched' },
    browser: evidence.browser, userAgent: evidence.userAgent, frames,
    limitations: ['Decoded CPU source-image hashes are collected once and matched by live texture/image identity; procedural strand volume bytes are hashed once with shader callback/node-slot identity and pipeline configuration. No in-place pixel mutation detection, GPU storage hash, full shader graph or compiled shader binary identity, or pixel visibility claim.',
      'HTTP response bodies were matched before delivery; this does not attest individual JavaScript execution paths, inline blob contents or GPU execution.',
      'Scene asset roots and source geometry membership are observed; readiness is completed native presentation or WebGL texture-init/program readiness, not GPU storage or per-object rasterization.',
      'Synthetic frame clock and software rendering do not qualify physical hardware performance.',
      'Scene roster is compared with the independently planned course and near-berg decoration; rig identity checks source bone/skin/track references, bind matrices and mixer state, not in-place track mutation, deformation accuracy or GPU skinning.',
      'No independent visual acceptance or production authority.'] };
}
