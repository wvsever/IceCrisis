import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_VIEWS, EXTENDED_DIAGNOSTIC_VIEWS, FEATURE_DIAGNOSTIC_VIEWS } from '../src/camera/diagnostic-view';
import { ANATOMY_CASES, ANATOMY_VIEWPORT, selectAnatomyCases, requireAnatomyCamera, anatomyBlocker, requireAnatomyPresentation, requireAnatomyPose, requireAnatomyIsolation, planAnatomyBatch, requireAnatomyBatch } from '../e2e/bear-anatomy-catalogue';

describe('VPT-01C anatomical case registry', () => {
  it('uses stable unique path-safe IDs, fixed checkpoint and explicit HUD', () => {
    const ids = ANATOMY_CASES.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(id => /^[a-z0-9][a-z0-9-]{0,79}$/.test(id))).toBe(true);
    expect(ANATOMY_CASES.every(c => c.tick === 0 && c.hud === (c.kind === 'gameplay'))).toBe(true);
    expect(ANATOMY_VIEWPORT).toEqual({ width: 1920, height: 1080 });
  });
  it('keeps bounded slice and preview separate from the required neutral matrix', () => {
    expect(selectAnatomyCases('slice').map(c => c.id)).toEqual(['pb-preview-left', 'pb-preview-face', 'pb-gameplay-steady']);
    expect(selectAnatomyCases('preview')).toHaveLength(13);
    expect(selectAnatomyCases('full')).toBe(ANATOMY_CASES);
    expect(selectAnatomyCases('extended')).toHaveLength(16);
    expect(selectAnatomyCases('extended').map(c => c.view)).toEqual([...EXTENDED_DIAGNOSTIC_VIEWS]);
    expect(ANATOMY_CASES.filter(c => c.kind === 'diagnostic-preview').map(c => c.view)).toEqual(DIAGNOSTIC_VIEWS.filter(view => !FEATURE_DIAGNOSTIC_VIEWS.some(feature => feature === view)));
    expect(selectAnatomyCases('full')).toHaveLength(161);
    expect(selectAnatomyCases('isolated-detail-geometry')).toHaveLength(7);
    expect(selectAnatomyCases('isolated-features')).toHaveLength(10);
    expect(selectAnatomyCases('isolated-features-geometry')).toHaveLength(10);
    expect(selectAnatomyCases('isolated')).toHaveLength(11);
    expect(selectAnatomyCases('isolated-geometry')).toHaveLength(4);
    expect(selectAnatomyCases('isolated-topology')).toHaveLength(2);
    expect(selectAnatomyCases('features').map(c => c.view)).toEqual([...FEATURE_DIAGNOSTIC_VIEWS]);
    expect(selectAnatomyCases('features').every(c => c.diagnosticLight === 'neutral' && c.diagnosticSurface === 'coat')).toBe(true);
    expect(selectAnatomyCases('metrics')).toHaveLength(4);
    expect(selectAnatomyCases('skeleton')).toHaveLength(4);
    expect(selectAnatomyCases('reference')).toHaveLength(17);
    expect(selectAnatomyCases('geometry')).toHaveLength(3);
    expect(selectAnatomyCases('wireframe')).toHaveLength(1);
    expect(ANATOMY_CASES.filter(c => c.kind === 'neutral-required')).toHaveLength(49);
    expect(() => selectAnatomyCases('preview', 'pb-preview-rear-left-quarter')).toThrow('not in selected');
    expect(ANATOMY_CASES.filter(c => c.kind === 'neutral-required').every(c => !!c.blockedBy)).toBe(true);
    expect(() => selectAnatomyCases('preview', 'pb-neutral-wireframe')).toThrow('not in selected');
    expect(() => selectAnatomyCases('unknown')).toThrow('Unknown');
    expect(selectAnatomyCases('preview', 'pb-preview-face')).toHaveLength(1);
  });
  it('rejects gameplay substituted for named diagnostic views, missing target and wrong tick', () => {
    const item = selectAnatomyCases('preview', 'pb-preview-face')[0]!;
    const pose = { position: [1, 2, 3], quaternion: [0, 0, 0, 1], fov: 40, aspect: 16/9 };
    const camera = { tick: 0, resolved: pose, diagnostic: {
      view: 'face', landmark: 'head', targetProjection: { inFrustum: true } } };
    expect(() => requireAnatomyCamera(item, camera)).not.toThrow();
    expect(() => requireAnatomyCamera(item, { tick: 0, resolved: pose })).toThrow('not presented');
    expect(() => requireAnatomyCamera(item, { ...camera, tick: 2 })).toThrow('transform');
    expect(() => requireAnatomyCamera(item, { ...camera, diagnostic: { ...camera.diagnostic, view: 'rear' } })).toThrow('not presented');
    expect(() => requireAnatomyCamera(item, { ...camera, diagnostic: { ...camera.diagnostic, targetProjection: { inFrustum: false } } })).toThrow('not presented');
    expect(() => requireAnatomyCamera(item, { ...camera, resolved: { ...pose, fov: 60 } })).toThrow('not presented');
    expect(() => requireAnatomyCamera(selectAnatomyCases('full', 'pb-neutral-wireframe')[0]!, camera)).toThrow('Unsupported');
    expect(() => requireAnatomyCamera(selectAnatomyCases('slice', 'pb-gameplay-steady')[0]!, camera)).toThrow('Unexpected');
  });
});

describe('VPT-01C reference presentation profiles', () => {
  const coat = selectAnatomyCases('reference', 'pb-reference-coat-left')[0]!;
  const geometry = selectAnatomyCases('geometry', 'pb-reference-geometry-left')[0]!;
  const wire = selectAnatomyCases('wireframe')[0]!;
  const evidence = { light: { profile: 'vpt-neutral-v1' }, shellLayers: 0, furLocks: 0, hiddenLocks: 1,
    meshes: [{ vertices: 100, triangles: 80, wireframe: false }] };
  const frame = (presentation: unknown) => ({ diagnostic: { presentation } });
  it('pairs geometry and wireframe with identical named coat views and explicit backend', () => {
    for (const item of [...selectAnatomyCases('geometry'), wire]) {
      const match = selectAnatomyCases('reference').find(c => c.view === item.view);
      expect(match).toMatchObject({ tick: item.tick, hud: item.hud, profile: item.profile, diagnosticLight: item.diagnosticLight });
    }
    expect(anatomyBlocker(wire, 'webgpu')).toContain('WebGL 2');
    expect(anatomyBlocker(wire, 'webgl2')).toBeUndefined();
    expect(anatomyBlocker(geometry, 'webgpu')).toBeUndefined();
    expect(anatomyBlocker(selectAnatomyCases('full', 'pb-neutral-wireframe')[0]!, 'webgl2')).toBeTruthy();
  });
  it('rejects missing receipts, wrong lighting, wrong surface, surviving fur, empty meshes and incomplete wireframe', () => {
    const bare = { ...evidence, surface: 'geometry' };
    expect(() => requireAnatomyPresentation(geometry, frame(bare))).not.toThrow();
    expect(() => requireAnatomyPresentation(coat, frame({ ...evidence, surface: 'coat', shellLayers: 8, furLocks: 1, hiddenLocks: 0 }))).not.toThrow();
    expect(() => requireAnatomyPresentation(wire, frame({ ...evidence, surface: 'wireframe', meshes: [{ vertices: 100, triangles: 80, wireframe: true }] }))).not.toThrow();
    expect(() => requireAnatomyPresentation(geometry, null)).toThrow('presentation');
    expect(() => requireAnatomyPresentation(geometry, frame({ ...bare, light: { profile: 'daylight' } }))).toThrow('presentation');
    expect(() => requireAnatomyPresentation(geometry, frame({ ...bare, surface: 'coat' }))).toThrow('presentation');
    expect(() => requireAnatomyPresentation(geometry, frame({ ...bare, furLocks: 1 }))).toThrow('fur visibility');
    expect(() => requireAnatomyPresentation(geometry, frame({ ...bare, shellLayers: 1 }))).toThrow('fur visibility');
    expect(() => requireAnatomyPresentation(geometry, frame({ ...bare, meshes: [] }))).toThrow('presentation');
    expect(() => requireAnatomyPresentation(wire, frame({ ...evidence, surface: 'wireframe' }))).toThrow('wireframe');
  });
});

describe('VPT-01C matched actual pose diagnostics', () => {
  const metrics = selectAnatomyCases('metrics', 'pb-reference-metrics-left')[0]!;
  const skeleton = selectAnatomyCases('skeleton', 'pb-reference-skeleton-left')[0]!;
  const joints = ['root', 'a', 'b', 'c', 'd'].map((name, i, all) => ({
    name, parent: i ? all[i-1]! : null, world: [0,i,0], local: [0,1,0],
    rotation: [0,0,0,1], projection: { depth: 2, ndc: [0,0,0], inFrustum: true },
  }));
  const evidence = { mode: 'metrics', overlaySegments: 0, joints,
    limbs: ['fore-L','fore-R','hind-L','hind-R'].map(id => ({
      id, jointNames: ['a','b','c','d'], upperMetres: 1, lowerMetres: 1, flexionDegrees: 20, pawDegrees: 90 })),
    clips: [{ name: 'idle', time: 0, duration: 1, weight: 1 }],
    pawContacts: ['pawL','pawR','footL','footR'].map(joint => ({
      joint, supported: false, shade: 0, x: null, z: null, soleY: null, supportY: null, clearanceMetres: null })),
  };
  const frame = (pose: unknown) => ({ diagnostic: { pose } });
  it('keeps matched camera/light/geometry pairs and backend requirements explicit', () => {
    for (const item of selectAnatomyCases('skeleton')) {
      const match = selectAnatomyCases('metrics').find(c => c.view === item.view);
      expect(match).toMatchObject({ tick: item.tick, hud: item.hud, profile: item.profile,
        diagnosticLight: item.diagnosticLight, diagnosticSurface: item.diagnosticSurface });
      expect(anatomyBlocker(item, 'webgpu')).toContain('skeleton overlay');
      expect(anatomyBlocker(item, 'webgl2')).toBeUndefined();
      expect(anatomyBlocker(match!, 'webgpu')).toBeUndefined();
    }
  });
  it('rejects missing diagnostics, wrong mode, overlay mismatch and incomplete or invalid records', () => {
    expect(() => requireAnatomyPose(metrics, frame(evidence))).not.toThrow();
    expect(() => requireAnatomyPose(skeleton, frame({ ...evidence, mode: 'skeleton', overlaySegments: 4 }))).not.toThrow();
    expect(() => requireAnatomyPose(metrics, null)).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(skeleton, frame(evidence))).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(skeleton, frame({ ...evidence, mode: 'skeleton', overlaySegments: 3 }))).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(metrics, frame({ ...evidence, overlaySegments: 4 }))).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(metrics, frame({ ...evidence, joints: [] }))).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(metrics, frame({ ...evidence, joints: [...joints, joints[0]] }))).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(metrics, frame({ ...evidence, limbs: evidence.limbs.slice(1) }))).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(metrics, frame({ ...evidence, clips: [] }))).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(metrics, frame({ ...evidence, pawContacts: evidence.pawContacts.slice(1) }))).toThrow('pose diagnostic');
    expect(() => requireAnatomyPose(selectAnatomyCases('geometry')[0]!, frame(evidence))).toThrow('Unexpected');
  });
});

describe('VPT-01C isolated neutral background', () => {
  const coat = selectAnatomyCases('isolated', 'pb-isolated-coat-left')[0]!;
  const skeleton = selectAnatomyCases('isolated-topology', 'pb-isolated-skeleton-left')[0]!;
  const evidence = { mode: 'isolated', fogDisabled: true, environmentLightingRetained: true,
    visibleBearRoot: true, visibleOverlay: false, hiddenRootCount: 6, backgroundLinearRGB: [0.18, 0.18, 0.18] };
  const frame = (isolation: unknown) => ({ diagnostic: { isolation } });
  it('uses matched coat/bare views, fixed lighting and explicit topology backend', () => {
    for (const item of selectAnatomyCases('isolated-geometry')) {
      const match = selectAnatomyCases('isolated').find(c => c.view === item.view);
      expect(match).toMatchObject({ tick: item.tick, hud: item.hud, profile: item.profile,
        diagnosticLight: item.diagnosticLight, diagnosticEnvironment: 'isolated' });
      expect(anatomyBlocker(item, 'webgpu')).toBeUndefined();
    }
    for (const item of selectAnatomyCases('isolated-topology')) {
      expect(item.view).toBe('left');
      expect(anatomyBlocker(item, 'webgpu')).toContain('WebGL 2');
      expect(anatomyBlocker(item, 'webgl2')).toBeUndefined();
    }
  });
  it('rejects ordinary scene, wrong background, fog, hidden bear, absent overlay and unexpected isolation', () => {
    expect(() => requireAnatomyIsolation(coat, frame(evidence))).not.toThrow();
    expect(() => requireAnatomyIsolation(skeleton, frame({ ...evidence, visibleOverlay: true }))).not.toThrow();
    expect(() => requireAnatomyIsolation(coat, null)).toThrow('isolated');
    expect(() => requireAnatomyIsolation(coat, frame({ ...evidence, backgroundLinearRGB: [0.18, 0.18, 0.2] }))).toThrow('isolated');
    expect(() => requireAnatomyIsolation(coat, frame({ ...evidence, fogDisabled: false }))).toThrow('isolated');
    expect(() => requireAnatomyIsolation(coat, frame({ ...evidence, environmentLightingRetained: false }))).toThrow('isolated');
    expect(() => requireAnatomyIsolation(coat, frame({ ...evidence, hiddenRootCount: 0 }))).toThrow('isolated');
    expect(() => requireAnatomyIsolation(coat, frame({ ...evidence, visibleBearRoot: false }))).toThrow('isolated');
    expect(() => requireAnatomyIsolation(skeleton, frame(evidence))).toThrow('isolated');
    expect(() => requireAnatomyIsolation(selectAnatomyCases('reference')[0]!, frame(evidence))).toThrow('Unexpected');
  });
});

describe('VPT-01C experimental camera reuse', () => {
  const selected = selectAnatomyCases('isolated-geometry');
  const plan = planAnatomyBatch('isolated-geometry', selected, '1')!;
  const settings = { seed: 20261227, backend: 'webgl2' as const, quality: 'low' as const, light: 'daylight' as const,
    camera: 'steady' as const, viewport: { width: 1920, height: 1080 }, dpr: 1,
    model: { stage: 'legacy-approved' as const, revision: 'a'.repeat(64), sha256: 'b'.repeat(64) },
    diagnosticView: plan.firstView, diagnosticLight: 'neutral' as const, diagnosticSurface: 'geometry' as const,
    diagnosticEnvironment: 'isolated' as const, diagnosticCameraBatch: true as const };
  const make = () => ({ settings: { ...settings },
    cameraBatch: { schema: 1, contexts: 1, cameraRedraws: 3, startupMs: 42, captureMs: 10 },
    captures: plan.items.map(item => ({
      id: item.id, tick: 0, hud: false, diagnosticView: item.view,
      file: item.id + '.png', sha256: 'c'.repeat(64), stateSha256: 'd'.repeat(64),
      frame: { camera: { tick: 0, resolved: { position: [1,2,3], quaternion: [0,0,0,1], fov: 40, aspect: 16/9 },
        diagnostic: { view: item.view, landmark: 'root-centre-proxy', targetProjection: { inFrustum: true },
          presentation: { surface: 'geometry', light: { profile: 'vpt-neutral-v1' }, shellLayers: 0, furLocks: 0,
            hiddenLocks: 1, meshes: [{ vertices: 100, triangles: 80, wireframe: false }] },
          isolation: { mode: 'isolated', fogDisabled: true, environmentLightingRetained: true,
            visibleBearRoot: true, visibleOverlay: false, hiddenRootCount: 6, backgroundLinearRGB: [0.18,0.18,0.18] },
        } } },
    })) });
  it('requires explicit compatible full profile and canonical order', () => {
    expect(planAnatomyBatch('isolated-geometry', selected, undefined)).toBeUndefined();
    expect(planAnatomyBatch('isolated-geometry', selected, '0')).toBeUndefined();
    expect(plan.items.map(item => item.view)).toEqual(['front', 'left', 'rear', 'right']);
    expect(plan.firstView).toBe('front');
    expect(plan.cases.every(item => item.tick === 0 && !item.hud && !!item.diagnosticView)).toBe(true);
    expect(() => planAnatomyBatch('isolated-topology', selectAnatomyCases('isolated-topology'), '1')).toThrow('complete isolated');
    expect(() => planAnatomyBatch('isolated-geometry', selected.slice(0,1), '1')).toThrow('complete isolated');
    expect(() => planAnatomyBatch('isolated-geometry', [...selected.slice(0,3), selected[0]!], '1')).toThrow();
    expect(() => planAnatomyBatch('isolated-geometry', selected, 'yes')).toThrow('0 or 1');
  });
  it('rejects invalid ledger, missing or substituted cases, altered state and wrong presentation', () => {
    expect(() => requireAnatomyBatch(plan, make())).not.toThrow();
    const wrongContext = make(); wrongContext.cameraBatch.contexts = 2;
    expect(() => requireAnatomyBatch(plan, wrongContext)).toThrow('ledger');
    const missing = make(); missing.captures.pop();
    expect(() => requireAnatomyBatch(plan, missing)).toThrow('ledger');
    const wrongView = make(); wrongView.captures[1]!.diagnosticView = 'right';
    expect(() => requireAnatomyBatch(plan, wrongView)).toThrow('Unexpected case');
    const wrongFile = make(); wrongFile.captures[1]!.file = wrongFile.captures[0]!.file;
    expect(() => requireAnatomyBatch(plan, wrongFile)).toThrow('Unexpected case');
    const changed = make(); changed.captures[1]!.stateSha256 = 'e'.repeat(64);
    expect(() => requireAnatomyBatch(plan, changed)).toThrow('frozen state');
    const wrongSurface = make(); wrongSurface.captures[1]!.frame.camera.diagnostic.presentation.surface = 'coat';
    expect(() => requireAnatomyBatch(plan, wrongSurface)).toThrow('reference presentation');
  });
});

describe('VPT-01C experimental coat camera reuse', () => {
  const selected = selectAnatomyCases('isolated');
  const plan = planAnatomyBatch('isolated', selected, '1')!;
  const make = () => ({
    settings: { seed: 20261227, backend: 'webgpu' as const, quality: 'low' as const, light: 'daylight' as const,
      camera: 'steady' as const, viewport: { width: 1920, height: 1080 }, dpr: 1,
      model: { stage: 'legacy-approved' as const, revision: 'a'.repeat(64), sha256: 'b'.repeat(64) },
      diagnosticView: plan.firstView, diagnosticLight: 'neutral' as const, diagnosticSurface: 'coat' as const,
      diagnosticEnvironment: 'isolated' as const, diagnosticCameraBatch: true as const },
    cameraBatch: { schema: 1, contexts: 1, cameraRedraws: 10, startupMs: 42, captureMs: 10 },
    captures: plan.items.map(item => ({
      id: item.id, tick: 0, hud: false, diagnosticView: item.view, file: item.id + '.png',
      sha256: 'c'.repeat(64), stateSha256: 'd'.repeat(64),
      frame: { camera: { tick: 0, resolved: { position: [1,2,3], quaternion: [0,0,0,1], fov: 40, aspect: 16/9 },
        diagnostic: { view: item.view, landmark: 'rig-proxy', targetProjection: { inFrustum: true },
          presentation: { surface: 'coat', light: { profile: 'vpt-neutral-v1' }, shellLayers: 4, furLocks: 1, hiddenLocks: 0,
            meshes: [{ vertices: 100, triangles: 80, wireframe: false }],
            coatInputs: { layers: 4, pipeline: 'webgpu-tsl', wet: 0, wetLine: 0, snow: 0, coatSnow: 0,
              bounce: 0.1, lap: 0, ground: [1,1,1], sea: [0,0,0] } },
          isolation: { mode: 'isolated', fogDisabled: true, environmentLightingRetained: true,
            visibleBearRoot: true, visibleOverlay: false, hiddenRootCount: 6, backgroundLinearRGB: [0.18,0.18,0.18] },
        } } },
    })),
  });
  it('plans all eleven existing coat views without mixing modes', () => {
    expect(plan.surface).toBe('coat');
    expect(plan.items).toHaveLength(11);
    expect(plan.items.map(c => c.id)).toEqual([...selected.map(c => c.id)].sort());
    expect(plan.firstView).toBe('front');
    expect(planAnatomyBatch('isolated', selected, undefined)).toBeUndefined();
    expect(() => planAnatomyBatch('isolated', selected.slice(0,1), '1')).toThrow('complete isolated');
    expect(() => planAnatomyBatch('isolated', [...selected.slice(0,10), selectAnatomyCases('isolated-geometry')[0]!], '1')).toThrow();
  });
  it('requires fixed coat inputs, positive matching layers and actual backend pipeline', () => {
    expect(() => requireAnatomyBatch(plan, make())).not.toThrow();
    const wrongPipeline = make(); wrongPipeline.captures[1]!.frame.camera.diagnostic.presentation.coatInputs.pipeline = 'webgl2-glsl';
    expect(() => requireAnatomyBatch(plan, wrongPipeline)).toThrow('fixed batch coat inputs');
    const changed = make(); changed.captures[1]!.frame.camera.diagnostic.presentation.coatInputs.wet = 0.2;
    expect(() => requireAnatomyBatch(plan, changed)).toThrow('Changed frozen batch coat inputs');
    const changedLayers = make(); changedLayers.captures[1]!.frame.camera.diagnostic.presentation.coatInputs.layers = 5;
    expect(() => requireAnatomyBatch(plan, changedLayers)).toThrow('fixed batch coat inputs');
    const missing = make(); Reflect.deleteProperty(missing.captures[1]!.frame.camera.diagnostic.presentation, 'coatInputs');
    expect(() => requireAnatomyBatch(plan, missing)).toThrow('fixed batch coat inputs');
    const gl = make();
    const glResult = { ...gl, settings: { ...gl.settings, backend: 'webgl2' as const } };
    for (const c of glResult.captures) c.frame.camera.diagnostic.presentation.coatInputs.pipeline = 'webgl2-glsl';
    expect(() => requireAnatomyBatch(plan, glResult)).not.toThrow();
  });
});

describe('VPT-01C matched isolated feature and bare detail profiles', () => {
  it('preserves earlier profiles and matches coat/bare cameras without changing the original IDs', () => {
    const coat = [...selectAnatomyCases('isolated'), ...selectAnatomyCases('isolated-features')];
    const bare = [...selectAnatomyCases('isolated-geometry'), ...selectAnatomyCases('isolated-detail-geometry'),
      ...selectAnatomyCases('isolated-features-geometry')];
    expect(coat).toHaveLength(21);
    expect(bare).toHaveLength(21);
    expect(new Set(coat.map(c => c.view)).size).toBe(21);
    for (const item of bare) {
      const match = coat.find(c => c.view === item.view)!;
      expect(match).toBeDefined();
      expect(match).toMatchObject({ tick: item.tick, hud: item.hud, profile: item.profile,
        diagnosticLight: item.diagnosticLight, diagnosticEnvironment: 'isolated' });
      expect(item.id).toBe('pb-isolated-geometry-' + item.view);
      expect(match.id).toBe('pb-isolated-coat-' + item.view);
      for (const backend of ['webgpu', 'webgl2'] as const) {
        expect(anatomyBlocker(item, backend)).toBeUndefined();
        expect(anatomyBlocker(match, backend)).toBeUndefined();
      }
    }
    expect(selectAnatomyCases('isolated-detail-geometry').map(c => c.view)).toEqual([
      'head-front', 'head-left', 'head-right', 'front-left-paw', 'front-right-paw', 'rear-left-paw', 'rear-right-paw']);
    expect(selectAnatomyCases('isolated-features').map(c => c.view)).toEqual([...FEATURE_DIAGNOSTIC_VIEWS]);
    expect(selectAnatomyCases('isolated-features-geometry').map(c => c.view)).toEqual([...FEATURE_DIAGNOSTIC_VIEWS]);
    expect(() => selectAnatomyCases('isolated-geometry', 'pb-isolated-geometry-rear-left-paw')).toThrow('not in selected');
  });
  it('permits explicit homogeneous batches but rejects mixed or incomplete new profiles', () => {
    for (const profile of ['isolated-detail-geometry', 'isolated-features', 'isolated-features-geometry'] as const) {
      const items = selectAnatomyCases(profile);
      const plan = planAnatomyBatch(profile, items, '1')!;
      expect(plan.surface).toBe(profile === 'isolated-features' ? 'coat' : 'geometry');
      expect(plan.items.map(c => c.id)).toEqual([...items.map(c => c.id)].sort());
      expect(planAnatomyBatch(profile, items, undefined)).toBeUndefined();
      expect(() => planAnatomyBatch(profile, items.slice(1), '1')).toThrow('complete isolated');
      expect(() => planAnatomyBatch(profile, [...items.slice(1), selectAnatomyCases('isolated')[0]!], '1')).toThrow();
    }
  });
});
