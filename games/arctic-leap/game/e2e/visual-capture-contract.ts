import { requireSupportedCapture } from './capture-eligibility';
import type { GraphicsBackend } from '../src/rendering/graphics';
import { isLight, type LightName } from '../src/rendering/light-names';
import { QUALITY, isQuality, type QualityName } from '../src/rendering/quality';
import { isCameraProfile, type CameraProfile } from '../src/camera/profiles';
import { MAX_REPLAY_TICKS } from './replay-contract';
import { isDiagnosticView, type DiagnosticView } from '../src/camera/diagnostic-view';
import { diagnosticPresentation, type DiagnosticLight, type DiagnosticSurface, type DiagnosticPose, type DiagnosticEnvironment } from '../src/camera/diagnostic-presentation';

export const CAPTURE_PROTOCOL = 1;
export interface CaptureSettings {
  seed: number;
  backend: GraphicsBackend;
  quality: QualityName;
  light: LightName;
  camera: CameraProfile;
  diagnosticView?: DiagnosticView;
  diagnosticLight?: DiagnosticLight;
  diagnosticSurface?: DiagnosticSurface;
  diagnosticPose?: DiagnosticPose;
  diagnosticEnvironment?: DiagnosticEnvironment;
  diagnosticCameraBatch?: true;
  diagnosticCameraSequence?: true;
  diagnosticPreviewBatch?: true;
  viewport: { width: number; height: number };
  dpr: number;
  model: { stage: 'legacy-approved' | 'DEV' | 'TST'; revision: string; sha256: string; selectionCommit?: string };
}
export interface CaptureCase {
  id: string;
  tick: number;
  hud: boolean;
  diagnosticView?: DiagnosticView;
}

export function validateCapturePlan(settings: CaptureSettings, cases: readonly CaptureCase[]) {
  requireSupportedCapture(settings);
  if (!Number.isSafeInteger(settings.seed) || settings.seed <= 0 ||
      !['webgpu', 'webgl2'].includes(settings.backend) ||
      !isQuality(settings.quality) || !Object.hasOwn(QUALITY, settings.quality) || !isLight(settings.light) || !isCameraProfile(settings.camera))
    throw new Error('Invalid capture settings');
  if (!['legacy-approved', 'DEV', 'TST'].includes(settings.model.stage))
    throw new Error('Unsupported model stage: ' + settings.model.stage);
  if (settings.model.stage === 'legacy-approved' ? settings.model.selectionCommit !== undefined :
      !/^[0-9a-f]{40}$/.test(settings.model.selectionCommit ?? ''))
    throw new Error('Explicit immutable staged selection commit required (legacy has none)');
  if (![settings.model.revision, settings.model.sha256].every(value => /^[0-9a-f]{64}$/.test(value)))
    throw new Error('Explicit immutable model revision and SHA-256 required');
  const { width, height } = settings.viewport, { dpr } = settings;
  if (![width, height].every(v => Number.isSafeInteger(v) && v >= 1) ||
      !Number.isFinite(dpr) || dpr < 1 || dpr > QUALITY[settings.quality].density ||
      ![width * dpr, height * dpr].every(Number.isSafeInteger) ||
      width * height * dpr * dpr > 3840 * 2160)
    throw new Error('Invalid or unsupported capture viewport/DPR');
  if (settings.diagnosticView !== undefined && !isDiagnosticView(settings.diagnosticView)) throw Error('Invalid diagnostic view');
  diagnosticPresentation(settings.diagnosticView, settings.diagnosticLight, settings.diagnosticSurface, settings.backend, settings.diagnosticPose, settings.diagnosticEnvironment, settings.diagnosticCameraBatch, settings.diagnosticCameraSequence, settings.diagnosticPreviewBatch);
  if (settings.diagnosticPreviewBatch && (settings.light !== 'daylight' || settings.camera !== 'steady')) throw Error('Preview batching requires daylight steady capture');
  if (settings.diagnosticView && cases.some(item => item.hud)) throw Error('Diagnostic captures must be HUD-free');
  if (!cases.length || cases.length > 64) throw new Error('Invalid capture case count');
  const ids = new Set<string>();
  for (const item of cases) {
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(item.id) || ids.has(item.id) ||
        !Number.isInteger(item.tick) || item.tick < 0 || item.tick > MAX_REPLAY_TICKS ||
        typeof item.hud !== 'boolean') throw new Error('Invalid or duplicate capture case: ' + item.id);
    if (settings.diagnosticPreviewBatch ? (item.tick !== 0 || !['left', 'face'].includes(item.diagnosticView ?? '')) :
        settings.diagnosticCameraBatch ? (!settings.diagnosticCameraSequence && item.tick !== 0) || !isDiagnosticView(item.diagnosticView) : item.diagnosticView !== undefined)
      throw Error('Per-case camera requires explicit spawn-only camera batch or checkpoint sequence');
    ids.add(item.id);
  }
  const ordered = [...cases].sort((a, b) => a.tick - b.tick || (a.id < b.id ? -1 : 1));
  if (settings.diagnosticCameraBatch && (ordered[0]!.diagnosticView !== settings.diagnosticView || ordered.length > 16))
    throw Error('Camera batch requires matching first view and at most 16 cases');
  if (settings.diagnosticPreviewBatch && (ordered[0]!.diagnosticView !== settings.diagnosticView || ordered.length > 3))
    throw Error('Preview batch requires matching first view and at most three cases');
  if (settings.diagnosticCameraSequence && ordered.at(-1)!.tick > 240)
    throw Error('Camera sequence exceeds 240-tick qualification budget');
  return ordered;
}

export function verifyPng(bytes: Uint8Array, width: number, height: number) {
  if (bytes.byteLength < 33) throw new Error('Incomplete capture PNG');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452)
    throw new Error('Invalid capture PNG header');
  if (header.getUint32(16) !== width || header.getUint32(20) !== height)
    throw new Error('Capture PNG does not match requested device pixels');
}

/** Validate the requested identity and independently resolved Factory receipt.
 * This non-release receipt does not establish artistic acceptance. */
export function requireStagedCaptureManifest(manifest: unknown, resolved: unknown, model: CaptureSettings['model'],
  checkout: string, files: readonly { path: string; sha256: string }[]) {
  if (model.stage !== 'DEV' && model.stage !== 'TST') throw Error('Explicit staged model required');
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) ||
      !resolved || typeof resolved !== 'object') throw Error('Missing staged build receipt');
  const actual = manifest as Record<string, unknown>, expected = resolved as Record<string, unknown>;
  if (actual.schemaVersion !== 1 || actual.stage !== model.stage || actual.releaseEligible !== false ||
      actual.qualification !== 'UNVERIFIED' || actual.selectionCommit !== model.selectionCommit ||
      actual.revision !== model.revision || actual.gameCheckoutCommit !== checkout ||
      actual.recordedGameCommit !== expected.recordedGameCommit ||
      (model.stage === 'TST' && actual.recordedGameCommit !== checkout) ||
      (model.stage === 'DEV' && actual.recordedGameCommit !== null))
    throw Error('Staged build identity or qualification mismatch');
  for (const key of ['schemaVersion', 'stage', 'releaseEligible', 'qualification', 'selectionCommit', 'revision', 'gameCheckoutCommit'])
    if (actual[key] !== expected[key]) throw Error('Factory selection mismatch: ' + key);
  const assets = actual.assets as Record<string, unknown>, reference = expected.assets as Record<string, unknown>;
  if (!assets || typeof assets !== 'object' || !reference || typeof reference !== 'object' ||
      Object.keys(assets).length !== files.length || Object.keys(reference).length !== files.length ||
      new Set(files.map(file => file.path)).size !== files.length ||
      assets['models/polar-bear-cub.glb'] !== model.sha256 ||
      files.some(file => !Object.hasOwn(assets, file.path) || !Object.hasOwn(reference, file.path) ||
        assets[file.path] !== file.sha256 || reference[file.path] !== file.sha256))
    throw Error('Staged build asset inventory mismatch');
  return actual;
}
