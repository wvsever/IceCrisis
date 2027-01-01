// Loopback static server: the built page at /, one scene package at /package/.
import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary' };

export async function serve({ dist, packageDir, port = 0 }) {
  const roots = [['/package/', await realpath(packageDir)], ['/', await realpath(dist)]];
  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://local').pathname);
      const [prefix, root] = roots.find(([p]) => path.startsWith(p));
      const file = await realpath(join(root, path === '/' ? 'index.html' : path.slice(prefix.length)));
      if (!file.startsWith(root + sep)) throw new Error('outside root');
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      response.end(body);
    } catch { response.writeHead(404); response.end(); }
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  // localhost is a secure context, which WebGPU requires.
  return { origin: `http://localhost:${server.address().port}`, close: () => new Promise(done => { server.closeAllConnections(); server.close(done); }) };
}
