/** VPT-01C case registry. IDs are immutable across catalogue versions.
 * Perspective/daylight previews are NOT PB-12 neutral anatomical evidence. */
import { EXTENDED_DIAGNOSTIC_VIEWS, type DiagnosticView } from '../src/camera/diagnostic-view';

import type { DiagnosticSurface } from '../src/camera/diagnostic-presentation';

export const ANATOMY_CATALOGUE_VERSION = 3;
export const ANATOMY_SEED = 20261227;
export const ANATOMY_VIEWPORT = { width: 1920, height: 1080 } as const;
export type NamedView = DiagnosticView;
export type AnatomyCase = Readonly<{
  id: string; region: string; tick: 0; hud: boolean;
  kind: 'gameplay' | 'diagnostic-preview' | 'diagnostic-reference' | 'neutral-required';
  view?: NamedView; profile: 'steady' | 'wide'; blockedBy?: string;
  diagnosticLight?: 'neutral'; diagnosticSurface?: DiagnosticSurface;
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
export type AnatomyProfile = 'slice' | 'preview' | 'extended' | 'reference' | 'geometry' | 'wireframe' | 'full';
export function selectAnatomyCases(profile: string, requestedId?: string): readonly AnatomyCase[] {
  if (!['slice', 'preview', 'extended', 'reference', 'geometry', 'wireframe', 'full'].includes(profile)) throw Error('Unknown anatomy profile: ' + profile);
  const selected = profile === 'full' ? ANATOMY_CASES :
    profile === 'reference' ? ANATOMY_CASES.filter(c => c.kind === 'diagnostic-reference' && c.diagnosticSurface === 'coat') :
    profile === 'geometry' ? ANATOMY_CASES.filter(c => c.diagnosticSurface === 'geometry') :
    profile === 'wireframe' ? ANATOMY_CASES.filter(c => c.diagnosticSurface === 'wireframe') :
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
    ? 'Requested wireframe requires explicit WebGL 2; no substitute' : undefined);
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
