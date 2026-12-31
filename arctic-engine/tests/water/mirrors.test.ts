import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3, WebGLCoordinateSystem, WebGPUCoordinateSystem } from 'three';
import { vec3 } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { CoarseMirror, CoarsePicture } from '../../water/coarse-mirror.ts';
import { FlatMirror } from '../../water/flat-mirror.ts';
import { clipAbove, clipBelow, intoMirror } from '../../water/mirror-camera.ts';

describe('the eye below the water', () => {
  for (const system of [WebGLCoordinateSystem, WebGPUCoordinateSystem]) for (const height of [0, 3]) it(`sees things where the water shows them, and nothing under it (${system === WebGPUCoordinateSystem ? 'WebGPU' : 'WebGL'}, water at ${height})`, () => {
    const eye = new PerspectiveCamera(58, 1.7, 0.1, 500), mirror = new PerspectiveCamera(); eye.coordinateSystem = system; eye.updateProjectionMatrix(); eye.position.set(4, height + 3, 9); eye.up.set(0.1, 1, 0); eye.lookAt(-6, height + 0.4, -20); eye.updateMatrixWorld(true);
    intoMirror(mirror, eye, height); expect(clipBelow(mirror, height)).toBe(true); const front = system === WebGPUCoordinateSystem ? 0 : -1;
    for (const [x, y, z] of [[-6, 0.5, -20], [-2, 4, -9], [-9, 1, -40], [-5, -0.5, -20], [-2, -1, -9]] as const) {
      const shown = new Vector3(x, height - y, z).project(eye), seen = new Vector3(x, height + y, z).project(mirror);
      expect(seen.x).toBeCloseTo(-shown.x, 4); expect(seen.y).toBeCloseTo(shown.y, 4); expect(seen.z > front, `${y} above the water`).toBe(y > 0);
    }
  });
  for (const system of [WebGLCoordinateSystem, WebGPUCoordinateSystem]) it(`can also leave out what is above the water (${system === WebGPUCoordinateSystem ? 'WebGPU' : 'WebGL'})`, () => {
    const eye = new PerspectiveCamera(58, 1.7, 0.1, 500); eye.coordinateSystem = system; eye.updateProjectionMatrix(); eye.position.set(4, 6, 9); eye.lookAt(-6, 3.4, -20); eye.updateMatrixWorld(true); const view = eye.clone(); view.coordinateSystem = system;
    expect(clipAbove(view, 3)).toBe(true); expect(clipAbove(view, 7)).toBe(false); const front = system === WebGPUCoordinateSystem ? 0 : -1;
    for (const [x, y, z] of [[-6, 0.5, -20], [-2, 2, -9], [-5, -0.5, -20], [-2, -4, -9]] as const) {
      const shown = new Vector3(x, 3 + y, z).project(eye), seen = new Vector3(x, 3 + y, z).project(view);
      expect(seen.x).toBeCloseTo(shown.x, 4); expect(seen.y).toBeCloseTo(shown.y, 4); expect(seen.z > front, `${y} above the water`).toBe(y < 0);
    }
  });
  it('leaves the view alone when it is not below the water', () => { const c = new PerspectiveCamera(); c.position.y = 2; c.updateMatrixWorld(true); const was = c.projectionMatrix.clone(); expect(clipBelow(c, 0)).toBe(false); expect(c.projectionMatrix).toEqual(was); });
});

describe('mirrors', () => {
  const light = { to: new Vector3(0, 1, 0), sun: [1, 1, 1], sky: [0.5, 0.5, 0.5] } as const, thing = () => { const root = new Group(); root.add(new Mesh(new BoxGeometry(6, 8, 20, 6, 8, 20), new MeshStandardMaterial())); return root; };
  it('keep a thing upside down, hear its waterline and give everything back', () => {
    const picture = new CoarsePicture(() => vec3(0), 0.001); let lines = 0;
    for (let round = 0; round < 2; round++) {
      const mirror = new CoarseMirror(picture, [thing()], { light, kind: () => ({ size: 0.5, colour: [1, 0.5, 0.2] }), line: () => { lines++; } }), { scene } = mirror as unknown as { scene: Group }, shapes = scene.children as Mesh[];
      expect(shapes.length).toBeGreaterThan(0); let gone = 0; for (const s of shapes) { s.geometry.computeBoundingBox(); const b = s.geometry.boundingBox!; expect(b.min.y).toBeCloseTo(-4, 0); expect(b.max.y).toBeLessThan(0.5); s.geometry.addEventListener('dispose', () => { gone++; }); }
      const all = shapes.length; mirror.dispose(); mirror.dispose(); expect(gone).toBe(all); expect(scene.children).toHaveLength(0);
    }
    expect(lines).toBeGreaterThan(20); let gone = 0; picture.target.addEventListener('dispose', () => { gone++; }); picture.dispose(); expect(gone).toBe(1);
  });
  it('leave out what the game has no picture of', () => { const m = new CoarseMirror(new CoarsePicture(() => vec3(0), 0.001), [thing()], { light, kind: () => null, line: () => {} }); expect((m as unknown as { scene: Group }).scene.children).toHaveLength(0); });
  it('can be made without a renderer', () => { new FlatMirror({ shrink: 3 }).dispose(); });
});
