import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_VIEWS, EXTENDED_DIAGNOSTIC_VIEWS } from '../src/camera/diagnostic-view';
import { ANATOMY_CASES, ANATOMY_VIEWPORT, selectAnatomyCases, requireAnatomyCamera } from '../e2e/bear-anatomy-catalogue';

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
    expect(ANATOMY_CASES.filter(c => c.kind === 'diagnostic-preview').map(c => c.view)).toEqual([...DIAGNOSTIC_VIEWS]);
    expect(selectAnatomyCases('full')).toHaveLength(78);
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
