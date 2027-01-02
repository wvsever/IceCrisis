import { FrontSide, type Camera, type Material, type Mesh, type Object3D, type Scene } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { without } from './light-cull';
import { SOLID } from './light-joint';
import { vec4 } from './tsl';

/** Only depth, a hair further away than the thing itself, so that the picture itself always wins. */
const behind = Object.assign(new NodeMaterial(), { name: 'behind her', fog: false, lights: false, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4, fragmentNode: vec4(0, 0, 0, 1) });

/** Draws the big things first, as depth alone: light is dear, and is then worked out only for what can be seen. What `draw` draws comes on top, so both have to choose the same shapes: `fine` is that of `without`. */
export function inFront(renderer: WebGPURenderer, scene: Scene, camera: Camera, fine: number, draw: () => void, real?: Camera) {
  const { background } = scene, mask = camera.layers.mask, clear = renderer.autoClear;
  scene.background = null; scene.overrideMaterial = behind; camera.layers.set(SOLID);
  try { without(renderer, 0.06, () => renderer.render(scene, camera), (o: Object3D) => ((o as Mesh).material as Material).side === FrontSide, real, fine); } finally { scene.background = background; scene.overrideMaterial = null; camera.layers.mask = mask; }
  renderer.autoClear = false; try { draw(); } finally { renderer.autoClear = clear; }
}
