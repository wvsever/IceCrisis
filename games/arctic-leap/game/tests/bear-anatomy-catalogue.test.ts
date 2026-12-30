import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_VIEWS, EXTENDED_DIAGNOSTIC_VIEWS } from '../src/camera/diagnostic-view';
import { ANATOMY_CASES, ANATOMY_VIEWPORT, selectAnatomyCases, requireAnatomyCamera, anatomyBlocker, requireAnatomyPresentation } from '../e2e/bear-anatomy-catalogue';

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
    expect(selectAnatomyCases('full')).toHaveLength(99);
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
