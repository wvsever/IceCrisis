import { Color, PerspectiveCamera, Object3D, Scene, Vector3, WebGLCoordinateSystem, WebGPUCoordinateSystem } from 'three';
import type { RenderTarget, WebGPURenderer } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { surface } from '../src/rendering/ocean';
import { MIRROR_WIDER, NodeOcean, reflectionEdgeWidth, reflectionFilter, waterMayBeVisible } from '../src/rendering/ocean-node';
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
  let mirror: RenderTarget | undefined;
  const clear = new Color(0x123456);
  let alpha = 0.65;
  const renderer = {
    coordinateSystem: WebGPUCoordinateSystem, getRenderTarget: () => target, setRenderTarget(next: unknown) { target = next; if (next !== 'main') mirror = next as RenderTarget; },
    getClearColor(out: Color) { return out.copy(clear); }, getClearAlpha() { return alpha; },
    setClearColor(value: Color | number, opacity: number) { clear.set(value); alpha = opacity; },
    render(_: Scene, eye: PerspectiveCamera) { pictures.push({ own: target !== 'main', water: ocean.mesh.visible, shown: shown.visible, hidden: hidden.visible, below: eye.position.y < 0, clear: clear.getHex(), alpha }); if (fail) throw Error('lost'); },
  };
  let fail = false;
  return { ocean, scene, camera, hidden, already, pictures, renderer: renderer as unknown as WebGPURenderer, target: () => target, mirror: () => mirror!, clear: () => [clear.getHex(), alpha], fail: () => { fail = true; } };
}

test('draws the mirror image from below without the water and the hidden things, and puts everything back', () => {
  const s = setup('medium');
  s.ocean.reflect(s.renderer, s.scene, s.camera, [s.hidden, s.already]);
  expect(s.pictures).toEqual([{ own: true, water: false, shown: true, hidden: false, below: true, clear: 0, alpha: 0 }]);
  expect([s.ocean.mesh.visible, s.hidden.visible, s.already.visible, s.target()]).toEqual([true, true, false, 'main']);
  expect(s.clear()).toEqual([0x123456, 0.65]);
  expect(s.ocean.reflection).toMatchObject({ valid: true, passes: 1, skipped: 0 });
  s.fail();
  expect(() => s.ocean.reflect(s.renderer, s.scene, s.camera, [s.hidden])).toThrow('lost');
  expect(s.ocean.reflection).toMatchObject({ valid: false, passes: 1, skipped: 0 });
  expect([s.ocean.mesh.visible, s.hidden.visible, s.target()]).toEqual([true, true, 'main']);
  expect(s.clear()).toEqual([0x123456, 0.65]);
});

test('low graphics reflect only the sky', () => {
  const s = setup('low');
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  expect(s.pictures).toEqual([]);
});


test('does not resize the reflection target when the physical dimensions are unchanged', () => {
  const s = setup('medium');
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  const resize = vi.spyOn(s.mirror(), 'setSize');
  s.ocean.resize(800, 600);
  s.ocean.resize(799, 599);
  expect(resize).toHaveBeenCalledTimes(1);
  expect(s.ocean.reflection?.dimensions).toEqual([Math.round(400 * MIRROR_WIDER), 300]);
  s.ocean.resize(802, 600);
  expect(resize).toHaveBeenCalledTimes(2);
  expect(s.ocean.reflection?.dimensions).toEqual([Math.round(401 * MIRROR_WIDER), 300]);
  s.ocean.dispose();
});


test('suppresses an invalid reflection without submitting a pass and recovers above water', () => {
  const s = setup('medium');
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  expect(s.ocean.reflection).toMatchObject({ valid: true, passes: 1, skipped: 0 });
  s.camera.position.y = -2;
  s.camera.lookAt(0, 0, 20);
  s.ocean.reflect(s.renderer, s.scene, s.camera, [s.hidden]);
  expect(s.pictures).toHaveLength(1);
  expect(s.ocean.reflection).toMatchObject({ valid: false, passes: 1, skipped: 1 });
  expect([s.ocean.mesh.visible, s.hidden.visible, s.target(), s.clear()]).toEqual([true, true, 'main', [0x123456, 0.65]]);
  s.camera.position.y = 3;
  s.camera.lookAt(0, 0, 20);
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  expect(s.pictures).toHaveLength(2);
  expect(s.ocean.reflection).toMatchObject({ valid: true, passes: 2, skipped: 1 });
  s.ocean.resize(800, 600);
  expect(s.ocean.reflection?.valid).toBe(false);
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  expect(s.ocean.reflection?.valid).toBe(true);
  s.ocean.dispose();
});

test('reflects the world-space camera position when it has a translated parent', () => {
  const s = setup('medium');
  const parent = new Object3D();
  parent.position.set(0, 5, 0);
  parent.add(s.camera);
  s.camera.position.set(0, -2, 0);
  parent.updateMatrixWorld(true);
  s.camera.lookAt(0, 0, 20);
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  expect(s.pictures).toHaveLength(1);
  expect(s.ocean.reflection?.valid).toBe(true);
  s.ocean.dispose();
});


test('only culls a reflection when the entire displaced-water slab misses the camera frustum', () => {
  const corner = new Vector3();
  for (const system of [WebGLCoordinateSystem, WebGPUCoordinateSystem]) {
    const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 1200);
    camera.coordinateSystem = system;
    camera.updateProjectionMatrix();
    camera.position.set(0, 3, 0);
    camera.lookAt(0, 30, 2);
    expect(waterMayBeVisible(camera, corner)).toBe(false);
    camera.lookAt(0, 3, 20);
    expect(waterMayBeVisible(camera, corner)).toBe(true);
    camera.lookAt(0, 0, 20);
    expect(waterMayBeVisible(camera, corner)).toBe(true);
    // The camera is above the still-water plane but within the possible wave slab.
    camera.position.set(0, 0.02, 0);
    camera.lookAt(0, 30, 2);
    expect(waterMayBeVisible(camera, corner)).toBe(true);
    camera.position.set(0, -3, 0);
    camera.lookAt(0, -30, 2);
    expect(waterMayBeVisible(camera, corner)).toBe(false);
    camera.projectionMatrixInverse.elements[0] = NaN;
    expect(waterMayBeVisible(camera, corner)).toBe(true);
  }
});

test('offscreen water skips the whole mirror pass and the next visible frame draws a fresh mirror', () => {
  const s = setup('medium');
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  expect(s.ocean.reflection).toMatchObject({ valid: true, passes: 1, skipped: 0, offscreen: 0 });
  s.camera.lookAt(0, 30, 2);
  s.ocean.reflect(s.renderer, s.scene, s.camera, [s.hidden]);
  expect(s.pictures).toHaveLength(1);
  expect(s.ocean.reflection).toMatchObject({ valid: false, passes: 1, skipped: 1, offscreen: 1 });
  expect([s.ocean.mesh.visible, s.hidden.visible, s.target(), s.clear()]).toEqual([true, true, 'main', [0x123456, 0.65]]);
  s.camera.lookAt(0, 0, 20);
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  expect(s.pictures).toHaveLength(2);
  expect(s.ocean.reflection).toMatchObject({ valid: true, passes: 2, skipped: 1, offscreen: 1 });
  s.ocean.dispose();
});


test('reflection edge fade follows the physical target size with bounded limits', () => {
  expect(reflectionEdgeWidth(1)).toBe(0.05);
  expect(reflectionEdgeWidth(80)).toBe(0.05);
  expect(reflectionEdgeWidth(200)).toBe(0.02);
  expect(reflectionEdgeWidth(400)).toBe(0.01);
  expect(reflectionEdgeWidth(1920)).toBe(0.01);
  for (let size = 1; size < 4096; size *= 2) {
    expect(reflectionEdgeWidth(size)).toBeGreaterThanOrEqual(0.01);
    expect(reflectionEdgeWidth(size)).toBeLessThanOrEqual(0.05);
    expect(reflectionEdgeWidth(size * 2)).toBeLessThanOrEqual(reflectionEdgeWidth(size));
  }
});


test('AR-08 roughness proxy preserves the baseline at minimum sigma and broadens monotonically', () => {
  expect(reflectionFilter(0.10)).toEqual({ bias: 0.4, edgeScale: 1 });
  expect(reflectionFilter(0.15).bias).toBeCloseTo(0.9);
  expect(reflectionFilter(0.15).edgeScale).toBeCloseTo(1.5);
  expect(reflectionFilter(0.20)).toEqual({ bias: 1.4, edgeScale: 2 });
  expect(reflectionFilter(-1)).toEqual(reflectionFilter(0.10));
  expect(reflectionFilter(1)).toEqual(reflectionFilter(0.20));
  expect(reflectionFilter(NaN)).toEqual(reflectionFilter(0.10));
  for (const size of [1, 80, 200, 400, 1920]) {
    expect(reflectionEdgeWidth(size) * reflectionFilter(0.20).edgeScale).toBeLessThanOrEqual(0.1);
  }
});

test('the mirror image reaches past both sides of the picture with as many pixels for each part of it', () => {
  const s = setup('medium');
  let seen: number[] = [];
  s.renderer.render = ((_: Scene, eye: PerspectiveCamera) => { seen = eye.projectionMatrix.elements.slice(); }) as never;
  s.ocean.resize(1600, 900);
  s.ocean.reflect(s.renderer, s.scene, s.camera, []);
  const own = s.camera.projectionMatrix.elements, [width, height] = s.ocean.reflection!.dimensions;
  expect(seen[0]! / own[0]!).toBeCloseTo(1 / MIRROR_WIDER);
  expect(seen[5]).toBeCloseTo(own[5]!);
  expect(width * seen[0]!).toBeCloseTo(800 * own[0]!, 0);
  expect(height).toBe(450);
  s.ocean.dispose();
});
