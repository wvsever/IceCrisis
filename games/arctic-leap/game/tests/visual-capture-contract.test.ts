import { describe, expect, it } from 'vitest';
import { validateCapturePlan, verifyPng, type CaptureSettings } from '../e2e/visual-capture-contract';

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
    expect(() => validateCapturePlan({ ...settings, model: { ...settings.model, stage: 'TST' } }, [spawn])).toThrow('Unsupported model stage');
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
