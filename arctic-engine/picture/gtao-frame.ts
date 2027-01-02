/** A separate visibility mask, consumed during the ordinary HDR scene render. */
import { RenderTarget, Vector2, type Camera, type Material, type Scene } from 'three';
import { RenderPipeline, type Node, type WebGPURenderer } from 'three/webgpu';
import { context, float, Fn, mix, screenUV, texture, uniform, vec4 } from 'three/tsl';
import { isNative } from '../gpu/three-internals.ts';
import { opaqueGtao, type OpaqueGtaoSettings } from './opaque-gtao.ts';

type Candidate = Material & {
  isMeshStandardMaterial?: boolean;
  isMeshStandardNodeMaterial?: boolean;
  isMeshPhysicalNodeMaterial?: boolean;
  alphaTestNode?: unknown;
  maskNode?: unknown;
};

/** Conservative review scope. Transparent, cutout, custom-masked and unlit
 * materials (including the water and sky) retain their authored lighting. */
export function gtaoMaterial(material: Material): boolean {
  const m = material as Candidate;
  return !!(m.isMeshStandardMaterial || m.isMeshStandardNodeMaterial || m.isMeshPhysicalNodeMaterial)
    && !m.transparent && m.depthWrite && m.alphaTest === 0 && !m.alphaTestNode && !m.maskNode;
}

/** Never hide a whole subtree: it may contain a participating child.
 * Material visibility is restored even if the native mask render fails. */
export function withGtaoMaterials<T>(scene: Scene, draw: () => T): T {
  const hidden = new Set<Material>();
  try {
    scene.traverse(object => {
      const material = (object as typeof object & { material?: Material | Material[] }).material;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        if (m.visible && !gtaoMaterial(m)) { hidden.add(m); m.visible = false; }
      }
    });
    return draw();
  } finally { for (const m of hidden) m.visible = true; }
}

/** No scene colour or depth is copied. The original MSAA HDR target is drawn
 * exactly once, with its normal opaque and transparent ordering. The mask
 * graph only runs before that draw; its material context cannot trigger it
 * recursively. The caller must execute mirrors before calling draw().
 */
export function gtaoFrame(renderer: WebGPURenderer, scene: Scene, camera: Camera, settings: OpaqueGtaoSettings) {
  if (!isNative(renderer)) throw Error('GTAO frame requires initialized native WebGPU');
  const graph = opaqueGtao(scene, camera, settings);
  const target = new RenderTarget(1, 1, { depthBuffer: false, generateMipmaps: false });
  target.texture.name = 'GTAO visibility';
  const pipeline = new RenderPipeline(renderer, vec4(graph.visibility, graph.visibility, graph.visibility, 1));
  pipeline.outputColorTransform = false;
  const amount = uniform(settings.strength);
  const visibility = mix(float(1), texture(target.texture, screenUV).r.clamp(0, 1), amount.clamp(0, 1));
  const previous = renderer.contextNode;
  const inherited = (previous as { value?: Record<string, unknown> } | null)?.value ?? {};
  if (inherited.ao != null) {
    pipeline.dispose(); target.dispose(); graph.dispose();
    throw Error('GTAO cannot stack another renderer AO context');
  }
  const mainContext = context({
    ...inherited,
    // Three multiplies this with the occlusion that a material has of its own, and leaves out transparent ones itself.
    ao: (Fn(({ material }: { material: Material }) => (gtaoMaterial(material) ? visibility : float(1))) as unknown as () => Node<'float'>)(),
  });
  const canvas = new Vector2();
  let closed = false, frames = 0;
  return {
    amount,
    get diagnostics() { return { frames, width: target.width, height: target.height }; },
    draw(hdr: RenderTarget) {
      if (closed) throw Error('GTAO frame is closed');
      if (renderer.contextNode !== previous) throw Error('GTAO renderer context changed');
      const originalTarget = renderer.getRenderTarget(), autoClear = renderer.autoClear;
      if (originalTarget !== hdr) throw Error('GTAO requires the caller HDR target');
      if (target.width !== hdr.width || target.height !== hdr.height) target.setSize(hdr.width, hdr.height);
      renderer.getDrawingBufferSize(canvas);
      // PassNode follows physical canvas dimensions. Match the HDR width;
      // rounded heights can differ by one pixel, sampled in normalized UV.
      graph.pre.setResolutionScale(hdr.width / Math.max(1, canvas.x));
      try {
        renderer.autoClear = true;
        renderer.setRenderTarget(target);
        withGtaoMaterials(scene, () => pipeline.render());
        renderer.setRenderTarget(hdr);
        renderer.autoClear = autoClear;
        renderer.contextNode = mainContext;
        renderer.render(scene, camera);
        frames++;
      } finally {
        renderer.contextNode = previous;
        renderer.autoClear = autoClear;
        renderer.setRenderTarget(originalTarget);
      }
    },
    dispose() {
      if (closed) return;
      closed = true;
      pipeline.dispose();
      target.dispose();
      graph.dispose();
    },
  };
}
