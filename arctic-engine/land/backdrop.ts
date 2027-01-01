/**
 * Far land that is worked out once. Mountains a kilometre away look the same from everywhere on a yard, so their dear material is drawn a single time, all around
 * from one place, into a cube. After that much simpler shapes wear that picture, laid over them from the same place. So when the camera moves they still
 * shift against each other as real mountains do, and each point costs one reading of a texture. Haze and falling snow are not in it: those stay alive.
 */
import { CubeCamera, DirectionalLight, RenderTarget, LinearFilter, LinearMipmapLinearFilter, Mesh, Scene, UnsignedByteType, type Group, type HemisphereLight, type Vector3 } from 'three';
import { CubeRenderTarget, MeshBasicNodeMaterial, NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { cubeTexture, float, output, positionWorld, texture, uv, vec3, vec4 } from 'three/tsl';
import { aside } from '../gpu/three-internals.ts';

type Vec3 = Node<'vec3'>;
export interface FarLand { /** What is drawn into the cube. */ fine: Group; /** The same places in few triangles, which will be seen. */ coarse: Group }
/** Light without an upper end in 8 bits: even steps for the eye up to white snow, and coarser ones beyond. */
const packed = (light: Vec3) => light.max(0).div(light.max(0).add(1)).sqrt(), unpacked = (c: Vec3) => { const q = c.mul(c).toVar(); return q.div(q.oneMinus().max(0.02)); };

/** Each side is drawn twice as large and then halved, so that snow between rocks gets soft edges and no speckles. */
function paint(renderer: WebGPURenderer, scene: Scene, camera: CubeCamera, target: CubeRenderTarget) {
  const large = new RenderTarget(target.width * 2, target.height * 2, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }), m = new NodeMaterial(), quad = new QuadMesh(m), { texture: cube } = target, auto = cube as unknown as { mipmapsAutoUpdate: boolean };
  m.fragmentNode = texture(large.texture, uv()); m.depthTest = m.depthWrite = false; camera.coordinateSystem = renderer.coordinateSystem; camera.updateCoordinateSystem();
  // The smaller copies are made once, after the last side.
  camera.children.forEach((side, n) => { renderer.setRenderTarget(large); renderer.render(scene, side as never); auto.mipmapsAutoUpdate = n === 5; renderer.setRenderTarget(target, n); quad.render(renderer); });
  renderer.setRenderTarget(null); large.dispose(); m.dispose();
}

export class Backdrop {
  readonly root: Group; private readonly target: CubeRenderTarget; private readonly material = new MeshBasicNodeMaterial({ name: 'Far land' });
  /** `eye`: the middle of where players look from. `like`: the scene whose light falls on the land; it has to be set by now. `size`: points along each side of the cube. */
  constructor(renderer: WebGPURenderer, { fine, coarse }: FarLand, eye: Vector3, like: Scene, sun: DirectionalLight, fill: HemisphereLight, size = 2048) {
    const scene = new Scene(), light = new DirectionalLight(sun.color, sun.intensity); light.position.copy(sun.position).sub(sun.target.position); light.layers.mask = sun.layers.mask;
    this.target = new CubeRenderTarget(size, { type: UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }); this.target.texture.name = 'Far land';
    scene.environment = like.environment; scene.environmentNode = like.environmentNode; scene.environmentIntensity = like.environmentIntensity; scene.fogNode = vec4(packed(output.rgb as unknown as Vec3), 1) as unknown as typeof scene.fogNode;
    // The simple shapes stick out a little here and there. Well behind everything lies the same land larger, seen from here at the same place, so that they never show a hole and it never comes through.
    const behind = coarse.clone(true); behind.scale.setScalar(1.4); behind.position.copy(eye).multiplyScalar(-0.4);
    scene.add(light, light.target, fill.clone(), fine, behind); scene.traverse((o) => { o.frustumCulled = true; });
    const camera = new CubeCamera(4, 24_000, this.target); camera.position.copy(eye); scene.add(camera); scene.updateMatrixWorld(true);
    const back = aside(renderer); try { paint(renderer, scene, camera, this.target); } finally { back(); }
    const kept = new Set<unknown>(); coarse.traverse((o) => { if (o instanceof Mesh) kept.add(o.geometry); }); fine.traverse((o) => { if (o instanceof Mesh && !kept.has(o.geometry)) o.geometry.dispose(); }); scene.clear();
    this.material.colorNode = unpacked(cubeTexture(this.target.texture, positionWorld.sub(vec3(eye))).bias(float(-0.5)).rgb as unknown as Vec3) as unknown as Node<'vec3'>;
    coarse.traverse((o) => { if (o instanceof Mesh) { o.material = this.material; o.castShadow = o.receiveShadow = false; o.renderOrder = 6; } }); this.root = coarse;
  }
  dispose() { this.root.removeFromParent(); this.target.dispose(); this.material.dispose(); }
}
