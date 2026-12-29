import { TextureLoader, type AnimationClip, type Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface Models { bear: { scene: Group; animations: AnimationClip[] }; fish: Group; floe: Group; berg: Group }

const FILES = { bear: 'polar-bear-cub.glb', fish: 'arctic-fish.glb', floe: 'ice-floe-a.glb', berg: 'iceberg.glb' };
const BYTES = 12.2e6;

/** Loads the models that the owner approved for Arctic Leap. Reports progress from 0 to 1. */
export async function loadModels(progress: (part: number) => void): Promise<Models> {
  let received = 0;
  const loader = new GLTFLoader();
  // Images through <img>: the default way fetches blobs, which a page with a strict policy may not do.
  loader.register((parser) => { (parser as unknown as { textureLoader: TextureLoader }).textureLoader = new TextureLoader(parser.options.manager); return { name: 'plain-images' }; });
  const load = async (file: string) => {
    const response = await fetch(`models/${file}`);
    if (!response.ok || !response.body) throw new Error(`${file}: ${response.status}`);
    const parts: Uint8Array[] = [], reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); received += value.length;
      progress(Math.min(1, received / BYTES));
    }
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => { all.set(p, at); return at + p.length; }, 0);
    return loader.parseAsync(all.buffer, '');
  };
  const [bear, fish, floe, berg] = await Promise.all(Object.values(FILES).map(load));
  return { bear: { scene: bear!.scene, animations: bear!.animations }, fish: fish!.scene, floe: floe!.scene, berg: berg!.scene };
}
