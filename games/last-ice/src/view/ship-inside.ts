import type { BufferGeometry, Object3D } from 'three';
import { type Draw, type Stage } from './stage';
import { bridge } from './ship-inside-bridge';
import { engine } from './ship-inside-engine';
import { hold } from './ship-inside-hold';
import { shared, type Shared } from './ship-inside-kit';
import { belt, crate, gate, press } from './ship-inside-movers';
import { shaft } from './ship-inside-shaft';

export type Room = 'hold' | 'engine' | 'shaft' | 'bridge';

const fittings = new WeakMap<Stage, Shared>();
const fittingsOf = (stage: Stage) => { let s = fittings.get(stage); if (!s) fittings.set(stage, s = shared(stage)); return s; };

/** Draws the boxes inside the ship: crate, belt, pistons and gate. */
export const drawInside = (stage: Stage): Draw => {
  let moving: Shared | undefined; const machines: Object3D[] = [];
  // No sunlight gets down to the engine room, so its machines throw no shadows, and from outside nobody sees them.
  if (!stage.first) stage.each(({ eye }) => { const seen = eye.y < 17.5 && eye.z > 13 && eye.z < 69 && Math.abs(eye.x) < 9; for (const g of machines) for (const m of g.children) { m.visible = seen; m.castShadow = false; } });
  return (b, size) => {
    if (stage.first) return undefined;
    const s = moving ??= shared(stage, true, fittingsOf(stage).signs);
    if (b.kind === 'block') return crate(stage, s, size);
    const g = b.kind === 'belt' ? belt(stage, s, size) : b.kind === 'piston' ? press(stage, s, size) : b.kind === 'gate' ? gate(stage, s, size) : undefined;
    if (g) machines.push(g);
    return g;
  };
};

/** The rooms of the icebreaker. `walls` is the bare steel of the level by room: hold (with the passage), engine room, shaft and bridge. */
export function shipInside(stage: Stage, walls: Record<Room, BufferGeometry>) {
  const s = fittingsOf(stage), rooms = { hold: hold(stage, s, walls.hold), engine: engine(stage, s, walls.engine), shaft: shaft(stage, s, walls.shaft), bridge: bridge(stage, s, walls.bridge) };
  for (const [name, room] of Object.entries(rooms)) { room.name = `inside-${name}`; stage.scene.add(room); }
  stage.each(({ eye, seconds }) => {
    // The fittings of a room are drawn only from where they can be seen; the steel around them always is.
    const { x, y, z } = eye, below = y < 9 && z > 13 && z < 69 && Math.abs(x) < 9, up = z > 60 && y > 5 && y < 21 && Math.abs(x) < 7;
    rooms.hold.visible = below && z < 52 || y >= 9 && Math.abs(x) < 12 && z > 8 && z < 46;
    rooms.engine.visible = below && z > 34 || up && y < 17.5;
    rooms.shaft.visible = below && z > 44 || up || y > 16 && z > 46 && z < 69 && Math.abs(x) < 7;
    rooms.bridge.visible = y > 9 && z > -20 && z < 69;
    const on = stage.game.powerOff ? 0 : 0.9, { lit } = s.signs; lit.emissiveIntensity += (on - lit.emissiveIntensity) * Math.min(1, seconds * 4);
  });
}
