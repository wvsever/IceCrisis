import { describe, expect, it } from 'vitest';
import { UnsupportedCaptureError } from '../e2e/capture-eligibility';
import { validateCapturePlan, verifyPng, requireStagedCaptureManifest, type CaptureSettings } from '../e2e/visual-capture-contract';

const settings: CaptureSettings = { seed: 20261227, backend: 'webgl2', quality: 'low', light: 'daylight',
  camera: 'steady', viewport: { width: 1920, height: 1080 }, dpr: 1,
  model: { stage: 'legacy-approved', revision: 'a'.repeat(64), sha256: 'b'.repeat(64) } };
const spawn = { id: 'spawn', tick: 0, hud: true };

describe('visual capture plan', () => {
  it('orders cases by tick then stable ID without mutating caller', () => {
    const cases = [{ id: 'later', tick: 4, hud: false }, { id: 'z', tick: 0, hud: true }, spawn];
    expect(validateCapturePlan(settings, cases).map(c => c.id)).toEqual(['spawn', 'z', 'later']);
    expect(cases[0]!.id).toBe('later');
  });
  it('fails unsupported stage, missing digest, duplicate ID and path traversal', () => {
    expect(() => validateCapturePlan({ ...settings, model: { ...settings.model, stage: 'TST' } }, [spawn])).toThrow('selection commit');
    expect(() => validateCapturePlan({ ...settings, model: { ...settings.model, sha256: '' } }, [spawn])).toThrow('SHA-256');
    expect(() => validateCapturePlan(settings, [spawn, spawn])).toThrow('duplicate');
    expect(() => validateCapturePlan(settings, [{ ...spawn, id: '../outside' }])).toThrow('Invalid');
  });
  it('rejects invalid checkpoint and capped render resolution', () => {
    expect(() => validateCapturePlan(settings, [{ ...spawn, tick: -1 }])).toThrow('Invalid');
    expect(() => validateCapturePlan({ ...settings, dpr: 2 }, [spawn])).toThrow('viewport');
  });
  it('checks original PNG signature, IHDR and device-pixel dimensions', () => {
    const bytes = new Uint8Array(33), header = new DataView(bytes.buffer);
    for (const [offset, value] of [[0, 0x89504e47], [4, 0x0d0a1a0a], [8, 13], [12, 0x49484452], [16, 1920], [20, 1080]])
      header.setUint32(offset!, value!);
    expect(() => verifyPng(bytes, 1920, 1080)).not.toThrow();
    expect(() => verifyPng(bytes, 640, 360)).toThrow('device pixels');
    expect(() => verifyPng(new Uint8Array(33), 1920, 1080)).toThrow('header');
  });
});

describe('staged capture identity', () => {
  const head = 'c'.repeat(40), selection = 'd'.repeat(40);
  const model = { ...settings.model, stage: 'TST' as const, selectionCommit: selection };
  const files = [{ path: 'models/polar-bear-cub.glb', sha256: model.sha256 },
    { path: 'models/polar-bear-cub.levels', sha256: 'e'.repeat(64) }];
  const receipt = { schemaVersion: 1, stage: 'TST', releaseEligible: false, qualification: 'UNVERIFIED',
    selectionCommit: selection, revision: model.revision, gameCheckoutCommit: head, recordedGameCommit: head,
    assets: Object.fromEntries(files.map(file => [file.path, file.sha256])) };
  it('accepts explicit staged selection only with exact independent receipt', () => {
    expect(validateCapturePlan({ ...settings, model }, [spawn])).toEqual([spawn]);
    expect(requireStagedCaptureManifest(receipt, receipt, model, head, files)).toEqual(receipt);
  });
  it('rejects legacy substitution, wrong stage, wrong recorded game, wrong selection, release and altered bytes', () => {
    for (const invalid of [{ ...receipt, stage: 'LEGACY' }, { ...receipt, stage: 'DEV' },
      { ...receipt, recordedGameCommit: selection }, { ...receipt, selectionCommit: head },
      { ...receipt, revision: '0'.repeat(64) }, { ...receipt, releaseEligible: true },
      { ...receipt, assets: { ...receipt.assets, 'models/polar-bear-cub.levels': '0'.repeat(64) } },
      { ...receipt, assets: { ...receipt.assets, extra: '0'.repeat(64) } }])
      expect(() => requireStagedCaptureManifest(invalid, receipt, model, head, files)).toThrow();
    expect(() => requireStagedCaptureManifest(receipt, { ...receipt, assets: {} }, model, head, files)).toThrow();
    expect(() => validateCapturePlan({ ...settings, quality: 'constructor' as CaptureSettings['quality'] }, [spawn])).toThrow('Invalid');
  });
});

describe('diagnostic capture plan', () => {
  it('requires a named view and HUD-free capture', () => {
    const diagnostic = { ...settings, diagnosticView: 'front' as const };
    expect(() => validateCapturePlan(diagnostic, [spawn])).toThrow('HUD-free');
    expect(validateCapturePlan(diagnostic, [{ ...spawn, hud: false }])).toHaveLength(1);
    expect(() => validateCapturePlan({ ...diagnostic, diagnosticView: 'invalid' as typeof diagnostic.diagnosticView }, [{ ...spawn, hud: false }])).toThrow('Invalid diagnostic');
  });
});

describe('diagnostic presentation', () => {
  it('requires an authorized diagnostic view and explicit WebGL 2 for wireframe', () => {
    const cases = [{ ...spawn, hud: false }];
    expect(() => validateCapturePlan({ ...settings, diagnosticLight: 'neutral' }, cases)).toThrow('authorized view');
    const diagnostic = { ...settings, diagnosticView: 'front' as const, diagnosticLight: 'neutral' as const,
      diagnosticSurface: 'wireframe' as const };
    expect(validateCapturePlan(diagnostic, cases)).toHaveLength(1);
    expect(() => validateCapturePlan({ ...diagnostic, backend: 'webgpu' }, cases)).toThrow('WebGL 2');
  });
});

describe('pose capture plan', () => {
  it('requires a diagnostic view and restricts skeleton overlay to WebGL 2', () => {
    const cases = [{ ...spawn, hud: false }];
    expect(() => validateCapturePlan({ ...settings, diagnosticPose: 'metrics' }, cases)).toThrow('authorized view');
    const diagnostic = { ...settings, diagnosticView: 'front' as const, diagnosticPose: 'skeleton' as const };
    expect(validateCapturePlan(diagnostic, cases)).toHaveLength(1);
    expect(() => validateCapturePlan({ ...diagnostic, backend: 'webgpu' }, cases)).toThrow('WebGL 2');
    expect(validateCapturePlan({ ...diagnostic, backend: 'webgpu', diagnosticPose: 'metrics' }, cases)).toHaveLength(1);
  });
});

describe('isolated capture plan', () => {
  it('requires an authorized view, neutral reference lighting and hidden HUD', () => {
    const cases = [{ ...spawn, hud: false }];
    expect(() => validateCapturePlan({ ...settings, diagnosticEnvironment: 'isolated' }, cases)).toThrow('authorized view');
    const isolated = { ...settings, diagnosticView: 'left' as const, diagnosticEnvironment: 'isolated' as const };
    expect(() => validateCapturePlan(isolated, cases)).toThrow('neutral reference');
    expect(validateCapturePlan({ ...isolated, diagnosticLight: 'neutral' }, cases)).toHaveLength(1);
    expect(validateCapturePlan({ ...isolated, diagnosticLight: 'neutral', backend: 'webgpu' }, cases)).toHaveLength(1);
    expect(() => validateCapturePlan({ ...isolated, diagnosticLight: 'neutral' }, [spawn])).toThrow('HUD-free');
  });
});

describe('frozen camera batch plan', () => {
  const batch = { ...settings, diagnosticView: 'front' as const, diagnosticLight: 'neutral' as const,
    diagnosticSurface: 'geometry' as const, diagnosticEnvironment: 'isolated' as const, diagnosticCameraBatch: true as const };
  const cases = [{id:'a',tick:0,hud:false,diagnosticView:'front' as const},{id:'b',tick:0,hud:false,diagnosticView:'rear' as const}];
  it('accepts only compatible isolated geometry or coat spawn cases', () => {
    expect(validateCapturePlan(batch,cases)).toEqual(cases);
    expect(() => validateCapturePlan({...batch,diagnosticCameraBatch:undefined},cases)).toThrow('Per-case camera');
    expect(() => validateCapturePlan(batch,[cases[0]!,{...cases[1]!,tick:1}])).toThrow('spawn-only');
    expect(validateCapturePlan({...batch,diagnosticSurface:'coat'},cases)).toEqual(cases);
    expect(validateCapturePlan({...batch,diagnosticSurface:'coat',backend:'webgpu'},cases)).toEqual(cases);
    expect(() => validateCapturePlan({...batch,diagnosticSurface:'wireframe'},cases)).toThrow('requires isolated');
    expect(() => validateCapturePlan({...batch,diagnosticSurface:undefined},cases)).toThrow('requires isolated');
    expect(validateCapturePlan({...batch,diagnosticPose:'metrics'},cases)).toEqual(cases);
    expect(validateCapturePlan({...batch,diagnosticPose:'metrics',backend:'webgpu'},cases)).toEqual(cases);
    expect(validateCapturePlan({...batch,diagnosticPose:'skeleton',backend:'webgl2'},cases)).toEqual(cases);
    expect(() => validateCapturePlan({...batch,diagnosticPose:'skeleton',backend:'webgpu'},cases)).toThrow('WebGL 2');
    expect(() => validateCapturePlan({...batch,diagnosticView:'rear'},cases)).toThrow('matching first');
  });
});

describe('unsupported capture classification', () => {
  it('distinguishes known unsupported combinations from malformed settings', () => {
    const diagnostic = { ...settings, diagnosticView: 'front' as const, backend: 'webgpu' as const };
    const cases = [{ ...spawn, hud: false }];
    for (const [plan, reason] of [
      [{ ...diagnostic, diagnosticSurface: 'wireframe' }, 'wireframe-requires-webgl2'],
      [{ ...diagnostic, diagnosticPose: 'skeleton' }, 'skeleton-requires-webgl2'],
    ] as const) {
      try { validateCapturePlan(plan, cases); throw Error('Accepted unsupported plan'); }
      catch (error) { expect(error).toBeInstanceOf(UnsupportedCaptureError); expect(error).toMatchObject({ code: reason }); }
    }
    expect(() => validateCapturePlan({ ...settings, seed: -1 }, [spawn])).not.toThrow(UnsupportedCaptureError);
    expect(() => validateCapturePlan({ ...settings, seed: -1 }, [spawn])).toThrow('Invalid');
  });
});

describe('multi-checkpoint camera sequence', () => {
  const batch = { ...settings, diagnosticView:'front' as const, diagnosticLight:'neutral' as const,
    diagnosticSurface:'coat' as const, diagnosticEnvironment:'isolated' as const, diagnosticCameraBatch:true as const };
  const cases = [{id:'a',tick:0,hud:false,diagnosticView:'front' as const},
    {id:'b',tick:1,hud:false,diagnosticView:'face' as const},
    {id:'c',tick:1,hud:false,diagnosticView:'front' as const}];
  it('requires explicit sequence authorization and bounded ordered checkpoints', () => {
    const sequence = {...batch,diagnosticCameraSequence:true as const};
    expect(validateCapturePlan(sequence,[cases[2]!,cases[0]!,cases[1]!])).toEqual(cases);
    expect(() => validateCapturePlan(batch,cases)).toThrow('spawn-only');
    expect(() => validateCapturePlan({...sequence,diagnosticCameraBatch:undefined},cases)).toThrow('requires explicit camera batch');
    expect(() => validateCapturePlan(sequence,[cases[0]!,{...cases[1]!,tick:241}])).toThrow('240-tick');
    expect(() => validateCapturePlan(sequence,[cases[0]!,{...cases[1]!,hud:true}])).toThrow('HUD-free');
  });
});

describe('ordinary daylight preview reuse', () => {
  const preview: CaptureSettings = {...settings, diagnosticView:'left', diagnosticPreviewBatch:true};
  const cases = [
    {id:'preview-0',tick:0,hud:false,diagnosticView:'left' as const},
    {id:'preview-1',tick:0,hud:false,diagnosticView:'face' as const},
    {id:'preview-2',tick:0,hud:false,diagnosticView:'left' as const},
  ];
  it('accepts the bounded daylight return-view sequence without isolated detail settings', () => {
    expect(validateCapturePlan(preview,cases)).toEqual(cases);
    expect(validateCapturePlan({...preview,backend:'webgpu'},cases)).toEqual(cases);
  });
  it('rejects altered presentation, arbitrary views and advancing the replay', () => {
    for (const invalid of [{...preview,light:'aurora' as const},
      {...preview,diagnosticLight:'neutral' as const}, {...preview,diagnosticSurface:'coat' as const},
      {...preview,diagnosticView:'front' as const}, {...preview,diagnosticCameraBatch:true as const},
      {...preview,diagnosticPreviewBatch:undefined}])
      expect(() => validateCapturePlan(invalid,cases)).toThrow();
    for (const invalid of [[{...cases[0]!,tick:1}], [{...cases[0]!,hud:true}],
      [{...cases[0]!,diagnosticView:'rear' as const}], [cases[1]!],
      [...cases,{...cases[0]!,id:'preview-3'}]])
      expect(() => validateCapturePlan(preview,invalid)).toThrow();
  });
});
