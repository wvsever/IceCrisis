import { randomInt } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { Socket } from '../../ice-race/server/socket.ts';
import { isCode, makeCode, PROTOCOL, REFUSED, type FromClient, type FromServer } from '../net/protocol.ts';
import { DT } from '../sim/floes.ts';
import { Room, type Mode } from './room.ts';

const MAX_ROOMS = 60, MAX_SOCKETS = 600, FORGET = 10 * 60_000, SILENT = 6000;
/** Messages per second that a browser may send, and how many at once. */
const RATE_LIMIT = 60, BURST = 120;

/** A page of another site may not open a connection. `ALLOWED_ORIGINS` names further ones, for a server behind another address. */
export function isAllowed(origin: string | undefined, host: string | undefined, more = process.env.ALLOWED_ORIGINS ?? ''): boolean {
  if (origin === undefined) return true; // Not a browser.
  try { return new URL(origin).host === host || more.split(',').map((o) => o.trim()).includes(origin); } catch { return false; }
}

/** Runs all rooms of a game on a web server, at the address `ws`. Returns a function that stops it. */
export function runRooms(server: Server, mode: Mode) {
  const rooms = new Map<string, Room>(), sockets = new Set<Socket>();
  const connect = (socket: Socket) => {
    let room: Room | null = null, id = 0, credit = BURST, last = Date.now();
    sockets.add(socket); const say = (m: FromServer) => socket.send(JSON.stringify(m)), refuse = (reason: 'full' | 'busy' | 'version') => { say({ t: 'refused', reason }); socket.close(REFUSED); };
    socket.onClose = () => { sockets.delete(socket); room?.leave(id, socket); };
    socket.onMessage = (text) => {
      const now = Date.now(); credit = Math.min(BURST, credit + ((now - last) / 1000) * RATE_LIMIT) - 1; last = now; if (credit < 0) return socket.close(1008);
      let m: FromClient; try { m = JSON.parse(text) as FromClient; } catch { return socket.close(1007); }
      if (!m || typeof m !== 'object') return socket.close(1007);
      if (room) return room.hear(id, socket, m);
      if (m.t !== 'join') return;
      if (m.v !== PROTOCOL) return refuse('version');
      let code = isCode(m.code) ? m.code : null; while (!code) { const c = makeCode(randomInt); if (!rooms.has(c)) code = c; }
      let found = rooms.get(code);
      if (!found) { if (rooms.size >= MAX_ROOMS) return refuse('busy'); rooms.set(code, found = new Room(code, mode)); }
      const joined = found.join(socket, m.name, m.token); if (joined === null) return refuse('full');
      room = found; id = joined;
    };
  };
  const upgrade: Parameters<Server['on']>[1] = (request, stream, head) => {
    if (!new URL(request.url ?? '/', 'http://x').pathname.endsWith('/ws')) return; // Vite has a socket of its own.
    if (sockets.size >= MAX_SOCKETS || !isAllowed(request.headers.origin, request.headers.host)) { stream.on('error', () => {}); stream.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); return; }
    const socket = Socket.accept(request, stream, head); if (socket) connect(socket);
  };
  server.on('upgrade', upgrade);
  // Timers are not exact, so the clock says how many ticks are due. A server that cannot keep up runs slower rather than in jumps.
  let due = 0, last = performance.now();
  const clock = setInterval(() => { const now = performance.now(); due = Math.min(due + (now - last) / 1000, 0.25); last = now; for (; due >= DT; due -= DT) for (const [code, room] of rooms) try { room.tick(); } catch (e) { console.error('A game was stopped by an error', e); rooms.delete(code); for (const s of sockets) if (room.has(s)) s.close(1011); } }, 5);
  const care = setInterval(() => {
    const now = Date.now(); for (const s of sockets) if (now - s.heard > SILENT) s.close(1001); else s.ping();
    for (const [code, room] of rooms) { room.tidy(now); if (room.abandoned && now - room.empty > FORGET) rooms.delete(code); }
  }, 1000);
  return () => { clearInterval(clock); clearInterval(care); server.off('upgrade', upgrade); for (const s of sockets) s.close(1001); };
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff' };
/** The built page and the rooms, on one port. */
export function serve(name: string, root: string, port: number, mode: Mode) {
  if (!existsSync(join(root, 'index.html'))) { console.error('The game is not built yet. Run "npm start", or "npm run build" first.'); process.exit(1); }
  const server = createServer(async (request, response) => {
    const refuse = (code: number) => { response.writeHead(code, { 'content-type': 'text/plain' }); response.end(code === 404 ? 'Not found' : 'Not possible'); };
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405);
      const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname), file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path)), type = TYPES[extname(file)];
      if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || !type) return refuse(404);
      const info = await stat(file).catch(() => null); if (!info?.isFile()) return refuse(404);
      const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`, headers = { 'content-type': type, etag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN' };
      if (request.headers['if-none-match'] === etag) { response.writeHead(304, headers); return void response.end(); }
      response.writeHead(200, { ...headers, 'content-length': info.size }); if (request.method === 'HEAD') return void response.end();
      createReadStream(file).on('error', () => response.destroy()).pipe(response);
    } catch { if (!response.headersSent) refuse(400); else response.destroy(); }
  });
  const stop = runRooms(server, mode);
  server.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Choose another one with the PORT variable.` : e); process.exit(1); });
  server.listen(port, () => console.log(`\n${name} is running. Open http://localhost:${port}\nStop with Ctrl+C.\n`));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stop(); server.close(); server.closeAllConnections(); });
}
