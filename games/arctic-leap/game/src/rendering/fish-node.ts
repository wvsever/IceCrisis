import { MeshPhysicalMaterial, MeshStandardMaterial, type Mesh, type Object3D, type Vector4 } from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node, type NodeBuilder } from 'three/webgpu';
import {
  cameraPosition, diffuseColor, distance, float, Fn, If, Loop, materialEmissive, max, normalView, positionViewDirection, positionWorld,
  smoothstep, uniformArray, vec3, vec4,
} from 'three/tsl';
import { FISH_LIGHT_DEPTH_LIMIT, SCALES, SILHOUETTE, SNOW, SNOW_HEIGHT } from './moonlit-fish';
import { WATER_EXTINCTION } from './water-extinction';

/** 1 where the snow of a floe lies behind this spot of the fish, 0 where there is water or sky. */
const snowBehind = (floes: readonly Vector4[]) => {
  const places = uniformArray([...floes], 'vec4');
  return Fn(() => {
    const snow = float(0).toVar(), ray = positionWorld.sub(cameraPosition).normalize().toVar(), above = positionWorld.y.sub(SNOW_HEIGHT).toVar();
    If(ray.y.lessThanEqual(-0.001).and(above.greaterThanEqual(0)), () => {
      const hit = positionWorld.xz.add(ray.xz.mul(above).div(ray.y.negate())).toVar();
      Loop(floes.length, ({ i }) => {
        // The types of Three do not know what an element of an array is.
        const at = (places.element(i) as unknown as Node<'vec4'>).xy;
        snow.assign(max(snow, smoothstep(...SNOW, distance(hit, at)).oneMinus()));
      });
    });
    return snow;
  })().toVar();
};

/** What is left of all light on the fish: it is a dark shape before snow, and water swallows light. Before the haze, as in WebGL. */
const seen = (output: Node<'vec4'>, snow: Node<'float'>) => {
  const depth = positionWorld.y.negate().clamp(0, FISH_LIGHT_DEPTH_LIMIT);
  return vec4(output.rgb.mul(snow.mul(1 - SILHOUETTE).oneMinus()).mul(vec3(...WATER_EXTINCTION).mul(depth).negate().exp()), output.a);
};

class StandardFish extends MeshStandardNodeMaterial {
  snow!: Node<'float'>;
  override setupOutput(builder: NodeBuilder, output: Node<'vec4'>) { return super.setupOutput(builder, seen(output, this.snow)); }
}
class PhysicalFish extends MeshPhysicalNodeMaterial {
  snow!: Node<'float'>;
  override setupOutput(builder: NodeBuilder, output: Node<'vec4'>) { return super.setupOutput(builder, seen(output, this.snow)); }
}

/** `fishWaterLight` of moonlit-fish.ts by night, for WebGPU; change the two together. Fish that shared a material share the
 * new one. The old ones stay as they were: they belong to whoever loaded them. */
export function moonlitFishNodes(fish: readonly Object3D[], floes: readonly Vector4[], strength: number): void {
  const made = new Map<MeshStandardMaterial, StandardFish | PhysicalFish>();
  const moonlit = (source: MeshStandardMaterial) => {
    let material = made.get(source);
    if (material) return material;
    material = source instanceof MeshPhysicalMaterial ? new PhysicalFish() : new StandardFish();
    // Everything that Three itself carries over when it draws an ordinary material with nodes.
    for (const key in source) if (key !== 'type') (material as unknown as Record<string, unknown>)[key] = (source as unknown as Record<string, unknown>)[key];
    const snow = material.snow = snowBehind(floes), rim = normalView.dot(positionViewDirection).abs().oneMinus().pow(2);
    material.emissiveNode = materialEmissive.add(vec3(...SCALES).mul(strength)
      .mul(diffuseColor.rgb.mul(0.75).add(0.02).add(rim.mul(0.75))).mul(snow.oneMinus()));
    made.set(source, material);
    return material;
  };
  for (const root of fish) root.traverse((o) => {
    const mesh = o as Mesh, { material } = mesh;
    if (Array.isArray(material)) mesh.material = material.map((m) => (m instanceof MeshStandardMaterial ? moonlit(m) : m));
    else if (material instanceof MeshStandardMaterial) mesh.material = moonlit(material);
  });
}
