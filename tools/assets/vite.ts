/** Gives a game the models it asks for, in its development server and in its build. Used from the Vite file of the game. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

/** Which models a game uses: the ID and the exact revision, as `catalogue.mjs show ID` gives them. */
export type Pins = Readonly<Record<string, string>>;
interface Index { assets: { id: string; revisions: { revision: string | null; files: { role: string; path: string; sha256: string }[] }[] }[] }
type Handler = (request: { url?: string | undefined }, response: NodeJS.WritableStream, next: () => void) => void;
const ROOT = new URL('../../', import.meta.url), INDEX = new URL('index.json', import.meta.url);

/** The GLB of one revision, or the simpler triangle lists that go with it. Anything but the bytes that the catalogue names is an error. */
export function readModel(id: string, revision: string, index = JSON.parse(readFileSync(INDEX, 'utf8')) as Index, part: 'model' | 'levels' = 'model'): Buffer {
  const asset = index.assets.find((a) => a.id === id); if (!asset) throw new Error(`${id}: not in the catalogue, see tools/assets/README.md`);
  const file = asset.revisions.find((r) => r.revision === revision)?.files.find((f) => f.role === part || (part === 'model' && f.role === 'runtime-glb'));
  if (!file) throw new Error(`${id}: the catalogue has no ${part} of revision ${revision}. See: node tools/assets/catalogue.mjs show ${id}`);
  const data = readFileSync(new URL(file.path, ROOT)), hash = createHash('sha256').update(data).digest('hex');
  if (hash !== file.sha256) throw new Error(`${id}: ${file.path} has SHA-256 ${hash}, the catalogue says ${file.sha256}`);
  return data;
}

/** A Vite plugin. Each model, such as `iceberg`, is found at `models/iceberg.glb` beside the page, and with `levels` also `models/iceberg.levels`. A wrong or missing one stops the start. */
export function sharedModels(pins: Pins, { levels = false } = {}) {
  const all = () => new Map<string, Buffer>(Object.entries(pins).flatMap(([id, revision]) => [[`${id}.glb`, readModel(id, revision)] as const, ...(levels ? [[`${id}.levels`, readModel(id, revision, undefined, 'levels')] as const] : [])]));
  return {
    name: 'shared-models',
    configureServer(server: { middlewares: { use(handler: Handler): unknown } }) {
      const models = all();
      server.middlewares.use((request, response, next) => { const data = models.get(/^\/models\/([^/?]+)/.exec(request.url ?? '')?.[1] ?? ''); if (data) response.end(data); else next(); });
    },
    writeBundle(options: { dir?: string | undefined }) { mkdirSync(`${options.dir}/models`, { recursive: true }); for (const [name, data] of all()) writeFileSync(`${options.dir}/models/${name}`, data); },
  };
}
