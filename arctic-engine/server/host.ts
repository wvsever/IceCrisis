import { randomInt } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { isForGame, refuse as shut, Socket } from './socket.ts';
import { Steps } from '../core/steps.ts';
import { isCode, makeCode, PROTOCOL, REFUSED, type FromClient, type FromServer } from '../net/protocol.ts';
import { DT } from '../sim/floes.ts';
import { GRACE, Room, spoken, type Mode } from './room.ts';

const MAX_ROOMS = 60, MAX_SOCKETS = 600, SILENT = 6000;
/** An empty room is kept this much longer than a bear waits for someone who lost the connection. */
const FORGET = 10_000;
/** Someone who opens a connection has this long to join a room. */
const HESITATE = 10_000;
/** How much one address may have at once. A server behind a proxy sees only one address, so this computer's own has no limit. */
const MAX_FROM = { sockets: 40, rooms: 10 }, THIS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'], OWN = [...THIS, ''];

/** A page of another site may not open a connection. `ALLOWED_ORIGINS` names further ones, for a server behind another address. */
export function isAllowed(origin: string | undefined, host: string | undefined, more = process.env.ALLOWED_ORIGINS ?? ''): boolean {
  if (origin === undefined) return true; // Not a browser.
  try { return new URL(origin).host === host || more.split(',').map((o) => o.trim()).includes(origin); } catch { return false; }
}

/** Runs all rooms of a game on a web server, at the address `ws`. `alone`: nothing else on the server opens sockets. `grace` is how long a bear waits. Returns a function that stops it. */
export function runRooms(server: Server, mode: Mode, alone = false, own: readonly string[] = OWN, grace = mode.wait?.grace ?? GRACE) {
  const { silent = SILENT, beat = 1000, empty = grace + FORGET } = mode.wait ?? {};
  const rooms = new Map<string, Room>(), sockets = new Map<Socket, string>(), makers = new Map<string, string>(), outside = new Map<Socket, number>();
  const count = (all: Map<unknown, string>, from: string) => { let n = 0; if (!own.includes(from)) for (const a of all.values()) if (a === from) n++; return n; };
  const forget = (code: string) => { rooms.delete(code); makers.delete(code); };
  const connect = (socket: Socket, from: string) => {
    const local = THIS.includes(from);
    let room: Room | null = null, id = 0;
    sockets.set(socket, from); outside.set(socket, Date.now()); const say = (m: FromServer) => { const text = spoken(mode, m, local); if (text) socket.send(text); }, refuse = (reason: 'full' | 'busy' | 'version') => { say({ t: 'refused', reason }); socket.close(REFUSED); };
    socket.onClose = () => { sockets.delete(socket); outside.delete(socket); room?.leave(id, socket); };
    socket.onMessage = (text) => {
      let m: FromClient | null; try { m = JSON.parse(text) as FromClient; } catch { return socket.close(1007); }
      if (!m || typeof m !== 'object') return socket.close(1007);
      if (mode.wire && !(m = mode.wire.read(m as unknown as Record<string, unknown>))) return;
      if (room) return room.hear(id, socket, m);
      if (m.t !== 'join') return;
      if (m.v !== (mode.wire?.version ?? PROTOCOL)) return refuse('version');
      let code = isCode(m.code) ? m.code : null; while (!code) { const c = makeCode(randomInt); if (!rooms.has(c)) code = c; }
      let found = rooms.get(code);
      if (!found) { if (rooms.size >= MAX_ROOMS || count(makers, from) >= MAX_FROM.rooms) return refuse('busy'); rooms.set(code, found = new Room(code, mode, grace)); makers.set(code, from); }
      const joined = found.join(socket, m.name, m.token, local); if (joined === null) return refuse('full');
      room = found; id = joined; outside.delete(socket);
    };
  };
  const upgrade: Parameters<Server['on']>[1] = (request, stream, head) => {
    if (!isForGame(request, stream, alone)) return;
    const from = request.socket.remoteAddress ?? '';
    if (sockets.size >= MAX_SOCKETS || count(sockets, from) >= MAX_FROM.sockets || !isAllowed(request.headers.origin, request.headers.host)) return shut(stream, '403 Forbidden');
    const socket = Socket.accept(request, stream, head); if (socket) connect(socket, from);
  };
  server.on('upgrade', upgrade);
  // Timers are not exact, so the clock says how many ticks are due. A server that cannot keep up runs slower rather than in jumps.
  const steps = new Steps(DT, 0.25); let last = performance.now();
  const failed = (code: string, room: Room, e: unknown) => { console.error('A game was stopped by an error', e); forget(code); for (const s of sockets.keys()) if (room.has(s)) s.close(1011); };
  const clock = setInterval(() => { const now = performance.now(); steps.add((now - last) / 1000); last = now; while (steps.next()) for (const [code, room] of rooms) try { room.tick(); } catch (e) { failed(code, room, e); } }, 5);
  const care = setInterval(() => {
    const now = Date.now(); for (const s of sockets.keys()) if (now - s.heard > silent || now - (outside.get(s) ?? now) > HESITATE) s.close(1001); else s.ping();
    for (const [code, room] of rooms) try { room.tidy(now); if (room.abandoned && now - room.empty > empty) forget(code); } catch (e) { failed(code, room, e); }
  }, beat);
  return () => { clearInterval(clock); clearInterval(care); server.off('upgrade', upgrade); for (const s of sockets.keys()) s.close(1001); };
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.glb': 'model/gltf-binary', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.glbz': 'application/octet-stream', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff' };
/** The built page and the rooms, on one port. `GRACE_SECONDS` is for checks in software, where loading a page again can take longer than a player is waited for. `more` is said when it runs. */
export function serve(name: string, root: string, port: number, mode: Mode, more = '') {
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
      // Closes the file as well when the browser goes away halfway.
      pipeline(createReadStream(file), response, () => {});
    } catch { if (!response.headersSent) refuse(400); else response.destroy(); }
  });
  const stop = runRooms(server, mode, true, OWN, process.env.GRACE_SECONDS ? Number(process.env.GRACE_SECONDS) * 1000 : undefined);
  server.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Choose another one with the PORT variable.` : e); process.exit(1); });
  server.listen(port, () => console.log(`\n${name} is running. Open http://localhost:${port}\n${more}Stop with Ctrl+C.\n`));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stop(); server.close(); server.closeAllConnections(); });
}
