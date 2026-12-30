import { TextureLoader, type AnimationClip, type Group } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface Models { bear: { scene: Group; animations: AnimationClip[] }; floe: Group; berg: Group; fish: { scene: Group; animations: AnimationClip[] } }
const FILES = ['polar-bear-cub.glb', 'ice-floe-a.glb', 'iceberg.glb', 'arctic-fish.glb'], BYTES = 12.11e6;

/** Loads the models that the owner approved for Arctic Leap. Reports progress from 0 to 1. */
export async function loadModels(progress: (part: number) => void): Promise<Models> {
  let received = 0;
  const loader = new GLTFLoader();
  loader.register((parser) => { (parser as unknown as { textureLoader: TextureLoader }).textureLoader = new TextureLoader(parser.options.manager); return { name: 'plain-images' }; });
  const [bear, floe, berg, fish] = await Promise.all(FILES.map(async (file) => {
    const response = await fetch(`models/${file}`);
    if (!response.ok || !response.body) throw new Error(`${file}: ${response.status}`);
    const parts: BlobPart[] = [], reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value as BlobPart); received += value.length; progress(Math.min(1, received / BYTES));
    }
    return loader.parseAsync(await new Blob(parts).arrayBuffer(), '');
  }));
  return { bear: { scene: bear!.scene, animations: bear!.animations }, floe: floe!.scene, berg: berg!.scene, fish: { scene: fish!.scene, animations: fish!.animations } };
}
