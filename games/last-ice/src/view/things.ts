import { AdditiveBlending, CanvasTexture, CircleGeometry, Color, Group, IcosahedronGeometry, Mesh, RingGeometry, SkinnedMesh, Sprite, SpriteMaterial, type BufferGeometry, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glowTexture } from './effects';
import { type Stage } from './stage';
import { iceMaterial } from './materials';
import { named, Solid } from './solid';
import { mix, smoothstep, vec3 } from './tsl';
import type { Extra } from './photos';
import { altar, BOWLS, carved, menhir, pebble } from './nature-carve';
import { chunk, icicle, rough, wornBox } from './terrain';

export const HEART_COLORS: Record<string, number> = { 'heart-weights': 0x9fe8ff, 'heart-water': 0x54f0d0, 'heart-station': 0xb9a8ff, 'breaker-engine': 0xffb547, 'breaker-bridge': 0xffb547, 'breaker-mast': 0xffb547, 'breaker-boathouse': 0xffb547, 'breaker-stack': 0xffb547, 'breaker-ship': 0xffb547 };

/** Frost at the bottom of a carving: thick in the middle, ragged at the rim. */
function rimeTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, d = x.createImageData(64, 64);
  for (let k = 0; k < 4096; k++) { const u = k % 64, v = Math.floor(k / 64), r = Math.hypot(u - 31.5, v - 31.5) / 32, n = rough(u * 0.5, 3, v * 0.5) * 0.6 + rough(u * 1.7, 9, v * 1.7) * 0.4, a = Math.max(0, Math.min(1, (1.02 - r - n * 0.45) * 3)) * (0.35 + n * 0.75) * 255; d.data.set([a, a, a, 255], k * 4); }
  x.putImageData(d, 0, 0); return new CanvasTexture(c);
}
/** A small flash of light with four thin rays. */
function starTexture(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, d = x.createImageData(64, 64);
  for (let k = 0; k < 4096; k++) { const u = (k % 64 - 31.5) / 32, v = (Math.floor(k / 64) - 31.5) / 32, r = Math.hypot(u, v); d.data.set([255, 255, 255, 255 * Math.min(1, Math.exp(-r * r * 60) + (Math.exp(-Math.abs(u) * 42) + Math.exp(-Math.abs(v) * 42)) * Math.max(0, 1 - r) ** 3 * 0.55)], k * 4); }
  x.putImageData(d, 0, 0); return new CanvasTexture(c);
}

/** Pale flecks in granite. */
const SPECKLED: Extra = ({ albedo, grain }) => { albedo.assign(mix(albedo, vec3(0.34, 0.37, 0.4), smoothstep(0.6, 0.75, grain).mul(0.4))); };

/** What she finds: hearts, altar, fish, memory stones, plates and icicles. */
export function things(stage: Stage, ice: Material) {
  const { level } = stage.game, glow = glowTexture(), scene = stage.scene;
  const rime = rimeTexture(), star = starTexture(), halo = (color: number, size: number, opacity = 0.3) => { const s = new Sprite(new SpriteMaterial({ name: 'halo', map: glow, color, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity })); s.scale.setScalar(size); return s; };
  const splinter = chunk(4, 0), hearts = new Map<string, Group>(), fish: Object3D[] = [], stones = new Map<string, Solid>(), plates = new Map<string, Solid>(), icicles: Mesh[] = [], { game, noise, models } = stage;
  // Hearts.
  for (const h of level.hearts) {
    // Old clear ice with the light deep inside; its hue tells the three apart.
    const g = new Group(), color = HEART_COLORS[h.id]!, hue = new Color(color).lerp(new Color(0xdff2f8), 0.25), look = { snow: 0, deep: hue.clone().multiplyScalar(0.4).getHex(), light: new Color(0xffffff).lerp(hue, 0.35).getHex(), glow: 0.32, wet: 1, own: true, size: 0.3, dust: 0, clear: 1 }, m = iceMaterial(noise, look, models.photos), shell = iceMaterial(noise, look, models.photos); shell.transparent = true; shell.opacity = 0.62;
    // Cut like a pebble that has been licked by water, not like a jewel.
    const core = new Mesh(pebble(0.2, new IcosahedronGeometry(1, 4)), new Solid({ color: 0x0a1418, emissive: color, emissiveIntensity: 1.5, roughness: 0.4 })), body = new Mesh(pebble(0.44, new IcosahedronGeometry(1, 12)), shell); core.rotation.set(0.4, 0.9, 0.3); body.renderOrder = 2;
    g.add(core, body, halo(color, 1.7, 0.2));
    // Splinters that hang around it, too cold to fall.
    for (let n = 0; n < 5; n++) { const s = new Mesh(splinter, m), a = n * 0.9 + 0.3 * Math.sin(n * 5); s.position.set(Math.cos(a) * 0.68, Math.sin(a * 2.3) * 0.3, Math.sin(a) * 0.68); s.scale.set(0.05, 0.1 + (n % 3) * 0.05, 0.04); s.rotation.set(n, a, n * 2); g.add(s); }
    scene.add(g); hearts.set(h.id, g);
    stage.lamp(g.position, new Color(color).lerp(new Color(0xffffff), 0.35).getHex(), 4, () => (!g.visible ? 0 : game.placed.includes(h.id) ? 0.1 : 1));
    if (!h.caged) { const stand = new Mesh(wornBox([1.05, 0.72, 0.95], 0.2, h.at[0], 0.08), ice); stand.rotation.y = 0.4; stand.position.set(h.at[0], h.at[1] + 0.3, h.at[2]); stage.add(stand); }
  }
  if (level.altar) {
    // A carved block with a bowl for each heart.
    const block = new Mesh(altar(), iceMaterial(noise, { snow: 0.75, deep: 0x3f7f9f, light: 0xd2e5ec, glow: 0.05, wet: 0.85, own: true, size: 0.6, dust: 0.1, clear: 1 }, models.photos)); block.position.set(...level.altar); stage.add(block);
  }
  // Fish to eat.
  for (const at of level.fish) { const f = new Group(); for (const c of models.fish.children) if (c instanceof SkinnedMesh) f.add(new Mesh(c.geometry, c.material)); f.scale.setScalar(2.1); fish.push(f); f.position.set(...at);
    // They lie where the birds or the waves have left them; in the water they swim.
    const n = fish.length, swims = level.water.some((w) => at[0] > w.min[0] && at[0] < w.max[0] && at[1] < w.max[1] && at[2] > w.min[2] && at[2] < w.max[2]), glint = new Sprite(new SpriteMaterial({ name: 'halo', map: star, color: 0xe4f4ff, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    f.userData = { swims, glint, seed: n * 2.4 }; scene.add(glint); stage.add(f);
    if (!swims) { f.rotation.set(0, n * 2.4, 0); f.rotateZ(n % 2 ? 1.42 : -1.42); f.rotateX(-0.05); f.position.y = at[1] + 0.055; } }
  // Memory stones.
  // Dark granite that the ice has carried here, speckled, with snow on its head.
  const stone = stage.photo('sea-ice', { paint: 1, tint: 0x5d656b, size: 0.9, relief: 1.6, rough: 1.1, metal: 0, round: true, snow: 0.9, extra: SPECKLED });
  const snowy = iceMaterial(noise, { snow: 4, clear: 0, dust: 0, own: true }, models.photos);
  for (const s of level.stones) {
    const g = new Group(), rock = new Mesh(menhir(Math.abs(s.at[0] % 7)), stone);
    // Light glows in the frost at the bottom of the carved paw.
    const mark = new Solid({ color: 0x86a7b2, emissive: 0x7fc4da, emissiveIntensity: 0.8, roughness: 0.8, map: rime, emissiveMap: rime, alphaMap: rime, transparent: true }); rock.position.y = 0.75; g.add(rock);
    const drift = new Mesh(pebble(1, new IcosahedronGeometry(1, 5)), snowy); drift.scale.set(0.95, 0.09, 0.62); drift.position.y = 0.01; g.add(drift);
    const paws: BufferGeometry[] = []; for (const side of [-1, 1]) for (const [x, y, w, h, t] of [[0, 0.79, 0.13, 0.095, 0], [-0.198, 1.01, 0.034, 0.052, 0.4], [-0.073, 1.1, 0.04, 0.06, 0.12], [0.073, 1.1, 0.04, 0.06, -0.12], [0.198, 1.01, 0.034, 0.052, -0.4]] as const) { const d = new Mesh(new CircleGeometry(1, 20), mark); d.position.set(x * side, y, side * 0.187); d.scale.set(w * 1.55, h * 1.5, 1); d.rotation.z = t; if (side < 0) { d.rotation.y = Math.PI; } d.updateMatrix(); paws.push(d.geometry.applyMatrix4(d.matrix)); }
    g.add(new Mesh(mergeGeometries(paws), mark));
    g.position.set(s.at[0], s.at[1], s.at[2] + (s.id === 'stone-hall' ? 0 : 1.1)); g.rotation.y = Math.PI; stage.add(g); stones.set(s.id, mark);
  }
  // Slabs that sink under weight: worn steel in a frame, with light in the gap around them.
  const worn = stage.photo('tread', { size: 0.9, tint: 0xb8c2c8, snow: 0.3 });
  // In the old hall they are slabs of dark ice with a paw, in a worn curb.
  const slabIce = iceMaterial(noise, { snow: 1, deep: 0x1f4f66, light: 0x8fb4c2, glow: 0.03, wet: 0.7, own: true, size: 0.5, dust: 0.1, clear: 1 }, models.photos), old = level.id === 1;
  for (const p of level.plates) {
    const m = new Solid({ color: 0x14252c, emissive: 0x8fd4ea, emissiveIntensity: 0.6, roughness: 0.4 }), x = (p.min[0] + p.max[0]) / 2, z = (p.min[2] + p.max[2]) / 2, y = p.min[1], slab = new Mesh(old ? carved([1.66, 1.66, 0.16], 0.03, x, -0.08, 0.6, 0.035, 0.04) : wornBox([1.72, 0.09, 1.72], 0.02, 3), old ? slabIce : worn), gap = new Mesh(new RingGeometry(1.19, 1.25, 4, 1, Math.PI / 4), m);
    if (old) { slab.rotation.x = -Math.PI / 2; slab.rotation.z = Math.PI; } slab.position.set(x, y + (old ? -0.03 : 0.02), z); gap.rotation.x = -Math.PI / 2; gap.position.set(x, y + 0.035, z); scene.add(gap); stage.add(slab); plates.set(p.id, m);
    for (const [n, [dx, dz]] of ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).entries()) { const curb = new Mesh(wornBox([1.98, 0.16, 0.15], old ? 0.045 : 0.015, n + x, 0.05), old ? slabIce : worn); curb.position.set(x + dx * 0.965, y - 0.025, z + dz * 0.965); curb.rotation.y = dx ? Math.PI / 2 : 0; stage.add(curb); }
  }
  // Icicles that may fall: thick and heavy, unlike the thin fringes elsewhere.
  const heavy = iceMaterial(noise, { snow: 0, deep: 0x86b4c6, light: 0xe2eff4, glow: 0.1, wet: 1, own: true, size: 0.4, dust: 0 }, models.photos), spike = icicle(18, 26).scale(2.1, 1.9, 2.1).translate(0, 0.95, 0);
  named('thing', { heavy, snowy, slabIce }); for (const i of level.icicles) { const m = new Mesh(spike, heavy); m.position.set(...i.at); stage.add(m); icicles.push(m); }
  stage.each(({ time, eye }) => {
    for (const h of game.level.hearts) {
      const g = hearts.get(h.id)!, placed = game.placed.indexOf(h.id);
      g.visible = !game.carried.includes(h.id);
      if (placed >= 0) { const a = placed * 2.094; g.position.set(game.level.altar![0] + Math.sin(a) * BOWLS, game.level.altar![1] + 1.42 + Math.sin(time * 1.1 + placed * 2) * 0.03, game.level.altar![2] + Math.cos(a) * BOWLS); g.scale.setScalar(0.6); }
      else g.position.set(h.at[0], h.at[1] + (h.caged ? 1.2 : 1.45) + Math.sin(time * 1.6) * 0.1, h.at[2]);
      g.rotation.y = time * 0.5;
    }
    fish.forEach((f, n) => { const at = game.level.fish[n]!; const { swims, glint, seed } = f.userData as { swims: boolean; glint: Sprite; seed: number }, away = f.position.distanceTo(eye); f.visible = !game.fish.has(n) && away < 45;
      if (swims) { f.position.set(at[0] + Math.cos(time * 0.8 + n) * 0.25, at[1] + 0.45 + Math.sin(time * 1.3 + n) * 0.08, at[2] - Math.sin(time * 0.8 + n) * 0.25); f.rotation.set(0, time * 0.8 + n + Math.PI + Math.sin(time * 7) * 0.12, Math.sin(time * 1.7) * 0.1); }
      // A short flash now and then on the wet scales, wandering along the body.
      const beat = (time * 0.55 + seed) % 1, flash = Math.max(0, 1 - Math.abs(beat - 0.24) * 4.4), along = Math.sin(Math.floor(time * 0.55 + seed) * 5.1) * 0.24; glint.visible = f.visible && flash > 0;
      glint.position.set(0, 0, along * 0.5).applyMatrix4(f.matrixWorld); glint.position.y += 0.06; glint.position.lerp(eye, Math.min(0.1, 0.25 / away)); (glint.material as SpriteMaterial).opacity = flash * 0.85; glint.scale.setScalar((0.22 + away * 0.018) * (0.6 + flash * 0.4)); });
    for (const [id, m] of stones) m.emissiveIntensity = game.stones.has(id) ? 0.1 : 0.7 + Math.sin(time * 2.4) * 0.25;
    for (const [id, m] of plates) m.emissiveIntensity = game.plates.has(id) ? 2.2 : 0.7 + Math.sin(time * 2) * 0.25;
    icicles.forEach((m, n) => { const i = game.icicles[n]!; m.visible = i.state !== 'gone'; m.position.set(i.at[0] + (i.state === 'shake' ? Math.sin(time * 80) * 0.04 : 0), i.y - 0.7, i.at[2]); });
  });
}
