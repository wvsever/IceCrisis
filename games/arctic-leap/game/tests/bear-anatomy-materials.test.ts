import { BoxGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Texture } from 'three';
import { expect, test, vi } from 'vitest';
import { refineBearAnatomyMaterials } from '../src/rendering/bear-anatomy-materials';
import { read } from './model-files.mjs';

test('approved bear GLB declares the exact targeted anatomical material names', () => {
  const bytes = read('polar-bear-cub.glb');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + size)));
  const names = gltf.materials.map((material: { name?: string }) => material.name);
  expect(names).toEqual(expect.arrayContaining(['bear-eye', 'bear-claw', 'bear-coat', 'bear-fur', 'bear-mouth']));
});

test('refinement preserves maps, geometry and sharing; releases only replaced materials', () => {
  const texture = new Texture(), geometry = new BoxGeometry();
  const eye = new MeshStandardMaterial({ name: 'bear-eye', map: texture, roughness: 0.12 });
  const claw = new MeshStandardMaterial({ name: 'bear-claw', roughness: 0.42 });
  const coat = new MeshStandardMaterial({ name: 'bear-coat', map: texture });
  const mouth = new MeshStandardMaterial({ name: 'bear-mouth', roughness: 0.3 });
  const first = new Mesh(geometry, eye), second = new Mesh(geometry, [eye, claw, coat, mouth]);
  const a = new Group(), b = new Group(); a.add(first); b.add(second);
  const dispose = vi.spyOn(eye, 'dispose'), disposeTexture = vi.spyOn(texture, 'dispose');
  refineBearAnatomyMaterials([a, b, a]);
  expect(first.material).toBeInstanceOf(MeshPhysicalMaterial);
  const refined = first.material as MeshPhysicalMaterial;
  expect(refined.map).toBe(texture);
  expect(refined.name).toBe('bear-eye');
  expect(refined.clearcoat).toBeGreaterThan(0);
  expect(refined.clearcoatRoughness).toBeLessThan(refined.roughness);
  expect(refined.transmission).toBe(0);
  expect(refined.emissive.getHex()).toBe(0);
  expect(second.material).toEqual([refined, claw, coat, mouth]);
  expect(claw.roughness).toBe(0.52);
  expect(mouth.roughness).toBe(0.3);
  expect(first.geometry).toBe(geometry);
  expect(second.geometry).toBe(geometry);
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(disposeTexture).not.toHaveBeenCalled();
  refineBearAnatomyMaterials([a, b]);
  expect(first.material).toBe(refined);
  expect(dispose).toHaveBeenCalledTimes(1);
  for (const material of [refined, claw, coat, mouth]) material.dispose();
  texture.dispose(); geometry.dispose();
});

test('unknown, cutout, already-physical and mapped claw materials retain authored properties', () => {
  const geometry = new BoxGeometry(), texture = new Texture();
  const materials = [
    new MeshStandardMaterial({ name: 'fish-eye' }),
    new MeshStandardMaterial({ name: 'bear-eye', alphaTest: 0.5 }),
    new MeshStandardMaterial({ name: 'bear-eye', transparent: true }),
    new MeshPhysicalMaterial({ name: 'bear-eye', clearcoat: 0.2 }),
    new MeshStandardMaterial({ name: 'bear-claw', roughness: 0.42, roughnessMap: texture }),
  ];
  const mesh = new Mesh(geometry, materials);
  refineBearAnatomyMaterials([mesh]);
  expect(mesh.material).toBe(materials);
  expect(materials[3]!.roughness).toBe(1);
  expect(materials[4]!.roughness).toBe(0.42);
  for (const material of materials) material.dispose();
  geometry.dispose(); texture.dispose();
});

test('packed bear coat and mouth ORM retain authored maps but cannot introduce metalness', () => {
  const packed = new Texture(), color = new Texture(), normal = new Texture(), geometry = new BoxGeometry();
  // glTF defaults metallicFactor to 1 when a metallic-roughness map is present.
  const coat = new MeshStandardMaterial({ name: 'bear-coat', metalness: 1, roughness: 0.83,
    map: color, normalMap: normal, aoMap: packed, roughnessMap: packed, metalnessMap: packed });
  const mouth = new MeshStandardMaterial({ name: 'bear-mouth', metalness: 1, roughness: 0.37,
    aoMap: packed, roughnessMap: packed, metalnessMap: packed });
  const unknown = new MeshStandardMaterial({ name: 'unknown-coat', metalness: 0.6, metalnessMap: packed });
  const cutout = new MeshStandardMaterial({ name: 'bear-coat', metalness: 0.7, alphaTest: 0.5 });
  const materials = [coat, mouth, unknown, cutout];
  const root = new Mesh(geometry, materials);
  const disposed = vi.spyOn(packed, 'dispose');
  refineBearAnatomyMaterials([root]);
  refineBearAnatomyMaterials([root]);
  expect(root.material).toBe(materials);
  for (const material of [coat, mouth]) {
    expect(material.metalness).toBe(0);
    expect(material.metalnessMap).toBe(packed);
    expect(material.roughnessMap).toBe(packed);
    expect(material.aoMap).toBe(packed);
    const clone = material.clone();
    expect(clone.metalness).toBe(0);
    expect(clone.metalnessMap).toBe(packed);
    clone.dispose();
  }
  expect(coat.roughness).toBe(0.83);
  expect(mouth.roughness).toBe(0.37);
  expect(coat.map).toBe(color);
  expect(coat.normalMap).toBe(normal);
  expect(unknown.metalness).toBe(0.6);
  expect(cutout.metalness).toBe(0.7);
  expect(disposed).not.toHaveBeenCalled();
  materials.forEach(material => material.dispose());
  geometry.dispose(); packed.dispose(); color.dispose(); normal.dispose();
});
