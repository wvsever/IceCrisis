import { Object3D, type Camera, type Mesh, type Scene, type WebGLRenderer, type WebGLRenderTarget } from 'three';

/** The things below `scene` that are drawn, apart from `hidden` and everything in them. What is only out of sight for now counts too: it will be needed later. */
export function drawnIn(scene: Object3D, hidden: readonly Object3D[] = []): Object3D[] {
  const found: Object3D[] = [], left = new Set(hidden);
  const visit = (o: Object3D) => {
    if (left.has(o)) return;
    if ((o as Partial<Mesh>).material) found.push(o);
    o.children.forEach(visit);
  };
  visit(scene);
  return found;
}

/** Starts making the shaders for one picture, without waiting for them. A picture on a target needs others than the one on the screen. */
export function startShaders(renderer: WebGLRenderer, scene: Scene, camera: Camera, target: WebGLRenderTarget | null, hidden: readonly Object3D[] = []) {
  const drawn = drawnIn(scene, hidden), list = new Object3D(), before = renderer.getRenderTarget();
  list.traverse = (visit) => drawn.forEach(visit);
  renderer.setRenderTarget(target);
  try { renderer.compile(list, camera, scene); } finally { renderer.setRenderTarget(before); }
}

/** Longest wait in milliseconds. After that the first picture waits for the rest itself, as it would without any of this. */
const PATIENCE = 30_000;

/** Resolves when the browser has made all shaders that were started. It makes them side by side and the page stays responsive; asking for one that is not ready would stop everything until it is. */
export async function shadersReady(renderer: Pick<WebGLRenderer, 'info'>, patience = PATIENCE) {
  const end = performance.now() + patience;
  const waiting = () => (renderer.info.programs as unknown as { isReady(): boolean }[] | null)?.some((p) => !p.isReady());
  while (waiting() && performance.now() < end) await new Promise((done) => setTimeout(done, 10));
}
