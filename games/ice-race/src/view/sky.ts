import { BackSide, type Texture, type Vector3 } from 'three';
import { float, Fn, max, mix, normalize, positionLocal, pow, smoothstep, texture, uniform, vec3, vec4 } from 'three/tsl';
import { NodeMaterial } from 'three/webgpu';
import { shownOf } from './film.ts';

/** The sky with its clouds and the sun, on a dome around the camera. `lights`: as the light on everything else, and not as part of the picture. */
export function skyMaterial(noise: Texture, sun: Vector3, lights = false): { material: NodeMaterial; time: { value: number } } {
  const time = uniform(0), material = new NodeMaterial();
  material.name = 'sky'; material.side = BackSide; material.depthWrite = false; material.fog = false; material.lights = false;
  material.fragmentNode = Fn(() => {
    const n = normalize(positionLocal.toVarying()).toVar(), h = max(n.y, 0).toVar(), s = max(n.dot(uniform(sun)), 0).toVar();
    const c = mix(vec3(0.72, 0.76, 0.79), vec3(0.34, 0.56, 0.74), smoothstep(0, 0.22, h)).toVar();
    c.assign(mix(c, vec3(0.09, 0.25, 0.48), smoothstep(0.2, 0.9, h)));
    c.addAssign(vec3(1, 0.66, 0.36).mul(pow(s, 7).mul(0.24).add(pow(s, 60).mul(0.5))));
    c.addAssign(vec3(1, 0.9, 0.75).mul(smoothstep(0.9994, 0.9998, s)).mul(4));
    const p = n.xz.div(h.add(0.16)).toVar(), k = float(texture(noise, p.mul(0.055).add(time.mul(0.0006))).r.mul(0.7)).add(texture(noise, p.mul(0.16).sub(time.mul(0.0009))).r.mul(0.3)).toVar();
    c.assign(mix(c, mix(vec3(0.66, 0.72, 0.79), vec3(1, 0.95, 0.89), k), smoothstep(0.52, 0.8, k).mul(0.7).mul(smoothstep(0.02, 0.2, h))));
    return vec4(lights ? c : shownOf(c), 1);
  })();
  return { material, time };
}
