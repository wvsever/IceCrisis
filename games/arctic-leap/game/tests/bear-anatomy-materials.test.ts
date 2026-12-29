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
