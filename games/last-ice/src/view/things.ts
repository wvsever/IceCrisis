import { AdditiveBlending, CircleGeometry, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, OctahedronGeometry, RingGeometry, SkinnedMesh, Sprite, SpriteMaterial, Vector3, type Material, type Object3D } from 'three';
import { glowTexture } from './effects';
import { type Stage } from './stage';
import { iceMaterial } from './materials';
import { chunk, icicle, plate, wornBox } from './terrain';

export const HEART_COLORS: Record<string, number> = { 'heart-weights': 0x9fe8ff, 'heart-water': 0x54f0d0, 'heart-station': 0xb9a8ff, 'breaker-engine': 0xffb547, 'breaker-bridge': 0xffb547, 'breaker-mast': 0xffb547 };

/** What she finds: hearts, altar, fish, memory stones, plates and icicles. */
export function things(stage: Stage, ice: Material) {
  const { level } = stage.game, glow = glowTexture(), scene = stage.scene;
  const halo = (color: number, size: number, opacity = 0.3) => { const s = new Sprite(new SpriteMaterial({ map: glow, color, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity })); s.scale.setScalar(size); return s; };
  const splinter = chunk(4, 0), hearts = new Map<string, Group>(), fish: Object3D[] = [], stones = new Map<string, MeshStandardMaterial>(), plates = new Map<string, MeshStandardMaterial>(), icicles: Mesh[] = [], { game, noise, models } = stage;
  // Hearts.
  for (const h of level.hearts) {
    // Old clear ice with the light deep inside; its hue tells the three apart.
    const g = new Group(), color = HEART_COLORS[h.id]!, hue = new Color(color).lerp(new Color(0xdff2f8), 0.12), m = iceMaterial(noise, { snow: 0, deep: hue.clone().multiplyScalar(0.55).getHex(), light: hue.getHex(), glow: 0.7, wet: 0.8, own: true, size: 0.28, dust: 0 }, models.photos);
    const shape = new OctahedronGeometry(0.42, 2), p = shape.attributes.position!, v = new Vector3();
    // Cut like a pebble that has been licked by water, not like a jewel.
    for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n); v.multiplyScalar(1 + Math.sin(v.x * 9 + v.y * 5) * 0.05 + Math.sin(v.z * 11 - v.y * 7) * 0.05 + (v.y < 0 ? v.y * -0.25 : 0)); p.setXYZ(n, v.x, v.y * 1.4, v.z * 0.86); }
    shape.computeVertexNormals(); g.add(new Mesh(shape, m), halo(color, 2.2));
    // Splinters that hang around it, too cold to fall.
    for (let n = 0; n < 7; n++) { const s = new Mesh(splinter, m), a = n * 0.9 + 0.3 * Math.sin(n * 5); s.position.set(Math.cos(a) * 0.68, Math.sin(a * 2.3) * 0.3, Math.sin(a) * 0.68); s.scale.set(0.05, 0.1 + (n % 3) * 0.05, 0.04); s.rotation.set(n, a, n * 2); g.add(s); }
    scene.add(g); hearts.set(h.id, g);
    stage.lamp(g.position, new Color(color).lerp(new Color(0xffffff), 0.35).getHex(), 4, () => (g.visible ? 1 : 0));
    if (!h.caged) { const stand = new Mesh(plate([1.1, 0.7, 1.1], h.at[0], 0.34), ice); stand.rotation.x = Math.PI; stand.position.set(h.at[0], h.at[1] + 0.3, h.at[2]); stage.add(stand); }
  }
  if (level.altar) {
  // Altar.
    const worn = new CylinderGeometry(0.92, 1.22, 1.1, 24, 6), q = worn.attributes.position!;
    // Six sides, worn round by many paws.
    for (let n = 0; n < q.count; n++) { const x = q.getX(n), z = q.getZ(n), a = Math.atan2(x, z), k = 0.97 - 0.07 * Math.abs(Math.sin(a * 3)) - (q.getY(n) > 0.5 ? 0.05 : 0) + Math.sin(q.getY(n) * 9 + a * 2) * 0.012; q.setXYZ(n, x * k, q.getY(n), z * k); }
    worn.computeVertexNormals();
    const altar = new Mesh(worn, iceMaterial(noise, { snow: 0.5, deep: 0x4f8ca9, light: 0xd2e5ec, glow: 0.08, wet: 0.6, own: true, size: 0.5, dust: 0.1 }, models.photos)); altar.position.set(level.altar[0], level.altar[1] + 0.5, level.altar[2]); stage.add(altar);
    const ring = new Mesh(new RingGeometry(2.06, 2.15, 6, 1), new MeshStandardMaterial({ color: 0x35596a, emissive: 0x9ed4e6, emissiveIntensity: 0.3, roughness: 0.25 })); ring.rotation.x = -Math.PI / 2; ring.position.set(level.altar[0], level.altar[1] + 0.02, level.altar[2]); scene.add(ring);
  }
  // Fish to eat.
  for (const at of level.fish) { const f = new Group(); for (const c of models.fish.children) if (c instanceof SkinnedMesh) f.add(new Mesh(c.geometry, c.material)); f.scale.setScalar(2.1); f.position.set(at[0], at[1] + 0.75, at[2]); scene.add(f); fish.push(f); }
  // Memory stones.
  // Dark granite that the ice has carried here, speckled, with snow on its head.
  const stone = stage.photo('sea-ice', { paint: 1, tint: 0x5d656b, size: 0.9, relief: 1.6, rough: 1.1, metal: 0, round: true, snow: 0.9, extra: 'albedo = mix(albedo, vec3(0.34, 0.37, 0.4), smoothstep(0.6, 0.75, grain) * 0.4);' });
  for (const s of level.stones) {
    const g = new Group(), rock = new Mesh(wornBox([1, 1.75, 0.45], 0.16, s.at[0]), stone);
    const mark = new MeshStandardMaterial({ color: 0x0b1c22, emissive: 0x9fdcec, emissiveIntensity: 0.8, roughness: 0.5 }); rock.position.y = 0.75; g.add(rock);
    for (const side of [-1, 1]) for (const [x, y, r] of [[0, 0.72, 0.17], [-0.2, 0.98, 0.07], [-0.07, 1.07, 0.07], [0.07, 1.07, 0.07], [0.2, 0.98, 0.07]] as const) { const d = new Mesh(new CircleGeometry(r, 18), mark); d.position.set(x, y, side * 0.23); if (side < 0) d.rotation.y = Math.PI; g.add(d); }
    g.position.set(s.at[0], s.at[1], s.at[2] + (s.id === 'stone-hall' ? 0 : 1.1)); g.rotation.y = Math.PI; stage.add(g); stones.set(s.id, mark);
  }
  // Slabs that sink under weight: worn steel in a frame, with light in the gap around them.
  const worn = stage.photo('tread', { size: 0.9, tint: 0xb8c2c8, snow: 0.3 });
  for (const p of level.plates) {
    const m = new MeshStandardMaterial({ color: 0x14252c, emissive: 0x8fd4ea, emissiveIntensity: 0.6, roughness: 0.4 }), x = (p.min[0] + p.max[0]) / 2, z = (p.min[2] + p.max[2]) / 2, slab = new Mesh(plate([1.72, 0.05, 1.72], 3, 0.06), worn), gap = new Mesh(new RingGeometry(1.2, 1.33, 4, 1, Math.PI / 4), m), frame = new Mesh(new RingGeometry(1.33, 1.46, 4, 1, Math.PI / 4), worn);
    slab.position.set(x, p.min[1] + 0.035, z); for (const r of [gap, frame]) { r.rotation.x = -Math.PI / 2; r.position.set(x, p.min[1] + 0.045, z); scene.add(r); } stage.add(slab); plates.set(p.id, m);
  }
  // Icicles that may fall: thick and heavy, unlike the thin fringes elsewhere.
  const heavy = iceMaterial(noise, { snow: 0, deep: 0x86b4c6, light: 0xe2eff4, glow: 0.1, wet: 1, own: true, size: 0.4, dust: 0 }, models.photos), spike = icicle(10, 14).scale(2.1, 1.9, 2.1).translate(0, 0.95, 0);
  for (const i of level.icicles) { const m = new Mesh(spike, heavy); m.position.set(...i.at); stage.add(m); icicles.push(m); }
  stage.each(({ time, eye }) => {
    for (const h of game.level.hearts) {
      const g = hearts.get(h.id)!, placed = game.placed.indexOf(h.id);
      g.visible = !game.carried.includes(h.id);
      if (placed >= 0) { const a = time * 0.7 + placed * 2.094; g.position.set(game.level.altar![0] + Math.sin(a) * 0.75, game.level.altar![1] + 1.9 + Math.sin(time * 1.4 + placed) * 0.1, game.level.altar![2] + Math.cos(a) * 0.75); g.scale.setScalar(0.62); }
      else g.position.set(h.at[0], h.at[1] + (h.caged ? 1.2 : 1.45) + Math.sin(time * 1.6) * 0.1, h.at[2]);
      g.rotation.y = time * 0.9;
    }
    fish.forEach((f, n) => { const at = game.level.fish[n]!; f.visible = !game.fish.has(n) && f.position.distanceToSquared(eye) < 1600; f.rotation.y = time * 1.3 + n; f.position.y = at[1] + 0.75 + Math.sin(time * 2 + n) * 0.08; });
    for (const [id, m] of stones) m.emissiveIntensity = game.stones.has(id) ? 0.12 : 0.75 + Math.sin(time * 2.4) * 0.3;
    for (const [id, m] of plates) m.emissiveIntensity = game.plates.has(id) ? 2 : 0.5 + Math.sin(time * 2) * 0.2;
    icicles.forEach((m, n) => { const i = game.icicles[n]!; m.visible = i.state !== 'gone'; m.position.set(i.at[0] + (i.state === 'shake' ? Math.sin(time * 80) * 0.04 : 0), i.y - 0.7, i.at[2]); });
  });
}
