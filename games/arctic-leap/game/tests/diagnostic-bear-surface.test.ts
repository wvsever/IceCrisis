import { describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry, Group, MeshStandardMaterial, SkinnedMesh } from 'three';
import { inspectBareBear, observeDiagnosticSurface } from '../src/rendering/diagnostic-bear-surface';
import { VPT_NEUTRAL, LIGHTS } from '../src/rendering/light';

function rig() {
  const root = new Group(), geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0,0,0, 1,0,0, 0,1,0]), 3));
  geometry.setAttribute('uv1', new BufferAttribute(new Float32Array(6), 2));
  geometry.setAttribute('uv2', new BufferAttribute(new Float32Array(6), 2));
  const skinMaterial = new MeshStandardMaterial({ name: 'bear-skin' });
  const furMaterial = new MeshStandardMaterial({ name: 'bear-fur' });
  const skin = new SkinnedMesh(geometry, skinMaterial), locks = new SkinnedMesh(geometry, furMaterial);
  skin.name = 'skin'; locks.name = 'locks'; locks.castShadow = true;
  root.add(skin, locks);
  return { root, skin, locks, skinMaterial, furMaterial };
}
describe('non-release bear presentation', () => {
  it('defines an achromatic fixed reference outside the normal player profiles', () => {
    expect(VPT_NEUTRAL.name).toBe('vpt-neutral-v1');
    expect(VPT_NEUTRAL.sun.color.toArray()).toEqual([1,1,1]);
    expect(VPT_NEUTRAL.sky.horizon).toEqual(VPT_NEUTRAL.sky.zenith);
    expect(VPT_NEUTRAL.night).toBeUndefined();
    expect(Object.values(LIGHTS)).not.toContain(VPT_NEUTRAL);
  });
  it('hides locks and skips shells without changing shared source materials', () => {
    const f = rig(), hidden = inspectBareBear(f.root, 'geometry');
    expect(hidden).toEqual([f.locks]);
    expect(f.locks.visible).toBe(false); expect(f.locks.castShadow).toBe(false);
    expect(f.skin.material).toBe(f.skinMaterial);
    const report = observeDiagnosticSurface(f.root, 'geometry', VPT_NEUTRAL, null, hidden);
    expect(report).toMatchObject({ surface: 'geometry', shellLayers: 0, furLocks: 0, hiddenLocks: 1 });
    expect(report.meshes.map(mesh => mesh.name)).toEqual(['skin']);
    f.locks.visible = true;
    expect(() => observeDiagnosticSurface(f.root, 'geometry', VPT_NEUTRAL, null, hidden)).toThrow('coat mode');
  });
  it('binds scene-owned wireframe material while preserving skin geometry and source material', () => {
    const f = rig(), original = f.skin.geometry;
    const hidden = inspectBareBear(f.root, 'wireframe');
    expect(f.skin.geometry).toBe(original);
    expect(f.skin.material).not.toBe(f.skinMaterial);
    expect(f.skinMaterial.wireframe).toBe(false);
    expect(observeDiagnosticSurface(f.root, 'wireframe', VPT_NEUTRAL, null, hidden).meshes[0]?.wireframe).toBe(true);
    f.skin.material.dispose();
  });
});
