import { PerspectiveCamera, Object3D, Scene, WebGPUCoordinateSystem } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { expect, test } from 'vitest';
import { surface } from '../src/rendering/ocean';
import { NodeOcean } from '../src/rendering/ocean-node';
import { QUALITY } from '../src/rendering/quality';
import { generateCourse } from '../src/world/generate';

function setup(quality: 'low' | 'medium') {
  const ocean = new NodeOcean(generateCourse(1), QUALITY[quality], surface(...QUALITY[quality].ocean, 1100)), scene = new Scene(), camera = new PerspectiveCamera(58, 16 / 9, 0.1, 1200);
  const shown = new Object3D(), hidden = new Object3D(), already = new Object3D(), pictures: unknown[] = [];
  already.visible = false;
  scene.add(ocean.mesh, shown, hidden, already);
  camera.position.set(0, 3, 0);
  camera.lookAt(0, 0, 20);
  let target: unknown = 'main';
  const renderer = {
    coordinateSystem: WebGPUCoordinateSystem, getRenderTarget: () => target, setRenderTarget(next: unknown) { target = next; }, setClearColor() {},
    render(_: Scene, eye: PerspectiveCamera) { pictures.push({ own: target !== 'main', water: ocean.mesh.visible, shown: shown.visible, hidden: hidden.visible, below: eye.position.y < 0 }); if (fail) throw Error('lost'); },
  };
  let fail = false;
  return { ocean, scene, camera, hidden, already, pictures, renderer: renderer as unknown as WebGPURenderer, target: () => target, fail: () => { fail = true; } };
}

test('draws the mirror image from below without the water and the hidden things, and puts everything back', () => {
  const s = setup('medium');
  s.ocean.reflect(s.renderer, s.scene, s.camera, [s.hidden, s.already]);
  expect(s.pictures).toEqual([{ own: true, water: false, shown: true, hidden: false, below: true }]);
  expect([s.ocean.mesh.visible, s.hidden.visible, s.already.visible, s.target()]).toEqual([true, true, false, 'main']);
  s.fail();
  expect(() => s.ocean.reflect(s.renderer, s.scene, s.camera, [s.hidden])).toThrow('lost');
  expect([s.ocean.mesh.visible, s.hidden.visible, s.target()]).toEqual([true, true, 'main']);
});

test('low graphics reflect only the sky', () => {
  const s = setup('low');
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  expect(s.pictures).toEqual([]);
});
