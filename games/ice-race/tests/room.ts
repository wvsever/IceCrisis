import { Room, type Line } from '../../../arctic-engine/server/room.ts';
import { MODE, WIRE, type RaceMatch } from '../server/mode.ts';
import type { FromClient } from '../src/net/protocol.ts';

/** The shared room with races in it, that hears the messages of Ice Race. */
export class RaceRoom extends Room {
  private readonly lines = new Map<number, Line>();
  constructor(code = 'ABCDE') { super(code, MODE); }
  get race() { return (this.match as RaceMatch | null)?.race ?? null; }
  override join(line: Line, name: unknown, token: unknown, local = false) { const id = super.join(line, name, token, local); if (id !== null) this.lines.set(id, line); return id; }
  told(id: number, message: FromClient) { const m = WIRE.read(message as unknown as Record<string, unknown>); if (m) this.hear(id, this.lines.get(id)!, m); }
}
