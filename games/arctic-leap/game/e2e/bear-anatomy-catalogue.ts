/** VPT-01C case registry. IDs are immutable across catalogue versions.
 * Perspective/daylight previews are NOT PB-12 neutral anatomical evidence. */
import { EXTENDED_DIAGNOSTIC_VIEWS, FEATURE_DIAGNOSTIC_VIEWS, type DiagnosticView } from '../src/camera/diagnostic-view';

import type { DiagnosticSurface, DiagnosticPose, DiagnosticEnvironment } from '../src/camera/diagnostic-presentation';

import type { BearPoseFrame } from '../src/rendering/diagnostic-bear-pose';

import { ISOLATED_BACKGROUND } from '../src/rendering/diagnostic-isolation';
import type { DiagnosticIsolationFrame } from '../src/rendering/diagnostic-isolation';

import type { CaptureCase, CaptureSettings } from './visual-capture-contract';

export const ANATOMY_CATALOGUE_VERSION = 9;
export const ANATOMY_SEED = 20261227;
export const ANATOMY_VIEWPORT = { width: 1920, height: 1080 } as const;
export type NamedView = DiagnosticView;
export type AnatomyCase = Readonly<{
  id: string; region: string; tick: 0; hud: boolean;
  kind: 'gameplay' | 'diagnostic-preview' | 'diagnostic-reference' | 'neutral-required';
  view?: NamedView; profile: 'steady' | 'wide'; blockedBy?: string;
  diagnosticLight?: 'neutral'; diagnosticSurface?: DiagnosticSurface; diagnosticPose?: DiagnosticPose;
  diagnosticEnvironment?: DiagnosticEnvironment;
  requiredBackend?: 'webgl2';
}>;
const preview = (view: NamedView, region: string): AnatomyCase => ({
  id: 'pb-preview-' + view, region, tick: 0, hud: false, kind: 'diagnostic-preview',
  view, profile: 'steady',
});
const neutral = (id: string, region: string, blockedBy: string): AnatomyCase => ({
  id: 'pb-neutral-' + id, region, tick: 0, hud: false, kind: 'neutral-required',
  profile: 'steady', blockedBy,
});
const neutralStage = 'Fixed orthographic neutral-light presentation and verified common physical framing required';
const detail = neutralStage + '; dedicated anatomical landmark/framing required';
const extendedRegions: Record<typeof EXTENDED_DIAGNOSTIC_VIEWS[number], string> = {
  'front-right-quarter': 'whole body front right three-quarter',
  'rear-left-quarter': 'whole body rear left three-quarter',
  'rear-right-quarter': 'whole body rear right three-quarter',
  'elevated-rear': 'whole body elevated rear',
  'head-front': 'head front',
  'head-left': 'head left profile',
  'head-right': 'head right profile',
  'neck-shoulder-left': 'left neck and shoulder',
  'neck-shoulder-right': 'right neck and shoulder',
  'torso-left': 'left torso and flank',
  'torso-right': 'right torso and flank',
  'hindquarters': 'hindquarters',
  'forelimb-left': 'left forelimb',
  'forelimb-right': 'right forelimb',
  'hindlimb-left': 'left hindlimb',
  'hindlimb-right': 'right hindlimb',
};
const extendedCases = EXTENDED_DIAGNOSTIC_VIEWS.map(view => preview(view, extendedRegions[view]));
const extendedIds = new Set(extendedCases.map(item => item.id));
const reference = (surface: DiagnosticSurface, view: NamedView): AnatomyCase => ({
  id: 'pb-reference-' + surface + '-' + view,
  region: surface + ' / ' + view, tick: 0, hud: false, kind: 'diagnostic-reference',
  view, profile: 'steady', diagnosticLight: 'neutral', diagnosticSurface: surface,
  ...(surface === 'wireframe' ? { requiredBackend: 'webgl2' as const } : {}),
});
const referenceViews: readonly NamedView[] = [
  'front', 'rear', 'left', 'right', 'three-quarter', 'front-right-quarter',
  'rear-left-quarter', 'rear-right-quarter', 'elevated', 'elevated-rear',
  'head-front', 'head-left', 'head-right',
  'front-left-paw', 'front-right-paw', 'rear-left-paw', 'rear-right-paw',
];
const referenceCases = [
  ...referenceViews.map(view => reference('coat', view)),
  ...(['front', 'rear', 'left'] as const).map(view => reference('geometry', view)),
  reference('wireframe', 'left'),
];
const poseViews = ['front', 'rear', 'left', 'right'] as const;
const poseCases = (['metrics', 'skeleton'] as const).flatMap(mode => poseViews.map(view => ({
  ...reference('geometry', view),
  id: 'pb-reference-' + mode + '-' + view,
  region: mode + ' / ' + view,
  diagnosticPose: mode,
  ...(mode === 'skeleton' ? { requiredBackend: 'webgl2' as const } : {}),
} satisfies AnatomyCase)));
const featureCases = FEATURE_DIAGNOSTIC_VIEWS.map(view => ({
  ...reference('coat', view),
  id: 'pb-reference-feature-' + view,
  region: view.startsWith('ear') ? 'ear base and pinna region' :
    view.includes('toes-claws') ? 'aggregate toe and claw region' : 'eye centre and lid region',
} satisfies AnatomyCase));
const featureIds = new Set(featureCases.map(item => item.id));
const isolated = (surface: DiagnosticSurface, view: NamedView, pose?: DiagnosticPose): AnatomyCase => ({
  ...reference(surface, view),
  id: 'pb-isolated-' + (pose ?? surface) + '-' + view,
  region: 'isolated ' + (pose ?? surface) + ' / ' + view,
  diagnosticEnvironment: 'isolated',
  ...(pose ? { diagnosticPose: pose } : {}),
  ...(pose === 'skeleton' ? { requiredBackend: 'webgl2' as const } : {}),
});
const isolatedCoatViews = ['front', 'rear', 'left', 'right', 'head-front', 'head-left', 'head-right',
  'front-left-paw', 'front-right-paw', 'rear-left-paw', 'rear-right-paw'] as const;
const isolatedCases = [
  ...isolatedCoatViews.map(view => isolated('coat', view)),
  ...poseViews.map(view => isolated('geometry', view)),
  isolated('wireframe', 'left'), isolated('geometry', 'left', 'skeleton'),
];
// Keep v6–v8 whole-body profiles immutable. Additional close-ups have separate
// bounded routes so a targeted review cannot silently expand its original set.
const isolatedDetailGeometry = isolatedCoatViews.slice(4).map(view => isolated('geometry', view));
const isolatedFeatureCoat = FEATURE_DIAGNOSTIC_VIEWS.map(view => isolated('coat', view));
const isolatedFeatureGeometry = FEATURE_DIAGNOSTIC_VIEWS.map(view => isolated('geometry', view));
const isolatedDetailIds = new Set(isolatedDetailGeometry.map(item => item.id));
const isolatedFeatureCoatIds = new Set(isolatedFeatureCoat.map(item => item.id));
const isolatedFeatureGeometryIds = new Set(isolatedFeatureGeometry.map(item => item.id));
export const ANATOMY_CASES: readonly AnatomyCase[] = Object.freeze(([
  preview('front', 'full body'), preview('rear', 'full body'),
  preview('left', 'full body'), preview('right', 'full body'),
  preview('three-quarter', 'full body front three-quarter'), preview('elevated', 'full body elevated'),
  preview('face', 'head and face'), preview('front-left-paw', 'left forepaw'),
  preview('front-right-paw', 'right forepaw'), preview('rear-left-paw', 'left hindpaw'),
  preview('rear-right-paw', 'right hindpaw'),
  { id: 'pb-gameplay-steady', region: 'gameplay readability', tick: 0, hud: true, kind: 'gameplay', profile: 'steady' },
  { id: 'pb-gameplay-wide', region: 'gameplay context', tick: 0, hud: true, kind: 'gameplay', profile: 'wide' },
  ...extendedCases,
  ...referenceCases,
  ...poseCases,
  ...featureCases,
  ...isolatedCases,
  ...isolatedDetailGeometry,
  ...isolatedFeatureCoat,
  ...isolatedFeatureGeometry,
  ...['front', 'rear', 'left', 'right', 'front-left-quarter', 'front-right-quarter',
    'rear-left-quarter', 'rear-right-quarter', 'elevated-front', 'elevated-rear', 'full-body'].map(
    id => neutral(id, 'whole bear including all paws where visible', neutralStage + '; verified neutral idle pose required')),
  ...['head-front', 'head-left', 'head-right', 'eye-left', 'eye-right', 'eyelids-left', 'eyelids-right',
    'muzzle', 'nose', 'ear-left', 'ear-right', 'neck-shoulder-left', 'neck-shoulder-right',
    'torso-left', 'torso-right', 'hindquarters', 'forelimb-left', 'forelimb-right',
    'hindlimb-left', 'hindlimb-right', 'forepaw-left', 'forepaw-right', 'hindpaw-left',
    'hindpaw-right', 'fore-toes-claws-left', 'fore-toes-claws-right', 'hind-toes-claws-left',
    'hind-toes-claws-right', 'fur-face', 'fur-neck', 'fur-shoulder', 'fur-flank', 'fur-paw'].map(
    id => neutral(id, id, detail)),
  neutral('fur-off-front', 'bare geometry', neutralStage + '; actual fur geometry hidden, not just shading'),
  neutral('fur-off-left', 'bare geometry', neutralStage + '; actual fur geometry hidden, not just shading'),
  neutral('fur-off-rear', 'bare geometry', neutralStage + '; actual fur geometry hidden, not just shading'),
  neutral('wireframe', 'topology', neutralStage + '; non-destructive actual mesh wireframe'),
  neutral('skeleton', 'rig', neutralStage + '; non-destructive actual skeleton overlay'),
] satisfies AnatomyCase[]).map(item => Object.freeze(item)));
export type AnatomyProfile = 'slice' | 'preview' | 'extended' | 'reference' | 'geometry' | 'wireframe' | 'metrics' | 'skeleton' | 'features' | 'isolated' | 'isolated-geometry' | 'isolated-topology' | 'isolated-detail-geometry' | 'isolated-features' | 'isolated-features-geometry' | 'full';
export function selectAnatomyCases(profile: string, requestedId?: string): readonly AnatomyCase[] {
  if (!['slice', 'preview', 'extended', 'reference', 'geometry', 'wireframe', 'metrics', 'skeleton', 'features', 'isolated', 'isolated-geometry', 'isolated-topology', 'isolated-detail-geometry', 'isolated-features', 'isolated-features-geometry', 'full'].includes(profile)) throw Error('Unknown anatomy profile: ' + profile);
  const selected = profile === 'full' ? ANATOMY_CASES :
    profile === 'isolated-detail-geometry' ? ANATOMY_CASES.filter(c => isolatedDetailIds.has(c.id)) :
    profile === 'isolated-features' ? ANATOMY_CASES.filter(c => isolatedFeatureCoatIds.has(c.id)) :
    profile === 'isolated-features-geometry' ? ANATOMY_CASES.filter(c => isolatedFeatureGeometryIds.has(c.id)) :
    profile === 'isolated' ? ANATOMY_CASES.filter(c => c.diagnosticEnvironment === 'isolated' && c.diagnosticSurface === 'coat' && !isolatedFeatureCoatIds.has(c.id)) :
    profile === 'isolated-geometry' ? ANATOMY_CASES.filter(c => c.diagnosticEnvironment === 'isolated' && c.diagnosticSurface === 'geometry' && !c.diagnosticPose && !isolatedDetailIds.has(c.id) && !isolatedFeatureGeometryIds.has(c.id)) :
    profile === 'isolated-topology' ? ANATOMY_CASES.filter(c => c.diagnosticEnvironment === 'isolated' && c.requiredBackend === 'webgl2') :
    profile === 'features' ? ANATOMY_CASES.filter(c => featureIds.has(c.id)) :
    profile === 'reference' ? ANATOMY_CASES.filter(c => c.kind === 'diagnostic-reference' && c.diagnosticSurface === 'coat' && !featureIds.has(c.id) && !c.diagnosticEnvironment) :
    profile === 'metrics' || profile === 'skeleton' ? ANATOMY_CASES.filter(c => c.diagnosticPose === profile && !c.diagnosticEnvironment) :
    profile === 'geometry' ? ANATOMY_CASES.filter(c => c.diagnosticSurface === 'geometry' && !c.diagnosticPose && !c.diagnosticEnvironment) :
    profile === 'wireframe' ? ANATOMY_CASES.filter(c => c.diagnosticSurface === 'wireframe' && !c.diagnosticEnvironment) :
    profile === 'extended' ? ANATOMY_CASES.filter(c => extendedIds.has(c.id)) :
    profile === 'preview' ? ANATOMY_CASES.filter(c => (c.kind === 'gameplay' || c.kind === 'diagnostic-preview') && !extendedIds.has(c.id)) :
    ANATOMY_CASES.filter(c => ['pb-preview-left', 'pb-preview-face', 'pb-gameplay-steady'].includes(c.id));
  if (requestedId === undefined) return selected;
  const found = selected.find(c => c.id === requestedId);
  if (!found) throw Error('Case not in selected anatomy profile: ' + requestedId);
  return [found];
}
/** The shared engine must supply a presented diagnostic receipt. Never label an
 * ordinary gameplay screenshot as an anatomical camera. VPT-01B owns the shared engine. */
export function requireAnatomyCamera(item: AnatomyCase, frame: unknown) {
  if (item.blockedBy) throw Error('Unsupported: ' + item.blockedBy);
  if (!frame || typeof frame !== 'object') throw Error('Missing camera receipt');
  const camera = frame as { tick?: number; diagnostic?: { view?: string; targetProjection?: { inFrustum?: boolean }; landmark?: string };
    resolved?: { position?: number[]; quaternion?: number[]; fov?: number; aspect?: number } };
  const pose = camera.resolved;
  if (camera.tick !== item.tick || !pose || pose.position?.length !== 3 || pose.quaternion?.length !== 4 ||
      ![...pose.position, ...pose.quaternion, pose.fov, pose.aspect].every(Number.isFinite))
    throw Error('Missing valid presented camera transform');
  if (item.view) {
    if (camera.diagnostic?.view !== item.view || !camera.diagnostic.landmark ||
        camera.diagnostic.targetProjection?.inFrustum !== true || pose.fov !== 40)
      throw Error('Requested named diagnostic camera was not presented: ' + item.id);
  } else if (camera.diagnostic !== undefined) throw Error('Unexpected diagnostic gameplay camera');
}

/** A plan is unsupported rather than silently switching backend or surface. */
export function anatomyBlocker(item: AnatomyCase, backend: 'webgpu' | 'webgl2'): string | undefined {
  return item.blockedBy ?? (item.requiredBackend && item.requiredBackend !== backend
    ? 'Requested ' + (item.diagnosticPose === 'skeleton' ? 'skeleton overlay' : 'wireframe') + ' requires explicit WebGL 2; no substitute' : undefined);
}

/** Check the independently observed runtime presentation, not merely the requested
 * URL parameters. This is a CPU receipt check, not pixel or mesh visibility proof. */
export function requireAnatomyPresentation(item: AnatomyCase, frame: unknown) {
  if (item.kind !== 'diagnostic-reference') return;
  const presentation = (frame as { diagnostic?: { presentation?: {
    surface?: unknown; light?: { profile?: unknown }; shellLayers?: unknown; furLocks?: unknown;
    hiddenLocks?: unknown; meshes?: { vertices?: number; triangles?: number; wireframe?: boolean }[];
  } } } | null)?.diagnostic?.presentation;
  if (!presentation || presentation.surface !== item.diagnosticSurface ||
      presentation.light?.profile !== 'vpt-neutral-v1' ||
      !Array.isArray(presentation.meshes) || !presentation.meshes.length ||
      presentation.meshes.some(mesh => !Number.isSafeInteger(mesh.vertices) || !(Number(mesh.vertices) > 0) ||
        !Number.isFinite(mesh.triangles) || !(Number(mesh.triangles) > 0)) ||
      !Number.isSafeInteger(presentation.shellLayers) || !Number.isSafeInteger(presentation.furLocks) ||
      !Number.isSafeInteger(presentation.hiddenLocks) ||
      Number(presentation.furLocks) < 0 || Number(presentation.hiddenLocks) < 0)
    throw Error('Missing or mismatched reference presentation: ' + item.id);
  if (item.diagnosticSurface === 'coat' ? Number(presentation.shellLayers) <= 0 || presentation.hiddenLocks !== 0 :
      presentation.shellLayers !== 0 || presentation.furLocks !== 0)
    throw Error('Unexpected fur visibility receipt: ' + item.id);
  if (item.diagnosticSurface === 'wireframe' && presentation.meshes.some(mesh => mesh.wireframe !== true))
    throw Error('Incomplete wireframe receipt: ' + item.id);
}

/** Validate the observed skin-bound pose record; no anatomical pass thresholds.
 * A metrics frame must have no overlay; skeleton must report every hierarchy edge.
 * Contact values are shading/sole proxies, not ground-force measurements. */
export function requireAnatomyPose(item: AnatomyCase, frame: unknown) {
  const pose = (frame as { diagnostic?: { pose?: BearPoseFrame } } | null)?.diagnostic?.pose;
  if (!item.diagnosticPose) {
    if (pose !== undefined) throw Error('Unexpected pose diagnostic');
    return;
  }
  const fail = () => { throw Error('Incomplete or mismatched pose diagnostic: ' + item.id); };
  const finite = (values: unknown[], length: number) => values.length === length && values.every(Number.isFinite);
  const vector = (value: unknown, length: number) => Array.isArray(value) && finite(value, length);
  if (!pose || pose.mode !== item.diagnosticPose || !Array.isArray(pose.joints) ||
      !pose.joints.length || pose.joints.length > 256 || !Array.isArray(pose.limbs) ||
      pose.limbs.length !== 4 || !Array.isArray(pose.clips) || !pose.clips.length ||
      !Array.isArray(pose.pawContacts) || pose.pawContacts.length !== 4) return fail();
  const names = new Set(pose.joints.map(joint => joint.name));
  if (names.size !== pose.joints.length || pose.joints.some(joint =>
      typeof joint.name !== 'string' || !joint.name ||
      (joint.parent !== null && (!names.has(joint.parent) || joint.parent === joint.name)) ||
      !vector(joint.world, 3) || !vector(joint.local, 3) || !vector(joint.rotation, 4) ||
      !joint.projection || typeof joint.projection.inFrustum !== 'boolean' ||
      !Number.isFinite(joint.projection.depth) ||
      (joint.projection.ndc !== null && !vector(joint.projection.ndc, 3)) ||
      (joint.projection.inFrustum && joint.projection.ndc === null))) return fail();
  const edges = pose.joints.filter(joint => joint.parent !== null).length;
  if (!edges || pose.overlaySegments !== (item.diagnosticPose === 'skeleton' ? edges : 0)) return fail();
  const ids = new Set(pose.limbs.map(limb => limb.id));
  if (!['fore-L', 'fore-R', 'hind-L', 'hind-R'].every(id => ids.has(id)) ||
      pose.limbs.some(limb => !Array.isArray(limb.jointNames) || limb.jointNames.length !== 4 ||
        new Set(limb.jointNames).size !== 4 || limb.jointNames.some(name => !names.has(name)) ||
        !finite([limb.upperMetres, limb.lowerMetres, limb.flexionDegrees, limb.pawDegrees], 4) ||
        limb.upperMetres <= 0 || limb.lowerMetres <= 0)) return fail();
  if (pose.clips.some(clip => typeof clip.name !== 'string' || !clip.name ||
      !finite([clip.time, clip.duration, clip.weight], 3)) ||
      new Set(pose.pawContacts.map(paw => paw.joint)).size !== 4 ||
      pose.pawContacts.some(paw => typeof paw.joint !== 'string' || !paw.joint ||
        typeof paw.supported !== 'boolean' || !Number.isFinite(paw.shade) ||
        [paw.x, paw.z, paw.soleY, paw.supportY, paw.clearanceMetres].some(value =>
          value !== null && !Number.isFinite(value)))) return fail();
}

/** Verify the observed isolated scene, not merely a requested background.
 * The engine separately verifies zero mirror draw calls/triangles. */
export function requireAnatomyIsolation(item: AnatomyCase, frame: unknown) {
  const isolation = (frame as { diagnostic?: { isolation?: DiagnosticIsolationFrame } } | null)?.diagnostic?.isolation;
  if (!item.diagnosticEnvironment) {
    if (isolation !== undefined) throw Error('Unexpected isolated diagnostic scene');
    return;
  }
  if (!isolation || isolation.mode !== item.diagnosticEnvironment ||
      isolation.fogDisabled !== true || isolation.environmentLightingRetained !== true ||
      isolation.visibleBearRoot !== true || isolation.visibleOverlay !== (item.diagnosticPose === 'skeleton') ||
      !Number.isSafeInteger(isolation.hiddenRootCount) || isolation.hiddenRootCount <= 0 ||
      !Array.isArray(isolation.backgroundLinearRGB) || isolation.backgroundLinearRGB.length !== 3 ||
      isolation.backgroundLinearRGB.some(value => value !== ISOLATED_BACKGROUND))
    throw Error('Missing or inconsistent isolated anatomical scene: ' + item.id);
}

/** Camera-only reuse is experimental and explicitly selected. Never group
 * cases merely because they share a view or stage; the current engine only
 * supports isolated neutral geometry or coat at spawn, without pose diagnostics. */
export function planAnatomyBatch(profile: string, selected: readonly AnatomyCase[], optIn: string | undefined) {
  if (optIn === undefined || optIn === '0') return undefined;
  if (optIn !== '1') throw Error('VPT_ANATOMY_CAMERA_BATCH must be 0 or 1');
  if (profile !== 'isolated-geometry' && profile !== 'isolated' && profile !== 'isolated-detail-geometry' &&
      profile !== 'isolated-features' && profile !== 'isolated-features-geometry')
    throw Error('Camera batching requires a complete isolated coat or geometry profile');
  const surface = profile === 'isolated' || profile === 'isolated-features' ? 'coat' : 'geometry';
  const expected = selectAnatomyCases(profile);
  if (selected.length !== expected.length ||
      selected.length < 2 || selected.length > 16 ||
      new Set(selected.map(item => item.id)).size !== selected.length ||
      new Set(selected.map(item => item.view)).size !== selected.length ||
      selected.some(item => !expected.some(spec => spec === item) || item.blockedBy || item.requiredBackend ||
        item.tick !== 0 || item.hud || !item.view || item.profile !== 'steady' ||
        item.diagnosticLight !== 'neutral' || item.diagnosticSurface !== surface ||
        item.diagnosticEnvironment !== 'isolated' || item.diagnosticPose !== undefined))
    throw Error('Camera batching requires the complete isolated profile without a targeted case');
  const items = [...selected].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const cases: CaptureCase[] = items.map(item => ({ id: item.id, tick: item.tick, hud: item.hud, diagnosticView: item.view! }));
  return { items, cases, surface, firstView: items[0]!.view!, directory: 'camera-batch' } as const;
}

type AnatomyBatchPlan = NonNullable<ReturnType<typeof planAnatomyBatch>>;
type AnatomyBatchResult = {
  settings: CaptureSettings;
  cameraBatch?: { schema: number; contexts: number; cameraRedraws: number; startupMs: number; captureMs: number };
  captures: readonly { id: string; tick: number; hud: boolean; diagnosticView?: DiagnosticView;
    file: string; sha256: string; stateSha256: string; frame: { camera: unknown } }[];
};
/** A batch is atomic at the catalogue boundary: no entries become captured
 * until every case and the shared engine ledger have been checked. */
export function requireAnatomyBatch(plan: AnatomyBatchPlan, result: AnatomyBatchResult) {
  const ledger = result.cameraBatch, settings = result.settings;
  if (!ledger || ledger.schema !== 1 || ledger.contexts !== 1 || ledger.cameraRedraws !== plan.items.length - 1 ||
      ![ledger.startupMs, ledger.captureMs].every(value => Number.isFinite(value) && value >= 0) ||
      settings.diagnosticCameraBatch !== true || settings.diagnosticCameraSequence !== undefined || settings.diagnosticView !== plan.firstView ||
      settings.diagnosticLight !== 'neutral' || settings.diagnosticSurface !== plan.surface ||
      settings.diagnosticEnvironment !== 'isolated' || settings.diagnosticPose !== undefined || settings.camera !== 'steady' ||
      result.captures.length !== plan.items.length)
    throw Error('Incomplete or inconsistent anatomy camera batch ledger');
  const stateHash = result.captures[0]?.stateSha256;
  if (!stateHash || !/^[0-9a-f]{64}$/.test(stateHash)) throw Error('Missing frozen anatomy batch state identity');
  let frozenCoat: string | undefined;
  for (const [i, item] of plan.items.entries()) {
    const capture = result.captures[i]!;
    if (capture.id !== item.id || capture.tick !== item.tick || capture.hud !== item.hud ||
        capture.diagnosticView !== item.view || capture.file !== item.id + '.png' ||
        !/^[0-9a-f]{64}$/.test(capture.sha256) || capture.stateSha256 !== stateHash)
      throw Error('Unexpected case, PNG or frozen state in anatomy camera batch: ' + item.id);
    requireAnatomyCamera(item, capture.frame.camera);
    requireAnatomyPresentation(item, capture.frame.camera);
    requireAnatomyPose(item, capture.frame.camera);
    requireAnatomyIsolation(item, capture.frame.camera);
    if (plan.surface === 'coat') {
      const presentation = (capture.frame.camera as { diagnostic?: { presentation?: {
        shellLayers?: number; coatInputs?: { layers: number; pipeline: string; wet: number; wetLine: number;
          snow: number; coatSnow: number; bounce: number; lap: number; ground: number[]; sea: number[] };
      } } }).diagnostic?.presentation;
      const inputs = presentation?.coatInputs;
      if (!inputs || !Number.isSafeInteger(inputs.layers) || inputs.layers <= 0 ||
          inputs.layers !== presentation?.shellLayers ||
          inputs.pipeline !== (settings.backend === 'webgpu' ? 'webgpu-tsl' : 'webgl2-glsl') ||
          !Array.isArray(inputs.ground) || !Array.isArray(inputs.sea) ||
          inputs.ground.length === 0 || inputs.sea.length === 0 ||
          ![inputs.wet, inputs.wetLine, inputs.snow, inputs.coatSnow, inputs.bounce, inputs.lap,
            ...inputs.ground, ...inputs.sea].every(Number.isFinite))
        throw Error('Missing or inconsistent fixed batch coat inputs: ' + item.id);
      // Compare only explicitly bound invariants; property order is irrelevant.
      const current = JSON.stringify([inputs.layers, inputs.pipeline, inputs.wet, inputs.wetLine,
        inputs.snow, inputs.coatSnow, inputs.bounce, inputs.lap, inputs.ground, inputs.sea]);
      if (frozenCoat !== undefined && current !== frozenCoat)
        throw Error('Changed frozen batch coat inputs: ' + item.id);
      frozenCoat = current;
    }
  }
  return ledger;
}
