import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type Material } from 'three';

/** The banner over the start, on its ropes, for whatever it hangs from at a height of nine metres. */
export function hung(cloth: Material) {
  const root = new Group(), rope = new MeshStandardMaterial({ color: 0x4a3b2a, roughness: 0.9 });
  for (const turn of [0, Math.PI]) { const banner = new Mesh(new PlaneGeometry(11.5, 1.8), cloth); banner.position.set(0, 6.1, turn ? -0.03 : 0.03); banner.rotation.y = turn; banner.castShadow = true; root.add(banner); }
  for (const side of [-5.6, -2.8, 0, 2.8, 5.6]) { const line = new Mesh(new CylinderGeometry(0.03, 0.03, 2, 6), rope); line.position.set(side, 7.9, 0); root.add(line); }
  return root;
}
