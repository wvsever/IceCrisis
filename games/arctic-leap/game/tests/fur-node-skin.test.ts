import { BufferAttribute, MeshStandardMaterial, SphereGeometry, Texture } from 'three';
import { describe, expect, test } from 'vitest';
import { hasNodeGroom, NodeCoatSkin } from '../src/rendering/fur-node-skin';
import { dryCoat } from '../../../../arctic-engine/creatures/fur-weather.ts';

function groom() {
  const geometry = new SphereGeometry(), count = geometry.attributes.position!.count;
  geometry.setAttribute('uv1', new BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute('uv2', new BufferAttribute(new Float32Array(count * 2), 2));
  return geometry;
}

describe('node base coat contract', () => {
  test('missing or malformed groom is not silently interpreted as fur', () => {
    const geometry = groom(), source = new MeshStandardMaterial();
    expect(hasNodeGroom(geometry)).toBe(true);
    geometry.setAttribute('uv2', new BufferAttribute(new Float32Array(2), 2));
    expect(hasNodeGroom(geometry)).toBe(false);
    expect(() => new NodeCoatSkin(source, geometry)).toThrow('authored');
    geometry.dispose(); source.dispose();
  });

  test('preserves authored PBR inputs and owns neither maps nor source', () => {
    const geometry = groom(), map = new Texture();
    const source = new MeshStandardMaterial({ color: 0xdbcab4, map, roughness: 0.8, metalness: 0.1 });
    const coat = new NodeCoatSkin(source, geometry), material = coat.material;
    expect(material.map).toBe(map);
    expect(material.color.getHex()).toBe(source.color.getHex());
    expect(material.color).not.toBe(source.color);
    expect(material.roughness).toBe(0.8);
    expect(material.metalness).toBe(0.1);
    const colorNode = material.colorNode, roughnessNode = material.roughnessNode;
    coat.weather({ ...dryCoat(), wet: 1, line: 1 });
    coat.weather({ ...dryCoat(), snow: 0.8 });
    expect(material.colorNode).toBe(colorNode);
    expect(material.roughnessNode).toBe(roughnessNode);
    const disposed: string[] = [];
    material.addEventListener('dispose', () => disposed.push('node'));
    source.addEventListener('dispose', () => disposed.push('source'));
    map.addEventListener('dispose', () => disposed.push('map'));
    coat.dispose();
    expect(disposed).toEqual(['node']);
    source.dispose(); map.dispose(); geometry.dispose();
  });

  test('alpha-cutout locks are not treated as opaque skin', () => {
    const geometry = groom(), source = new MeshStandardMaterial({ alphaTest: 0.5 });
    expect(() => new NodeCoatSkin(source, geometry)).toThrow('opaque');
    source.dispose(); geometry.dispose();
  });
});
