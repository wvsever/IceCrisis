import { AddEquation, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CustomBlending, DoubleSide, Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUNE, type Game } from '../sim/game';
import type { V3 } from '../sim/solid';
import type { Stage } from './stage';
import { PAINT, sign, thing, type Kit } from './station-steel';
import { ring } from './station-tower';

const P = PAINT, ARM = 0.86, BLADE = 0.4;
const rotors = [0, 1, 2, 3].map((n): [number, number] => [Math.cos(n * 1.571 + 0.785) * ARM, Math.sin(n * 1.571 + 0.785) * ARM]);

/** Light in cold air. It lies over the picture and brightens it, so it shows on white snow as well as in the dark. */
const beam = (fragment: string) => new ShaderMaterial({
  transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { tone: { value: new Color() }, time: { value: 0 }, day: { value: 1 } },
  vertexShader: 'varying vec3 n, v, w; varying vec2 q; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; w = (modelMatrix * vec4(position, 1.)).xyz; q = uv; gl_Position = projectionMatrix * p; }',
  fragmentShader: `varying vec3 n, v, w; varying vec2 q; uniform vec3 tone; uniform float time, day; void main(){ float a; ${fragment} gl_FragColor = vec4(tone * a * mix(.55, 1.05, day), a * mix(.25, .8, day)); }`,
});
const CONE = `float e = abs(dot(normalize(n), normalize(v))), motes = .8 + .2 * sin(w.y * 2.3 - time * .7 + sin(w.x * 1.9 + time * .4) * 1.3) * sin(w.z * 2.1 + time * .3);
  a = pow(e, 1.35) * mix(.1, .5, pow(q.y, 2.6)) * motes * smoothstep(.4, 2.6, length(v)) * smoothstep(0., .07, q.y + .03);`;
const POOL = 'float r = length(q - .5) * 2.; a = .1 + .1 * (1. - r) + .62 * smoothstep(.84, .965, r) * smoothstep(1., .975, r);';

let smear: CanvasTexture | undefined;
/** A turning rotor as the eye sees it: a faint disc with two streaks. */
function smeared(): CanvasTexture {
  if (smear) return smear;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, d = x.createImageData(128, 128);
  for (let n = 0; n < 128 * 128; n++) { const a = (n % 128) - 63.5, b = Math.floor(n / 128) - 63.5, r = Math.hypot(a, b) / 63, s = Math.abs(Math.cos(Math.atan2(b, a))) ** 10; d.data[n * 4] = d.data[n * 4 + 1] = d.data[n * 4 + 2] = 215; d.data[n * 4 + 3] = r > 1 ? 0 : (46 + s * 105 + (r > 0.95 ? 40 : 0)) * Math.min(1, r * 5); }
  x.putImageData(d, 0, 0); smear = new CanvasTexture(c); smear.colorSpace = SRGBColorSpace; smear.center.set(0.5, 0.5); return smear;
}

/** Height of the floor under a point. */
export function floorBelow(game: Game, p: V3) { let y = -8; for (const b of game.level.boxes) if (b.on && p[0] > b.min[0] && p[0] < b.max[0] && p[2] > b.min[2] && p[2] < b.max[2] && b.max[1] < p[1]) y = Math.max(y, b.max[1]); return y; }

/** The company's guard drones, each with its searchlight. */
export function drones(stage: Stage, kit: Kit) {
  const { game, scene } = stage, map = smeared(), blur = new MeshStandardMaterial({ map, color: 0x565c60, transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.6 });
  const discs = mergeGeometries(rotors.map(([x, z]): BufferGeometry => new CircleGeometry(BLADE, 28).rotateX(-Math.PI / 2).translate(x, 0.175, z)));
  const all = game.level.drones.map(() => {
    const body = new Group(), eye = new MeshStandardMaterial({ color: 0x100a04, emissive: 0xffd9a0, emissiveIntensity: 5 });
    body.add(thing(kit, (p) => {
      // Housing: a tray with a cover, batteries behind, cooling ribs.
      p.box(P.dark, [0.5, 0.13, 0.82], [0, -0.02, 0]).box(P.yellow, [0.42, 0.1, 0.5], [0, 0.09, 0.06]).put(P.yellow, new SphereGeometry(0.25, 18, 8, 0, 7, 0, 1.57).scale(0.84, 0.42, 1.05), new Matrix4().makeTranslation(0, 0.13, 0.1));
      p.box(P.black, [0.36, 0.17, 0.26], [0, 0.09, -0.32]).box(P.zinc, [0.24, 0.02, 0.03], [0, 0.19, -0.32]); for (let n = 0; n < 5; n++) p.box(P.dark, [0.52, 0.02, 0.022], [0, 0.055, -0.12 + n * 0.09]);
      for (const [x, z] of rotors) {
        p.rod(P.black, [x * 0.2, 0, z * 0.3], [x, 0.03, z], 0.032, 10).rod(P.dark, [x, -0.05, z], [x, 0.1, z], 0.075, 14).rod(P.zinc, [x, 0.1, z], [x, 0.155, z], 0.062, 14).rod(P.black, [x, 0.155, z], [x, 0.19, z], 0.03, 8);
        ring(p, P.dark, [x, 0.16, z], [0, 1, 0], BLADE + 0.035, 0.014, 26); for (let k = 0; k < 3; k++) { const a = k * 2.094 + Math.atan2(z, x); p.rod(P.dark, [x, 0.02, z], [x + Math.cos(a) * (BLADE + 0.035), 0.155, z + Math.sin(a) * (BLADE + 0.035)], 0.008, 5); }
        p.box(z < 0 ? P.white.under(3) : x > 0 ? P.red.under(3) : P.green.under(3), [0.05, 0.025, 0.05], [x, -0.066, z]);
      }
      // Skids, aerials, camera yoke.
      for (const x of [-0.27, 0.27]) { p.rod(P.dark, [x, -0.42, -0.36], [x, -0.42, 0.36], 0.018, 8); for (const z of [-0.2, 0.2]) p.rod(P.dark, [x * 0.8, -0.06, z], [x, -0.42, z], 0.015, 7); }
      for (const x of [-0.12, 0.12]) p.rod(P.black, [x, 0.2, -0.38], [x * 1.4, 0.44, -0.46], 0.009, 5); p.rod(P.white, [0, 0.2, -0.16], [0, 0.31, -0.16], 0.05, 12, 0.035);
      p.rod(P.zinc, [0, -0.08, 0.06], [0, -0.15, 0.06], 0.09, 14).box(P.dark, [0.34, 0.035, 0.09], [0, -0.16, 0.06]); for (const x of [-0.155, 0.155]) p.box(P.dark, [0.028, 0.2, 0.08], [x, -0.24, 0.06]);
      p.rod(P.black, [0, -0.35, 0.06], [0, -0.17, 0.06], 0.125, 18, 0.1).rod(P.black, [0, -0.2, 0.2], [0, -0.2, 0.42], 0.035, 10).box(P.dark, [0.11, 0.1, 0.16], [0, -0.2, 0.2]);
      for (const x of [-1, 1]) sign(kit, p, 'nine', [x * 0.254, 0.0, -0.02], [x, 0, 0], 0.11); sign(kit, p, 'hazard', [0, -0.02, 0.413], [0, 0, 1], 0.48, 0.1);
    }));
    const lens = new Mesh(new SphereGeometry(0.108, 16, 8, 0, 7, 1.57, 1.6), eye), blades = new Mesh(discs, blur); lens.position.set(0, -0.335, 0.06); lens.scale.y = 0.5;
    const still = thing(kit, (p) => { for (const [n, [x, z]] of rotors.entries()) for (const k of [0, 1]) p.put(P.black, new CircleGeometry(1, 3).rotateX(-Math.PI / 2).scale(BLADE * 0.92, 1, 0.035), new Matrix4().makeRotationY(n * 0.9 + k * Math.PI).setPosition(x, 0.175, z)); }, false);
    body.add(lens, blades, still);
    const cone = new Mesh(new ConeGeometry(TUNE.sight, 1, 48, 1, true), beam(CONE)), pool = new Mesh(new CircleGeometry(TUNE.sight, 64), beam(POOL)); pool.rotation.x = -Math.PI / 2;
    cone.renderOrder = 3; pool.renderOrder = 2; scene.add(body, cone, pool); const light = new Vector3(); stage.lamp(light, 0xffcf94, 7);
    return { body, light, cone, pool, blades, still, eye, last: [0, 0] as [number, number], yaw: 0, lean: 0 };
  });
  const colors = { stun: new Color(0x5aa8e0), sees: new Color(0xff2c10), watch: new Color(0xffb45a) };
  stage.each(({ time, seconds, effects }) => {
    map.rotation = (time * 23) % 6.283;
    all.forEach((d, n) => {
      const s = game.drones[n]!, off = game.powerOff, stun = s.stun > 0, ground = floorBelow(game, s.at), color = stun ? colors.stun : s.sees > 0 ? colors.sees : colors.watch, dx = s.at[0] - d.last[0], dz = s.at[2] - d.last[1];
      d.last = [s.at[0], s.at[2]];
      const speed = seconds > 0 ? Math.min(4, Math.hypot(dx, dz) / seconds) : 0; if (speed > 0.3) { const to = Math.atan2(dx, dz) - d.yaw; d.yaw += Math.atan2(Math.sin(to), Math.cos(to)) * (1 - Math.exp(-seconds * 2.5)); }
      d.lean = MathUtils.damp(d.lean, off || stun ? 0 : speed * 0.05, 3, seconds);
      d.body.position.set(s.at[0], s.at[1] + (off ? 0 : Math.sin(time * 3 + n) * 0.06), s.at[2]); d.body.rotation.set(d.lean, d.yaw, stun ? Math.sin(time * 22) * 0.2 : off ? 0.25 : Math.sin(time * 1.3 + n * 2) * 0.03, 'YXZ');
      d.light.set(s.at[0], s.at[1] - 1.3, s.at[2]); // Under it, or the lamp would burn out its own housing.
      d.blades.visible = !off; d.still.visible = off; d.eye.emissive.set(off ? 0x000000 : color); d.eye.emissiveIntensity = 6;
      d.cone.visible = d.pool.visible = !off && !stun;
      const top = s.at[1] - 0.34, h = top - ground; d.cone.scale.y = h; d.cone.position.set(s.at[0], ground + h / 2, s.at[2]); d.pool.position.set(s.at[0], ground + 0.075, s.at[2]);
      for (const m of [d.cone, d.pool]) { const u = (m.material as ShaderMaterial).uniforms; u.tone!.value.copy(color); u.time!.value = time + n * 9; u.day!.value = Math.min(1, stage.scene.environmentIntensity * 2.6); }
      if (stun && Math.random() < 0.4) effects.sparkle(s.at, new Color(0x80c8ff), 1);
    });
  });
}
