import { describe, expect, it } from 'vitest';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import { float } from 'three/tsl';
import { GLASS_F0, GLASS_IOR, glazing, glazingTransmission } from '../../built/glazing.ts';
import { materials } from '../../built/kit.ts';
import { NOISE } from '../../tsl/noise.ts';

describe('architectural glazing', () => {
  it('uses dielectric rather than metallic optics in both backing modes', () => {
    for (const backing of ['interior', 'dark'] as const) {
      const m = glazing(backing);
      expect(m).toBeInstanceOf(MeshPhysicalNodeMaterial);
      expect(m.ior).toBe(GLASS_IOR);
      expect(GLASS_F0).toBeCloseTo(0.04);
      expect(m.metalness).toBe(0);
      expect(m.clearcoat).toBe(1);
      expect(m.transmission).toBe(0);
      expect(m.transparent).toBe(false);
      expect(m.depthWrite).toBe(true);
      expect(m.colorNode).toBeTruthy();
      expect(Boolean(m.emissiveNode)).toBe(backing === 'interior');
      m.dispose();
    }
  });
  it('constructs the shared transmission node at normal and grazing incidence', () => {
    expect(glazingTransmission(float(1))).toBeTruthy();
    expect(glazingTransmission(float(0))).toBeTruthy();
  });
  it('uses the shared dark glazing in the modular construction kit', () => {
    const m = materials(NOISE).glass;
    expect(m).toBeInstanceOf(MeshPhysicalNodeMaterial);
    expect(m.name).toBe('architectural glazing dark');
  });
  it('can construct and dispose independent windows twice', () => {
    for (let i = 0; i < 2; i++) {
      const a = glazing('interior'), b = glazing('interior');
      expect(a).not.toBe(b);
      a.dispose(); b.dispose();
    }
  });
});
