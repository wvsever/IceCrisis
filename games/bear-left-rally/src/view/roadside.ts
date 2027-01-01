/** What stands beside the road: poles that mark it, arrows at the sharp bends, the gates, and banners that people put up. Nothing here stops a car. */
import { BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, FrontSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EDGE, type Stage } from '../sim/stage.ts';

const UP = new Vector3(0, 1, 0), dark = 0x22282b;
function painted(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return new MeshStandardMaterial({ map: t, roughness: 0.72, side: DoubleSide }); }
const words = (text: string, ground: string, ink: string, w = 1024, h = 128) => painted(w, h, (x) => { x.fillStyle = ground; x.fillRect(0, 0, w, h); x.fillStyle = ink; x.font = `800 ${h * 0.66}px "Arial Narrow", "Segoe UI", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h * 0.54, w * 0.92); });

export function roadside({ road, ground, notes, start, splits, finish }: Stage) {
  const root = new Group(), steel = new MeshStandardMaterial({ color: dark, roughness: 0.55, metalness: 0.4 });
  const show = (g: BufferGeometry, m: MeshStandardMaterial, at: Matrix4[]) => { const o = new InstancedMesh(g, m, at.length); at.forEach((t, n) => o.setMatrixAt(n, t)); o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); root.add(o); };
  const stand = (s: number, side: number, lean = 0, face = false) => { const p = road.pointAt(s, side), y = ground.height(p.x, p.z), turn = new Quaternion().setFromAxisAngle(UP, Math.atan2(p.tx, p.tz) + (face ? Math.PI : 0)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0.6, 0, 0.8), lean)); return new Matrix4().compose(new Vector3(p.x, y, p.z), turn, new Vector3(1, 1, 1)); };

  // Poles every 25 metres, not quite straight: orange on the left and blue on the right, with a white band that shines in the lamps.
  const pole = new CylinderGeometry(0.021, 0.026, 1.9, 7).translate(0, 0.75, 0), band = new CylinderGeometry(0.029, 0.029, 0.16, 7).translate(0, 1.42, 0), sets: [Matrix4[], Matrix4[]] = [[], []];
  for (let s = 12, n = 0; s < road.length - 8; s += 25, n++) for (const way of [0, 1] as const) sets[way].push(stand(s, (way ? 1 : -1) * (EDGE + 1.9 + Math.sin(n * 2.7 + way) * 0.25), Math.sin(n * 5.3 + way * 2) * 0.09));
  show(pole, new MeshStandardMaterial({ color: 0xd8480f, roughness: 0.7 }), sets[0]); show(pole, new MeshStandardMaterial({ color: 0x1a6a96, roughness: 0.7 }), sets[1]); show(band, new MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }), [...sets[0], ...sets[1]]);

  // Arrows on the outside of sharp bends.
  for (const way of ['left', 'right'] as const) {
    const face = painted(256, 256, (x) => { x.fillStyle = '#f4f6f7'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#d2380f'; x.lineWidth = 46; x.lineJoin = 'miter'; const d = way === 'left' ? -1 : 1; for (const o of [-42, 42]) { x.beginPath(); x.moveTo(128 + o - 34 * d, 30); x.lineTo(128 + o + 34 * d, 128); x.lineTo(128 + o - 34 * d, 226); x.stroke(); } }), at: Matrix4[] = [];
    for (const n of notes) if (n.kind === 'bend' && n.way === way && n.grade <= 3) for (let k = 0; k < 4; k++) at.push(stand(n.from + ((n.to - n.from) * (k + 0.5)) / 4, (way === 'left' ? 1 : -1) * (EDGE + 3.1), 0, true));
    if (!at.length) continue; show(new PlaneGeometry(0.86, 0.86).translate(0, 1.5, 0.03), face, at); show(mergeGeometries([new BoxGeometry(0.05, 2.1, 0.04).translate(-0.3, 0.85, 0), new BoxGeometry(0.05, 2.1, 0.04).translate(0.3, 0.85, 0), new BoxGeometry(0.9, 0.9, 0.02).translate(0, 1.5, 0)])!, steel, at);
  }

  // Gates over the road.
  const gate = (s: number, text: string, ground2: string, ink: string) => {
    const g = new Group(), half = EDGE + 1.4, high = 4.9, parts: BufferGeometry[] = []; for (const way of [-1, 1]) for (const [x, z] of [[0, -0.22], [0, 0.22], [0.4, 0]] as const) parts.push(new CylinderGeometry(0.035, 0.035, high + 2, 8).translate(way * (half + x), high / 2 - 1, z));
    for (const [y, z] of [[high, -0.22], [high, 0.22], [high - 0.9, 0]] as const) parts.push(new CylinderGeometry(0.03, 0.03, half * 2 + 0.8, 8).rotateZ(Math.PI / 2).translate(0, y, z)); for (let k = 0; k < 14; k++) parts.push(new CylinderGeometry(0.015, 0.015, 0.95, 5).rotateZ(k % 2 ? 0.55 : -0.55).translate(-half + ((k + 0.5) * half * 2) / 14, high - 0.45, 0));
    const frame = new Mesh(mergeGeometries(parts)!, steel); frame.castShadow = true; g.add(frame); const cloth = words(text, ground2, ink); for (const way of [1, -1]) { const b = new Mesh(new PlaneGeometry(half * 2 - 0.4, 1.02), cloth); b.position.set(0, high - 0.42, way * 0.27); b.rotation.y = way > 0 ? 0 : Math.PI; b.castShadow = true; g.add(b); }
    const p = road.pointAt(s); g.position.set(p.x, ground.height(p.x, p.z), p.z); g.rotation.y = Math.atan2(p.tx, p.tz); root.add(g);
  };
  gate(start, 'START', '#d2380f', '#ffffff'); splits.forEach((s, n) => gate(s, `SPLIT ${n + 1}`, '#f4f6f7', '#0d3348')); gate(finish, 'FINISH', '#0d3348', '#ffffff');

  // Long cloths on the banks near the start and the finish.
  const colours = ['#d2380f', '#0d3348', '#f4f6f7'], names = ['FROZEN FJORD', 'BEAR LEFT RALLY', 'MIND THE BEARS'];
  for (const [s0, side] of [[start + 12, -1], [start + 14, 1], [finish - 46, -1], [finish - 40, 1]] as const) for (let k = 0; k < 4; k++) { const p = road.pointAt(s0 + k * 5.4, side * (EDGE + 2.6)), m = new Mesh(new PlaneGeometry(5.1, 0.95, 8, 1).translate(0, 0.62, 0), words(names[(k + (side > 0 ? 1 : 0)) % 3]!, colours[k % 3]!, k % 3 === 2 ? '#0d3348' : '#ffffff', 768, 144)); m.position.set(p.x, ground.height(p.x, p.z) - 0.12, p.z); m.rotation.y = Math.atan2(p.tx, p.tz) + (side > 0 ? 1 : -1) * Math.PI / 2; m.castShadow = m.receiveShadow = true;
    // Printed on both sides, or the words would be mirrored from behind.
    m.material.side = FrontSide; const back = m.clone(); back.rotation.y += Math.PI; root.add(m, back); }
  return root;
}
