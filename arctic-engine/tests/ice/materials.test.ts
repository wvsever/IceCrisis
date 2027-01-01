import { Texture } from 'three';
import { MeshSSSNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { float, normalView, vec3 } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { floeMaterial } from '../../ice/floe-surface.ts';
import { iceMaterial } from '../../ice/ice.ts';
import { hummockMaterial } from '../../ice/hummock.ts';

describe('ice material scattering', () => {
  it('uses the lit thickness lobe rather than an emissive approximation for ice and glaciers', () => {
    const noise = new Texture();
    const materials = [iceMaterial(noise), iceMaterial(noise, { geology: 'glacier' }), floeMaterial(noise)];
    try {
      for (const material of materials) {
        expect(material).toBeInstanceOf(MeshSSSNodeMaterial);
        expect((material as MeshSSSNodeMaterial).thicknessColorNode).toBeTruthy();
        expect(material.emissiveNode).toBeFalsy();
      }
    } finally {
      materials.forEach((m) => m.dispose()); noise.dispose();
    }
  });
  it('uses the same light-responsive scattering for cached hummocks', () => {
    const material = hummockMaterial();
    expect(material).toBeInstanceOf(MeshSSSNodeMaterial);
    expect((material as MeshSSSNodeMaterial).thicknessColorNode).toBeTruthy();
    expect(material.emissiveNode).toBeFalsy();
    expect(hummockMaterial()).toBe(material);
  });
  it('does not replace the opaque rock material', () => {
    const noise = new Texture();
    const material = iceMaterial(noise, { geology: () => ({ colorNode: vec3(0.5), roughnessNode: float(0.8), normalNode: normalView, emissiveNode: null }) });
    try {
      expect(material).toBeInstanceOf(MeshStandardNodeMaterial);
      expect(material).not.toBeInstanceOf(MeshSSSNodeMaterial);
    } finally { material.dispose(); noise.dispose(); }
  });
});
