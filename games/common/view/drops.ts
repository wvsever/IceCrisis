import { Color, Group, Sprite } from 'three';
import { atan, cameraPosition, cameraViewMatrix, float, Fn, hash, instanceIndex, length, mod, positionView, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { SpriteNodeMaterial, type Node } from 'three/webgpu';
import { seaTime } from './swell.ts';

type F = Node<'float'>; type V3 = Node<'vec3'>;
const round = () => smoothstep(0.5, 0.18, length(uv().sub(0.5)));
/** Snow in a box that goes with the camera. It is thin close to the eye, so it never hides the ice ahead. */
export class Snow {
  readonly sprite: Sprite; readonly amount = uniform(0.2); private readonly wind = uniform(new Color(0.4, 0, 0.2)); /** How far a flake is drawn out along the wind. */ private readonly long = uniform(1); private readonly most: number;
  constructor(most = 9000) {
    this.most = most; const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false }), size = vec3(46, 20, 46), n = instanceIndex as unknown as F;
    const seed = vec3(hash(n), hash(n.add(7919)), hash(n.add(15485))), fall = hash(n.add(3571)).mul(0.6).add(0.9);
    m.positionNode = Fn(() => { const drift = vec3(this.wind.r as unknown as F, fall.negate(), this.wind.b as unknown as F).mul(seaTime.mul(1.4)), sway = vec3(seaTime.add(seed.x.mul(40)).sin().mul(0.4), 0, seaTime.mul(0.8).add(seed.z.mul(40)).cos().mul(0.4)); return mod(seed.mul(size).add(drift).add(sway).sub(cameraPosition), size).sub(size.mul(0.5)).add(cameraPosition); })() as unknown as V3;
    // In a storm the flakes are streaks that lie along the wind as you see it.
    const blown = cameraViewMatrix.mul(vec4(this.wind.r as unknown as F, fall.negate(), this.wind.b as unknown as F, 0)).xy, size1 = hash(n.add(911)).mul(0.03).add(0.022);
    m.rotationNode = atan(blown.y, blown.x) as unknown as F; m.scaleNode = vec2(size1.mul(this.long), size1) as unknown as V3;
    m.colorNode = Fn(() => { const far = length(positionView); return vec4(vec3(0.86, 0.91, 0.95), round().mul(smoothstep(1.5, 5, far)).mul(smoothstep(24, 15, far)).mul(0.75)); })();
    this.sprite = new Sprite(m); this.sprite.frustumCulled = false; this.sprite.renderOrder = 3; this.sprite.count = 1;
  }
  /** Storm from 0 to 1. */ set(storm: number, quality: number) { this.sprite.count = Math.max(1, Math.round(this.most * quality * (0.03 + storm * storm * 0.97))); this.long.value = 1 + storm * 5; this.wind.value.setRGB(0.5 + storm * 4.5, 0, 0.2 + storm * 1.8); }
}
const DROPS = 46;
/** Splashes of water and puffs of snow, a fixed number of them. */
export class Bursts {
  readonly root = new Group(); private readonly all: Sprite[] = []; private at = 0;
  constructor(count = 14) {
    const own = (name: string) => uniform(0).onObjectUpdate(({ object }) => (object?.userData[name] as number | undefined) ?? 0) as unknown as F;
    const age = own('age'), power = own('power'), snow = own('snow'), seed = own('seed'), m = new SpriteNodeMaterial({ transparent: true, depthWrite: false }), n = (instanceIndex as unknown as F).add(seed.mul(97));
    m.positionNode = Fn(() => { const a = hash(n).mul(6.283), out = hash(n.add(13)).mul(1.8).add(0.4).mul(power), up = hash(n.add(29)).mul(3.2).add(1.4).mul(power.sqrt()).mul(snow.mul(-0.55).add(1)); return vec3(a.sin().mul(out).mul(age), up.mul(age).sub(age.mul(age).mul(4.9)), a.cos().mul(out).mul(age)); })() as unknown as V3;
    m.scaleNode = hash(n.add(41)).mul(0.13).add(0.05).mul(age.mul(1.2).add(0.8)) as unknown as V3;
    m.colorNode = Fn(() => vec4(vec3(0.84, 0.91, 0.95), round().mul(smoothstep(float(1.1), float(0.2), age)).mul(0.8)))();
    for (let k = 0; k < count; k++) { const s = new Sprite(m); s.count = DROPS; s.frustumCulled = false; s.renderOrder = 2; s.visible = false; Object.assign(s.userData, { age: 9, power: 1, snow: 0, seed: k }); this.all.push(s); this.root.add(s); }
  }
  add(x: number, y: number, z: number, power: number, snow = false) { const s = this.all[this.at++ % this.all.length]!; s.position.set(x, y, z); s.visible = true; Object.assign(s.userData, { age: 0, power, snow: snow ? 1 : 0 }); }
  update(seconds: number) { for (const s of this.all) if (s.visible) { s.userData.age = (s.userData.age as number) + seconds; if (s.userData.age > 1.1) s.visible = false; } }
}
