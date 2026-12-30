// A 360 degree picture of the land around one point, on a cylinder. Pure functions, no GPU state.
//
// Column c of `columns` looks along azimuth 2 pi (c + 0.5) / columns, clockwise from -Z seen from above.
// Row r of `rows` has slope reach (r + 0.5) / rows: height above the eye divided by horizontal distance. Row 0 is the horizon.
import { Matrix4, PerspectiveCamera, Vector3 } from 'three/webgpu';

export const direction = (azimuth, slope) => new Vector3(Math.sin(azimuth), slope, -Math.cos(azimuth));

/** Cameras that together see the whole cylinder. `margin` is the share of the picture kept free around what is used. */
export function planFaces({ eye, reach, count = 8, margin = 0.02 }) {
  if (!(reach > 0) || !(count >= 4)) throw new Error('A panorama needs a positive reach and at least four faces');
  const half = Math.PI / count, pitch = Math.atan(reach) / 2;
  // Widest tangents of the part of the cylinder that belongs to a face.
  let wide = 0, tall = 0;
  const forward = new Vector3(0, Math.sin(pitch), -Math.cos(pitch)), up = new Vector3(0, Math.cos(pitch), Math.sin(pitch));
  for (let i = 0; i <= 32; i++) for (let j = 0; j <= 32; j++) {
    const d = direction(half * (i / 16 - 1), reach * j / 32), depth = d.dot(forward);
    wide = Math.max(wide, Math.abs(d.x / depth)); tall = Math.max(tall, Math.abs(d.dot(up) / depth));
  }
  wide *= 1 + margin; tall *= 1 + margin;
  return Array.from({ length: count }, (_, i) => {
    const azimuth = 2 * Math.PI * (i + 0.5) / count, d = direction(azimuth, Math.tan(pitch));
    return { azimuth, position: [...eye], target: [eye[0] + d.x, eye[1] + d.y, eye[2] + d.z], verticalFovDegrees: 2 * Math.atan(tall) * 180 / Math.PI, aspect: wide / tall };
  });
}

/** Where each texel of the cylinder lies in the picture of its face: calls visit(texel, face, x, y) with x and y in pixels, y down. */
export function projectCylinder(faces, { columns, rows, reach, width, height, near, far }, visit) {
  const cameras = faces.map(f => {
    const c = new PerspectiveCamera(f.verticalFovDegrees, width / height, near, far);
    c.position.fromArray(f.position); c.lookAt(new Vector3().fromArray(f.target)); c.updateMatrixWorld(); c.updateProjectionMatrix();
    return c;
  });
  const p = new Vector3();
  for (let column = 0; column < columns; column++) {
    const azimuth = 2 * Math.PI * (column + 0.5) / columns, face = Math.floor(azimuth / (2 * Math.PI) * faces.length), camera = cameras[face];
    for (let row = 0; row < rows; row++) {
      p.copy(direction(azimuth, reach * (row + 0.5) / rows)).multiplyScalar(near * 10).add(camera.position).project(camera);
      const x = (p.x + 1) / 2 * width, y = (1 - p.y) / 2 * height;
      if (!(x >= 0.5 && x <= width - 0.5 && y >= 0.5 && y <= height - 0.5)) throw new Error(`Texel ${column}, ${row} is outside face ${face}`);
      visit(row * columns + column, face, x, y);
    }
  }
}

/**
 * Copies of the instances, turned about the vertical axis through the eye, so that one landscape surrounds the viewer.
 * The first copy stays where it is. Lights do not turn along, so every copy is lit from its own side.
 */
export function ringOf(instances, eye, copies) {
  if (!Number.isInteger(copies) || copies < 1 || copies > 12) throw new Error('A ring needs 1 to 12 copies');
  return Array.from({ length: copies }, (_, k) => {
    // Clockwise seen from above, like the azimuth.
    const turn = new Matrix4().makeTranslation(...eye).multiply(new Matrix4().makeRotationY(-2 * Math.PI * k / copies)).multiply(new Matrix4().makeTranslation(...eye.map(v => -v)));
    return instances.map(i => k ? { ...i, id: `${i.id}@${k}`, matrix: turn.clone().multiply(new Matrix4().fromArray(i.matrix)).toArray() } : i);
  }).flat();
}
