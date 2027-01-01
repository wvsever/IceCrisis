import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** What `vite --mode` has to say for a build that may hold content that is still under review. */
export const DEVELOPMENT = 'development-content';
const NAME = 'virtual:development-content', NONE = `\0${NAME}`;
interface Listed { path: string; bytes: number; sha256: string }
interface Content { entry: string; files: Listed[]; sha256: string; text: Buffer }
const shaOf = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** Reads the list of a content folder and checks every byte against it. */
export function readContent(folder: string): Content {
  const text = readFileSync(join(folder, 'content.json')), list = JSON.parse(text.toString('utf8')) as { contentVersion: unknown; stage: unknown; entry: string; files: Listed[] };
  if (list.contentVersion !== 1 || list.stage !== 'DEV' || !list.files.some((f) => f.path === list.entry)) throw new Error(`${folder}: not content for a development build`);
  for (const f of list.files) {
    if (!/^(?:module|package)\/[\w./-]+$/.test(f.path) || f.path.split('/').includes('..')) throw new Error(`${folder}: odd path ${f.path}`);
    const data = readFileSync(join(folder, f.path)); if (data.length !== f.bytes || shaOf(data) !== f.sha256) throw new Error(`${folder}: ${f.path} has other bytes than its list says`);
  }
  return { entry: list.entry, files: list.files, sha256: shaOf(text), text };
}

/**
 * Lets a game draw content that is still under review, in a development build and nowhere else. The folder comes from DEVELOPMENT_CONTENT and
 * brings its own code. An ordinary build knows nothing of it, whatever the variable says, and `build.json` tells which kind a build is.
 */
export function developmentContent() {
  let folder = '', content: Content | null = null;
  return {
    name: 'development-content',
    config(_: unknown, { mode }: { mode: string }) {
      if (mode !== DEVELOPMENT) return undefined;
      if (!process.env.DEVELOPMENT_CONTENT) throw new Error('A development build needs DEVELOPMENT_CONTENT, the folder with the content.');
      folder = resolve(process.env.DEVELOPMENT_CONTENT); content = readContent(folder);
      return { build: { outDir: 'dist-development' }, server: { fs: { allow: ['..', folder] } } };
    },
    resolveId(id: string) { return id === NAME ? (content ? join(folder, content.entry) : NONE) : undefined; },
    load(id: string) { return id === NONE ? 'export const openLand = null;' : undefined; },
    configureServer(server: { middlewares: { use(f: (request: { url?: string }, response: NodeJS.WritableStream, next: () => void) => void): unknown } }) {
      server.middlewares.use((request, response, next) => { const path = /^\/content\/(package\/[^?]+|content\.json)/.exec(request.url ?? '')?.[1]; if (path && (path === 'content.json' ? content : content?.files.some((f) => f.path === path))) createReadStream(join(folder, path)).pipe(response); else next(); });
    },
    writeBundle(options: { dir?: string }) {
      const to = options.dir!; writeFileSync(join(to, 'build.json'), `${JSON.stringify(content ? { kind: 'development', contentSha256: content.sha256 } : { kind: 'ordinary' })}\n`); if (!content) return;
      for (const { path } of content.files) if (path.startsWith('package/')) { const at = join(to, 'content', path); mkdirSync(dirname(at), { recursive: true }); copyFileSync(join(folder, path), at); }
      writeFileSync(join(to, 'content', 'content.json'), content.text);
    },
  };
}
