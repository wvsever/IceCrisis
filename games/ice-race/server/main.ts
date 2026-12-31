import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { tryOut } from '../src/sim/courses.ts';
import { addresses, runGame } from './game.ts';

if (process.env.VITE_ICE_RACE_TRIALS) tryOut();

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.glb': 'model/gltf-binary', '.png': 'image/png', '.svg': 'image/svg+xml' };
const root = fileURLToPath(new URL('../dist', import.meta.url)), port = Number(process.env.PORT ?? 8090);

if (!existsSync(join(root, 'index.html'))) { console.error('The game is not built yet. Run "npm start", or "npm run build" first.'); process.exit(1); }

const server = createServer(async (request, response) => {
  const refuse = (code: number) => { response.writeHead(code, { 'content-type': 'text/plain' }); response.end(code === 404 ? 'Not found' : 'Not possible'); };
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405);
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname), file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
    const type = TYPES[extname(file)];
    if (!file.startsWith(root + sep) || !type) return refuse(404);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return refuse(404);
    const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`, headers = { 'content-type': type, etag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };
    if (request.headers['if-none-match'] === etag) { response.writeHead(304, headers); return void response.end(); }
    response.writeHead(200, { ...headers, 'content-length': info.size });
    if (request.method === 'HEAD') return void response.end();
    // Closes the file as well when the browser goes away halfway.
    pipeline(createReadStream(file), response, () => {});
  } catch { if (!response.headersSent) refuse(400); else response.destroy(); }
});

const stop = runGame(server, true);
server.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Choose another one with the PORT variable.` : e); process.exit(1); });
server.listen(port, () => {
  console.log(`\nIce Race is running. Open http://localhost:${port} and create a race.`);
  console.log(`Others on the network can use ${addresses().map((a) => `http://${a}:${port}`).join(' or ') || 'this computer\'s address'}\nStop with Ctrl+C.\n`);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stop(); server.close(); server.closeAllConnections(); });
