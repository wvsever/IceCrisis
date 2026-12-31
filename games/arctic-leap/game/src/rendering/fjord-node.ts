import { MeshBasicMaterial } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { cameraPosition, Fn, If, float, mix, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { horizonNode, whiteUnder } from './horizon-node';
import { DAYLIGHT, type LightProfile } from './light';
import { valueNoise2D as noise } from '../../../../../arctic-engine/tsl/value-noise.ts';

/** Slope above the water up to which there is anything but the picture, and metres from the bear to the cylinder that shows it. */
const FOOT = 0.05, RADIUS = 1000;

/** The photographed fjord with its foot in the sea: a broken rim of fast ice, wet rock over it, and sea smoke of uneven height.
 * The smoke has the colour that the water fades to, so nothing is left of a straight line between the two.
 * One texture as before; five noises, only in the lowest part of the land. */
export function createFjordNodeMaterial(source: MeshBasicMaterial, light: LightProfile = DAYLIGHT) {
  const { map } = source;
  if (!map || !source.transparent || source.depthWrite || source.fog) throw Error('Invalid backdrop material contract');
  const material = new MeshBasicNodeMaterial(), time = uniform(0);
  MeshBasicMaterial.prototype.copy.call(material, source);
  const white = whiteUnder(light, 0.70, 0.79, 0.87);
  material.colorNode = Fn(() => {
    const picture = texture(map, uv()).toVar(), color = picture.rgb.mul(source.color.r).toVar(), alpha = picture.a.toVar();
    const high = positionWorld.y.div(RADIUS).toVar();
    If(high.lessThan(FOOT), () => {
      const view = positionWorld.sub(cameraPosition).toVar(), at: Node<'vec2'> = view.xz.normalize().toVar(), up = high.max(0).toVar();
      const broad = noise(at.mul(11).add(vec2(40, 60))).toVar(), rough = noise(at.mul(150).add(vec2(9, 170))).toVar();
      // The ice that is frozen to the shore lies in stretches, each with its own height, and pushed-up blocks along the top.
      const wide = smoothstep(0.30, 0.55, noise(at.mul(34).add(vec2(90, 70)))).toVar();
      const blocks = noise(at.mul(360).add(vec2(120, 31))).toVar(), rim = wide.mul(rough.mul(0.0026).add(blocks.mul(0.0014)).add(0.0024)).toVar();
      const rock = smoothstep(rim, rim.add(0.0060), up).oneMinus().mul(smoothstep(0.0060, 0.0130, up.add(rough.mul(0.002))).mul(0.35).oneMinus());
      color.mulAssign(mix(vec3(1), vec3(0.58, 0.62, 0.67), rock));
      const ice = smoothstep(rim.sub(0.0010), rim.add(0.0005), up).oneMinus().mul(wide);
      color.assign(mix(color, vec3(...white).mul(blocks.mul(0.30).add(0.60)), ice.mul(0.75)));
      // Smoke lies thick in some bays and nearly fails on other shores. Its wisps lean with the wind and drift.
      const wisps = noise(at.mul(30).add(vec2(up.mul(130).sub(time.mul(0.015)), up.mul(-95)))).toVar();
      const deep = smoothstep(0.24, 0.92, broad).mul(0.018).add(0.0014).mul(wisps.mul(1.1).add(0.45)).toVar();
      const smoke = up.div(deep).pow(1.35).negate().exp().mul(mix(float(1), wisps.mul(0.5).add(0.62), smoothstep(0, 0.004, up)).clamp(0, 1)).mul(smoothstep(FOOT * 0.4, FOOT, up).oneMinus()).toVar();
      const air = horizonNode(view, light), all = alpha.oneMinus().mul(smoke.oneMinus()).oneMinus().toVar();
      color.assign(color.mul(alpha).mul(smoke.oneMinus()).add(air.mul(smoke)).div(all.max(0.001)));
      alpha.assign(all);
    });
    return vec4(color, alpha);
  })();
  return { material, setTime(seconds: number) { time.value = seconds; } };
}
