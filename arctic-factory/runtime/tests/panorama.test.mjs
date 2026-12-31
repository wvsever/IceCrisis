import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Vector3 } from 'three/webgpu';
import { parseArguments } from '../panorama.mjs';
import { direction, planFaces, projectCylinder, ringOf } from '../src/panorama.js';

const near = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);
const settings = { columns: 128, rows: 16, reach: 0.4, near: 1, far: 100 };

test('the faces cover the whole cylinder, each texel once', () => {
  for (const count of [4, 8]) {
    const faces = planFaces({ eye: [5, 3, -7], reach: settings.reach, count }), height = 320, width = Math.round(height * faces[0].aspect), seen = new Set(), used = new Set();
    projectCylinder(faces, { ...settings, width, height }, (texel, face) => { seen.add(texel); used.add(face); });
    assert.equal(seen.size, settings.columns * settings.rows); assert.equal(used.size, count);
  }
  assert.throws(() => projectCylinder(planFaces({ eye: [0, 1, 0], reach: 0.1 }), { ...settings, reach: 1, width: 100, height: 100 }, () => {}), /outside face/);
});

test('azimuth runs clockwise from -Z and slopes rise in the picture', () => {
  assert.deepEqual(direction(0, 0).toArray().map(v => v + 0), [0, 0, -1]); near(direction(Math.PI / 2, 0.5).x, 1);
  const faces = planFaces({ eye: [0, 3, 0], reach: 0.4 }), at = new Map();
  projectCylinder(faces, { ...settings, width: 400, height: 200 }, (texel, face, x, y) => at.set(texel, [face, x, y]));
  assert.ok(at.get(1)[1] > at.get(0)[1], 'the next column lies to the right');
  assert.ok(at.get(settings.columns)[2] < at.get(0)[2], 'the next row lies higher');
});

test('a ring turns copies about the eye and leaves the first alone', () => {
  const eye = [0, 3, 4500], source = { id: 'a', assetId: 'AF-TERRAIN-001', matrix: new Matrix4().makeTranslation(0, 0, -500).toArray() }, ring = ringOf([source], eye, 4);
  assert.equal(ring[0], source); assert.equal(new Set(ring.map(i => i.id)).size, 4);
  const place = i => new Vector3().applyMatrix4(new Matrix4().fromArray(ring[i].matrix));
  near(place(1).x, 5000, 1e-6); near(place(1).z, 4500, 1e-6); near(place(2).z, 9500, 1e-6); near(place(3).y, 0, 1e-6);
  near(new Matrix4().fromArray(ring[1].matrix).determinant(), 1, 1e-9);
  for (const bad of [0, 1.5, 13]) assert.throws(() => ringOf([source], eye, bad));
});

test('arguments are checked', () => {
  const base = ['--package', 'p', '--out', 'o', '--eye', '0,3,4500'];
  assert.deepEqual(parseArguments(base).eye, [0, 3, 4500]); assert.equal(parseArguments(base).columns, 8192); assert.equal(parseArguments([...base, '--white', '45000']).white, 45000);
  for (const bad of [[...base, '--reach', 'x'], [...base, '--ring', '2.5'], [...base, '--range', '0'], [...base, '--white', '0'], [...base, '--nope', '1'], base.slice(0, 4), ['--package', 'p', '--out', 'o', '--eye', '0,-3,0']]) assert.throws(() => parseArguments(bad));
});
