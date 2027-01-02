/** The real harbour of level 3, the landscape that the Factory calls its working harbour: in a development build and nowhere else. It stands exactly where the rules have its quays, ships and ground. */
import { InstancedMesh, Mesh, Vector3, type Material } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { openLand } from 'virtual:development-content';
import type { Landscape } from '../../../../arctic-engine/land/landscape';
import { GameLights, printSun, SHADE } from './light-shade';
import { CONTENT, faraway, type Fjord } from './nature-fjord';
import type { N } from './tsl';

/** The place in the scene that is the origin of the level. src/sim/harbour-shape.json was measured from the same one. */
const AT = [500, -3000] as const;
/** Along the way through the level: how near something comes to one of these decides how fine it is. */
const EYES = [[-30, 3, -62], [0, 4, -32], [22, 6, -20], [23, 8, 12], [-4, 6, 18], [-32, 9, 16], [-36, 7, 38], [48, 10, 22], [52, 8, -24], [56, 9, -56], [56, 6, -86]] as const;
/** Metres from the way beyond which land is painted once, on the sky: the camera does not see further than 900 metres. */
const FAR = 420;
/** Where the painted land stands: behind the far end of the real mountains, and before the sky. */
const SKYWARD = 800;

/** The light of the game on materials of the Factory, which know nothing of prints in the snow. */
class LandLights extends GameLights { override setupLights(builder: N, nodes: N[]) { printSun.assign(1); super.setupLights(builder, nodes); } }
const LIGHT = new LandLights();
const leaveAlone = () => { /* Has the same shape in every picture: the game joins and simplifies only what it made itself. */ };

/** Ice may drift only where nobody can take it for ice of the game. */
const keep = (kind: string, x: number, z: number, r: number) => kind === 'iceberg' && Math.hypot(Math.max(-150 - x, 0, x - 140), Math.max(-200 - z, 0, z - 200)) > r + 20;
/** A build holds one landscape, and says in the list of its files which place that is. Without this one the level is drawn plainly. */
const here = async () => { const list = await fetch(new URL('content/content.json', document.baseURI)); return list.ok && ((await list.json()) as { place?: string }).place === 'working-harbour'; };
/** Opens the harbour, and paints what is far away. It belongs to one visit to the level, which has to call `near.dispose`. */
export async function harbourLand(renderer: WebGPURenderer, toSun: Vector3): Promise<Fjord & { near: Landscape } | null> {
  if (!openLand || !await here()) return null;
  const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  const near = await openLand(new URL(CONTENT, document.baseURI).href, { at: AT, eyes: EYES, scale: webgpu ? 1 : 2, far: FAR, shadows: 70, keep, follow: 1.6, shade: SHADE, structures: { castShadows: true } });
  if (!near.far) throw new Error('The landscape has no far land');
  // Not turned to the sun: it goes on where the near mountains end.
  const far = faraway(renderer, near.far, toSun, SKYWARD, 0);
  const seen = new Set<Material>(); near.root.name = 'harbour';
  near.root.traverse((o) => { if (!(o instanceof Mesh)) return; o.onBeforeRender = leaveAlone;
    // What only throws shadows stands still, so its shadow is drawn once; what is seen is put together anew for every picture.
    if (o.layers.isEnabled(SHADE)) { o.userData.shade = true; (o as InstancedMesh).computeBoundingSphere(); o.frustumCulled = true; }
    for (const m of [o.material as Material].flat()) { if (seen.has(m)) continue; seen.add(m); (m as N).lightsNode = LIGHT; m.needsUpdate = true; } });
  return { ...far, near, receipt: near.receipt ?? {} };
}
