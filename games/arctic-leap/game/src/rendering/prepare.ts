import { Object3D, Texture, type Camera, type Material, type Mesh, type Scene, type WebGLRenderer, type WebGLRenderTarget } from 'three';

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

/** The pictures that the materials of these things use, each once. */
export function texturesOf(drawn: readonly Object3D[]): Set<Texture> {
  const found = new Set<Texture>(), scanned = new Set<Material>();
  for (const o of drawn) {
    const material = (o as Partial<Mesh>).material;
    if (!material) continue;
    for (const m of Array.isArray(material) ? material : [material]) {
      if (scanned.has(m)) continue;
      scanned.add(m);
      for (const value of Object.values(m)) {
        if (value instanceof Texture && !value.isRenderTargetTexture && value.image) found.add(value);
      }
    }
  }
  return found;
}

export interface TexturePreparationReport {
  distinctTextures: number;
  initialized: number;
  yields: number;
  interrupted: boolean;
  /** CPU wall time inside initTexture calls, not GPU transfer or completion. */
  initializationCpuMs: number;
}

export interface TexturePreparationOptions {
  /** Maximum calls in one turn, not a time or GPU-memory guarantee. */
  callsPerTurn: number;
  canContinue?: () => boolean;
  yieldControl?: () => Promise<void>;
  now?: () => number;
}

/** Submit each texture once for this preparation run. Never share completion
 * state across renderers or context generations; Three owns GPU allocation.
 * The caller may stop admissions when its scene/context is no longer current.
 * An individual initTexture call is synchronous and cannot be preempted. */
export async function initializeTextures(
  renderer: Pick<WebGLRenderer, 'initTexture'>,
  textures: Iterable<Texture>,
  options: TexturePreparationOptions,
): Promise<TexturePreparationReport> {
  const { callsPerTurn, canContinue = () => true,
    yieldControl = () => new Promise<void>(resolve => setTimeout(resolve, 0)),
    now = () => performance.now() } = options;
  if (!Number.isSafeInteger(callsPerTurn) || callsPerTurn < 1) throw new RangeError('Invalid texture preparation batch size');
  const unique = new Set(textures);
  const report: TexturePreparationReport = {
    distinctTextures: unique.size, initialized: 0, yields: 0,
    interrupted: false, initializationCpuMs: 0,
  };
  for (const texture of unique) {
    if (!canContinue()) { report.interrupted = true; break; }
    if (report.initialized > 0 && report.initialized % callsPerTurn === 0) {
      report.yields++;
      await yieldControl();
      if (!canContinue()) { report.interrupted = true; break; }
    }
    const start = now();
    renderer.initTexture(texture);
    report.initializationCpuMs += Math.max(0, now() - start);
    report.initialized++;
  }
  return report;
}

/** Longest wait in milliseconds. After that the first picture waits for the rest itself, as it would without any of this. */
const PATIENCE = 30_000;

/** Resolves when the browser has made all shaders that were started. It makes them side by side and the page stays responsive; asking for one that is not ready would stop everything until it is. */
export async function shadersReady(renderer: Pick<WebGLRenderer, 'info'>, patience = PATIENCE, canContinue = () => true) {
  const end = performance.now() + patience;
  const waiting = () => (renderer.info.programs as unknown as { isReady(): boolean }[] | null)?.some((p) => !p.isReady());
  while (canContinue() && waiting() && performance.now() < end) await new Promise((done) => setTimeout(done, 10));
}
