import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The banner over the start, on its ropes, for whatever it hangs from at a height of nine metres; `up` is how much shorter the ropes are than two metres. */
export function hung(cloth: Material, up = 0) {
  const root = new Group(), rope = new MeshStandardMaterial({ color: 0x4a3b2a, roughness: 0.9 });
  for (const turn of [0, Math.PI]) { const banner = new Mesh(new PlaneGeometry(11.5, 1.8), cloth); banner.position.set(0, 6.1 + up, turn ? -0.03 : 0.03); banner.rotation.y = turn; banner.castShadow = true; root.add(banner); }
  root.add(new Mesh(mergeGeometries([-5.6, -2.8, 0, 2.8, 5.6].map((side) => new CylinderGeometry(0.03, 0.03, 2 - up, 6).translate(side, 7.9 + up / 2, 0)))!, rope));
  return root;
}
