import { randomInt } from 'node:crypto';
import type { Server } from 'node:http';
import { networkInterfaces } from 'node:os';
import { isCode, makeCode, REFUSED, type FromClient, type FromServer } from '../src/net/protocol.ts';
import { DT } from '../src/sim/race.ts';
import { AWAY, Room } from './room.ts';
import { isForGame, Socket } from './socket.ts';

const MAX_ROOMS = 100, FORGET = 30_000;

/** Addresses of this computer on its networks. */
export const addresses = () => Object.values(networkInterfaces()).flatMap((list) => list ?? []).filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => a.address);

/** Runs all races on a web server, at the address `ws`. `alone`: nothing else on the server opens sockets. Returns a function that stops it. */
export function runGame(server: Server, alone = false) {
  const rooms = new Map<string, Room>(), sockets = new Set<Socket>();

  const connect = (socket: Socket, local: boolean) => {
    let room: Room | null = null, id = 0;
    sockets.add(socket);
    const say = (m: FromServer) => socket.send(JSON.stringify(m));
    socket.onClose = () => { sockets.delete(socket); room?.leave(id, socket); };
    socket.onMessage = (text) => {
      let m: FromClient;
      try { m = JSON.parse(text) as FromClient; } catch { return socket.close(1007); }
      if (!m || typeof m !== 'object') return socket.close(1007);
      if (room) return room.hear(id, m);
      if (m.t !== 'join') return;
      let code = isCode(m.race) ? m.race : null;
      while (!code) { const c = makeCode(randomInt); if (!rooms.has(c)) code = c; }
      let found = rooms.get(code);
      if (!found) {
        if (rooms.size >= MAX_ROOMS) { say({ t: 'refused', reason: 'busy' }); return socket.close(REFUSED); }
        // A link also works again after the server was restarted.
        rooms.set(code, found = new Room(code));
      }
      const joined = found.join(socket, m.name, m.token, local ? addresses() : []);
      if (joined === null) { say({ t: 'refused', reason: 'full' }); return socket.close(REFUSED); }
      room = found; id = joined;
    };
  };
  const upgrade: Parameters<Server['on']>[1] = (request, stream, head) => {
    if (!isForGame(request, stream, alone)) return;
    const socket = Socket.accept(request, stream, head), from = request.socket.remoteAddress ?? '';
    if (socket) connect(socket, ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(from));
  };
  server.on('upgrade', upgrade);

  // Timers are not exact, so the clock says how many ticks are due.
  let due = 0, last = performance.now();
  const clock = setInterval(() => {
    const now = performance.now();
    due = Math.min(due + (now - last) / 1000, 0.25); last = now;
    for (; due >= DT; due -= DT) for (const room of rooms.values()) room.tick();
  }, 5);
  const care = setInterval(() => {
    const now = Date.now();
    for (const s of sockets) if (now - s.heard > AWAY) s.close(1001); else s.ping();
    for (const [code, room] of rooms) { room.tidy(now); if (room.abandoned && now - room.empty > FORGET) rooms.delete(code); }
  }, 250);
  return () => { clearInterval(clock); clearInterval(care); server.off('upgrade', upgrade); for (const s of sockets) s.close(1001); };
}
