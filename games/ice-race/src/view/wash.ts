/**
 * The water that the icebreaker leaves and the ice that it is about to break: a white and turquoise wash behind the screws that calms down into a track of
 * slush, foam along the hull, and ahead of the bow a sheet of thin new ice that cracks into plates. One flat sheet on the water, lit like everything else.
 */
import { Mesh, PlaneGeometry, type Object3D, type Vector3 } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { abs, cameraViewMatrix, dot, exp, float, Fn, If, Loop, max, min, mix, modelWorldMatrix, normalize, normalViewGeometry, positionGeometry, positionWorld, pow, property, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { SHIP } from '../sim/passage.ts';
import type { Obstacle } from '../sim/track.ts';
import { beam, fromShip, hull, powerAt, sail, SAILING } from './brash.ts';
import { clouds } from '../../../../arctic-engine/ice/frozen.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import type { Ground, Traffic } from './setting.ts';
import { CRUMB, DROP, MIST } from './jets.ts';
import type { Spray } from './spray.ts';
import { waveTexture } from '../../../../arctic-engine/water/water-waves.ts';
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>;
/** The sheet reaches this far behind the stern, ahead of the bow and to both sides, in metres. */
const BEHIND = 105, AHEAD = 34, ASIDE = 17;
/** How far the thin ice lies ahead of the bow. */
const SHEET = 27;
/** Metres that it lies above the water. Enough at the lowest look over it, and too little to be seen. */
const LIFT = 0.02;

/** Two numbers from 0 to 1 for a cell. */
const random2 = (c: Vec2) => sin(vec2(c.dot(vec2(127.1, 311.7)), c.dot(vec2(269.5, 183.3)))).mul(43758.5453).fract() as Vec2;
/** Plates of broken ice: x how far it is to the nearest crack, in cells; yz two numbers of the plate's own. */
const plates = Fn(([p]: [Vec2]) => {
  const cell = p.floor().toVar(), at = p.fract().toVar(), near = float(9).toVar(), to = vec2(0).toVar(), which = vec2(0).toVar(), edge = float(9).toVar();
  const each = (body: (o: Vec2) => void) => Loop({ start: -1, end: 1, condition: '<=', name: 'py', type: 'int' } as never, { start: -1, end: 1, condition: '<=', name: 'px', type: 'int' } as never, (({ px, py }: { px: Node<'int'>; py: Node<'int'> }) => { body(vec2(float(px), float(py)) as Vec2); }) as never);
  each((o) => { const d = o.add(random2(cell.add(o) as Vec2).mul(0.86).add(0.07)).sub(at).toVar(), l = d.dot(d).toVar(); If(l.lessThan(near), () => { near.assign(l); to.assign(d); which.assign(cell.add(o)); }); });
  each((o) => { const d = o.add(random2(cell.add(o) as Vec2).mul(0.86).add(0.07)).sub(at).toVar(), apart = d.sub(to).toVar(); If(apart.dot(apart).greaterThan(1e-4), () => { edge.assign(min(edge, d.add(to).mul(0.5).dot(apart.normalize()))); }); });
  return vec3(edge, random2(which.add(17.3) as Vec2));
});

export class Wash {
  readonly root: Object3D;
  private readonly time = shared(0);
  private readonly spray: Spray;
  private due = 0;

  constructor({ spray, waves }: Pick<Ground, 'spray' | 'waves'>) {
    this.spray = spray;
    const long = SHIP.long * 2 + BEHIND + AHEAD, g = new PlaneGeometry(long, ASIDE * 2, Math.ceil(long / 0.6), Math.ceil((ASIDE * 2) / 0.6)); g.rotateX(-Math.PI / 2); g.translate((AHEAD - BEHIND) / 2, LIFT, 0);
    const mesh = new Mesh(g, this.material(waves)); mesh.name = 'wash'; mesh.receiveShadow = true; mesh.renderOrder = 0.5; mesh.userData.moves = true; this.root = mesh;
  }

  private material(waves: Ground['waves']) {
    const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), time = this.time as unknown as Float, froth = waveTexture(), soft = clouds(); m.name = 'wash';
    const rough = property('float', 'washRough'), air = property('vec3', 'washAir'), slope = property('vec2', 'washSlope'), wave = varying(vec3(0), 'washWave');
    m.positionNode = Fn(() => { const w = waves(modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz as Vec2).toVar(); (wave as unknown as { assign(v: Node): void }).assign(w); return positionGeometry.add(vec3(0, w.x, 0)); })();
    m.colorNode = Fn(() => {
      const p = positionWorld.xz.toVar(), q = fromShip(p as Vec2).toVar(), h = hull(q as Vec2).toVar(), aft = q.x.negate().sub(SHIP.long).toVar(), side = abs(q.y).toVar(), pace = SAILING.power, forward = SAILING.at.zw;
      // The white of the screws runs away behind the ship; what is older floats where it is and only turns a little.
      const run = p.add(forward.mul(time.mul(1.5))).toVar(), wide = texture(soft, p.mul(0.035).add(time.mul(0.0016))).toVar(), fine = texture(soft, p.mul(0.31).add(wide.xy.mul(0.12))).toVar();
      const bent = p.add(wide.xy.sub(0.5).mul(2.6)).add(vec2(sin(p.y.mul(0.35).add(time.mul(0.21))), sin(p.x.mul(0.31).sub(time.mul(0.17)))).mul(0.3)).toVar();
      const lace = texture(froth, bent.mul(0.13)).b.mul(0.55).add(texture(froth, vec2(bent.y, bent.x.negate()).mul(0.37)).b.mul(0.45)).toVar();
      const boilA = texture(froth, run.mul(0.085).add(wide.xy.mul(0.2))).toVar(), boilB = texture(froth, vec2(run.y, run.x).mul(0.24)).toVar(), boil = boilA.b.mul(0.5).add(boilB.b.mul(0.5)).toVar();
      /** Froth that covers about this share of the water. */
      const covered = (share: Node, from: Node) => { const s = (share as Float).clamp(0, 1).mul(0.86).toVar(); return smoothstep(s.oneMinus().sub(0.05), s.oneMinus().add(0.2), from as Float).mul(smoothstep(0, 0.06, s)); };

      // The track: as wide as the ship, wandering a little, and fading with the time since it was broken.
      const edge = side.sub(wide.z.sub(0.5).mul(5)).sub(9.1).sub(max(aft, 0).mul(0.018)).toVar(), inside = smoothstep(1.2, -1.4, edge).toVar(), begun = smoothstep(-3, 1.5, aft).toVar(), young = exp(max(aft, 0).div(-21)).mul(pace).toVar(), old = exp(max(aft, 0).div(-42)).mul(smoothstep(BEHIND, BEHIND * 0.55, aft)).toVar();
      const jets = exp(pow(side.sub(4.4).div(min(max(aft, 0).mul(0.09).add(2.1), 5)), 2).negate()).toVar();
      const white = covered(exp(max(aft, 0).div(-38)).mul(pace).mul(jets.mul(0.55).add(0.72)), boil).mul(begun).mul(inside).toVar();
      // Milky with air, and green blue, as the light comes back from the bubbles.
      const milk = begun.mul(inside).mul(max(young, old.mul(0.55))).toVar();
      // Slush: ground ice in torn streaks that pulls itself together the older it gets.
      const mush = begun.mul(inside).mul(covered(old.mul(0.56).add(0.24).mul(smoothstep(BEHIND, BEHIND * 0.5, aft)).add(smoothstep(-2.4, -0.4, edge).mul(old).mul(0.3)), lace.mul(0.75).add(fine.z.mul(0.25)))).mul(young.oneMinus()).toVar();

      // Along the hull, and before all at the bow, where the ice is ground to foam.
      const front = smoothstep(14, 40, q.x).toVar(), rub = covered(smoothstep(mix(1.1, 2.5, front), 0.05, h.x).mul(pace).mul(mix(0.55, 0.95, front)), boil.mul(0.6).add(lace.mul(0.4))).mul(smoothstep(-0.8, -0.2, h.x)).toVar();

      // New ice ahead of the bow. Near the hull it is broken into plates that drift apart; farther out only cracks run through it.
      const ahead = q.x.sub(SHIP.long).toVar(), away = max(h.x, 0).toVar(), broken = smoothstep(13, 1, away).toVar(), rim = float(SHEET).sub(ahead).add(wide.z.sub(0.5).mul(22)).toVar(), flank = float(11.4).sub(side).add(wide.x.sub(0.5).mul(7)).toVar();
      const lies = smoothstep(0, 5, rim).mul(smoothstep(0, 2.4, flank)).mul(smoothstep(-20, -8, ahead)).toVar(), ice = float(0).toVar(), own = vec2(0.5).toVar(), crushed = float(0).toVar();
      If(lies.greaterThan(0.001).and(h.x.greaterThan(-0.3)), () => {
        const warped = p.add(wide.xy.sub(0.5).mul(1.8)).add(fine.xy.sub(0.5).mul(0.22)).toVar(), large = plates(warped.mul(0.36) as Vec2).toVar(), small = plates(warped.mul(1.05).add(7) as Vec2).toVar();
        // The gaps get wider towards the bow, and more of the plates are gone at the outer edge.
        const gap = mix(0.007, 0.2, broken.mul(broken)).add(lies.oneMinus().mul(0.3)).toVar(), split = smoothstep(0.35, 0.8, broken.add(large.y.sub(0.5).mul(0.7))).toVar();
        const whole = smoothstep(gap, gap.add(0.035), large.x), parts = smoothstep(gap.mul(0.9), gap.mul(0.9).add(0.07), small.x);
        ice.assign(whole.mul(mix(1, parts, split)).mul(smoothstep(0.02, 0.3, lies.add(large.z.sub(0.5).mul(0.5))))); own.assign(mix(large.yz, small.yz, split));
        crushed.assign(smoothstep(gap.add(0.05), gap, large.x).mul(broken).mul(0.6));
      });
      const slab = ice.mul(rub.oneMinus()).toVar(), foam = max(white, rub).toVar();
      const mushy = max(mush.mul(0.75), crushed.mul(lies)).mul(foam.oneMinus()).toVar();

      const turquoise = mix(vec3(0.014, 0.13, 0.15), vec3(0.13, 0.5, 0.52), young.mul(0.75).add(jets.mul(young).mul(0.4)).clamp(0, 1));
      const grey = mix(vec3(0.2, 0.29, 0.35), vec3(0.6, 0.68, 0.75), smoothstep(0.35, 0.75, own.x.mul(0.45).add(wide.z.mul(0.3)).add(fine.z.mul(0.3)))).add(fine.w.mul(0.12)), slush = mix(vec3(0.34, 0.45, 0.5), vec3(0.62, 0.7, 0.75), fine.z);
      const c = turquoise.toVar(); c.assign(mix(c, slush, mushy)); c.assign(mix(c, grey, slab)); c.assign(mix(c, vec3(0.74, 0.81, 0.85), foam));
      const much = max(max(max(milk.mul(0.88), mushy.mul(0.9)), slab.mul(0.93)), foam.mul(0.96)).toVar();
      rough.assign(mix(mix(0.24, 0.8, max(mushy, foam)), mix(0.34, 0.8, smoothstep(0.4, 0.7, own.x)), slab));
      // Light that the bubbles below the surface send back up.
      air.assign(vec3(0.02, 0.125, 0.13).mul(young).mul(begun).mul(inside).mul(boil.mul(0.8).add(0.3)).mul(foam.oneMinus()).mul(NOW.through.add(0.35)));
      // The boiling water stands in domes; the plates are tipped, most of all close to the bow.
      slope.assign(boilA.xy.sub(0.5).mul(young.mul(1.6)).add(boilB.xy.sub(0.5).mul(young.mul(0.9).add(rub.mul(0.6)))).add(fine.xy.sub(0.5).mul(0.35)).mul(slab.oneMinus()).add(own.sub(0.5).mul(slab).mul(broken.mul(0.34).add(0.02))));
      return vec4(c, much);
    })();
    m.maskNode = positionWorld.y.greaterThan(-1);
    m.roughnessNode = rough; m.emissiveNode = air;
    m.normalNode = Fn(() => { const n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(slope.x.add(wave.y), 0, slope.y.add(wave.z), 0)).xyz.toVar(); return normalize(n.sub(v.sub(n.mul(dot(v, n))))); })();
    return m;
  }

  update(time: number, seconds: number, eye: Vector3, _height: number, traffic: Traffic, ship: Obstacle) {
    sail(ship, traffic.tick); this.time.value = time % 3600; this.root.position.set(ship.x, 0, ship.z); this.root.rotation.y = Math.atan2(-ship.az, ship.ax);
    // Now and then a plate gives way under the bow and throws up water on one side.
    const power = powerAt(traffic.tick); if (seconds <= 0 || power < 0.5 || Math.hypot(eye.x - ship.x, eye.z - ship.z) > 170) return;
    this.due -= seconds; if (this.due > 0) return; this.due = 0.9 + Math.random() * 2.6;
    const side = Math.random() < 0.5 ? 1 : -1, hard = 0.5 + Math.random();
    for (let n = 0; n < 5; n++) {
      const along = 34 + n * 3.4 + Math.random() * 3, off = side * (beam(along) + 0.25), out = (1 + Math.random() * 1.2) * hard, { ax, az } = ship;
      const from = { x: ship.x + ax * along - az * off, y: 0.12, z: ship.z + az * along + ax * off, mx: ax * 0.6, mz: az * 0.6, carry: 1, ax: ax * 2, az: az * 2, ox: -az * side * out, oz: ax * side * out, wide: 0.3, loose: 0.8 };
      this.spray.jet({ ...from, kind: DROP, count: 90 * hard, up: 1.4 + 2 * hard, size: 0.04, life: 1 });
      this.spray.jet({ ...from, kind: CRUMB, count: 5 * hard, up: 1.2 + 1.2 * hard, size: 0.09, life: 1.1 });
      this.spray.jet({ ...from, kind: MIST, count: 1.2 * hard, up: 0.8, size: 0.6, life: 1.6 });
    }
  }
}
