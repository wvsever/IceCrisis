import type { BufferGeometry, Object3D } from 'three';
import type { V3 } from '../sim/solid';
import { type Draw, type Stage } from './stage';
import { bridge } from './ship-inside-bridge';
import { engine } from './ship-inside-engine';
import { furniture } from './ship-inside-furniture';
import { hold } from './ship-inside-hold';
import { shared, type Shared } from './ship-inside-kit';
import { Mirror, RoomLight } from './ship-inside-light';
import { belt, crate, gate, press } from './ship-inside-movers';
import type { Plan } from './light-sight';
import { shaft } from './ship-inside-shaft';
import { signs } from './ship-inside-signs';

export type Room = 'hold' | 'engine' | 'shaft' | 'bridge';
/** Two corners of each room and the place from which its picture is taken. */
const ROOMS: Record<Room, [V3, V3, V3]> = { hold: [[-8, 1, 14], [8, 8.2, 40], [-3.2, 4, 25]], engine: [[-8, 1, 44], [8, 8, 68], [0, 4.2, 54]], shaft: [[-6.5, 5.6, 60.5], [6.5, 20.4, 68], [-1, 10.5, 64.2]], bridge: [[-6, 17, 49], [6, 20.4, 64], [0, 18.9, 57]] };

/** Which rooms there are to look into, as cut out of the steel in sim/ship.ts, and what of the ship nobody sees through from outside. */
export const SHIP_PLAN: Plan = {
  cells: [{ name: 'hold', min: [-8, 1, 14], max: [8, 8, 40] }, { name: 'passage', min: [-1.5, 1, 40], max: [1.5, 4.4, 44] }, { name: 'engine', min: [-8, 1, 44], max: [8, 8, 68] }, { name: 'shaft', min: [-6.5, 8, 60.5], max: [6.5, 16.4, 68] }, { name: 'top', min: [-2, 16.4, 64], max: [6, 20.4, 68] }, { name: 'bridge', min: [-6, 17, 49], max: [6, 20.4, 64] }],
  ways: [
    { low: 'hold', high: 'outside', min: [-4, 8, 22], max: [4, 8, 32] }, { low: 'hold', high: 'passage', min: [-1.5, 1, 40], max: [1.5, 4.4, 40] }, { low: 'passage', high: 'engine', min: [-1.5, 1, 44], max: [1.5, 4.4, 44] },
    { low: 'engine', high: 'shaft', min: [-6.5, 8, 60.5], max: [6.5, 8, 68] }, { low: 'shaft', high: 'top', min: [-2, 16.4, 64], max: [6, 16.4, 68] }, { low: 'bridge', high: 'top', min: [-2, 17, 64], max: [6, 20.4, 64] },
    // Her door and the two windows at the front.
    ...([[-1.5, 1.5, 17, 20], [-6, -2.4, 18.2, 19.8], [2.4, 6, 18.2, 19.8]] as const).map(([x, X, y, Y]) => ({ low: 'outside', high: 'bridge', min: [x, y, 49] as V3, max: [X, Y, 49] as V3 })),
  ],
  dark: ['engine', 'shaft', 'top'],
  solid: [{ min: [-8.5, 2.5, 3], max: [8.5, 7.9, 74] }, { min: [-6.9, 8.5, 49.1], max: [6.9, 20.9, 69.8] }],
};

type Fittings = Record<Room, { still: Shared; moving: () => Shared }>;
const fittings = new WeakMap<Stage, Fittings>();
function fittingsOf(stage: Stage): Fittings {
  let all = fittings.get(stage); if (all) return all;
  const mirror = new Mirror(), letters = signs();
  all = Object.fromEntries((Object.keys(ROOMS) as Room[]).map((name) => { const light = new RoomLight(stage, name, ...ROOMS[name], mirror); let moving: Shared | undefined; return [name, { still: shared(stage, light, letters), moving: () => moving ??= shared(stage, light, letters, true) }]; })) as Fittings;
  // Screens and small lamps go dark with the power.
  stage.each(({ seconds }) => { const on = stage.game.powerOff ? 0 : 0.9; letters.lit.emissiveIntensity += (on - letters.lit.emissiveIntensity) * Math.min(1, seconds * 4); });
  fittings.set(stage, all); return all;
}

/** Draws the boxes inside the ship: crate, belt, pistons, gate and furniture. */
export const drawInside = (stage: Stage): Draw => {
  const machines: Object3D[] = [];
  // No sunlight gets down to the engine room, so its machines throw no shadows, and from outside nobody sees them.
  if (!stage.first && !stage.harbour) stage.each(({ eye }) => { const seen = stage.whole || eye.y < 21 && eye.z > 13 && eye.z < 69 && Math.abs(eye.x) < 9; for (const g of machines) for (const m of g.children) { m.visible = seen; m.castShadow = false; } });
  return (b, size) => {
    if (stage.first || stage.harbour) return undefined;
    const s = fittingsOf(stage);
    if (b.kind === 'block') return crate(s.hold.moving(), size);
    const g = b.kind === 'belt' ? belt(stage, s.engine.moving(), size) : b.kind === 'piston' ? press(s.engine.moving(), size) : b.kind === 'gate' ? gate(s.hold.moving(), size) : b.id?.startsWith('room-') ? furniture(s[b.min[1] > 16 ? 'bridge' : b.min[2] >= 44 ? 'engine' : 'hold'].still, b, size) : undefined;
    if (g) machines.push(g);
    return g;
  };
};

/** The rooms of the icebreaker. `walls` is the bare steel of the level by room: hold (with the passage), engine room, shaft and bridge. */
export function shipInside(stage: Stage, walls: Record<Room, BufferGeometry>) {
  const s = fittingsOf(stage), rooms = { hold: hold(stage, s.hold.still, walls.hold), engine: engine(stage, s.engine.still, walls.engine), shaft: shaft(stage, s.shaft.still, walls.shaft), bridge: bridge(stage, s.bridge.still, walls.bridge) };
  for (const [name, room] of Object.entries(rooms)) { room.name = `inside-${name}`; stage.scene.add(room); }
  stage.each(({ eye }) => {
    // The fittings of a room are drawn only from where they can be seen; the steel around them always is.
    const { x, y, z } = eye, below = y < 9 && z > 13 && z < 69 && Math.abs(x) < 9, up = z > 60 && y > 5 && y < 21 && Math.abs(x) < 7;
    rooms.hold.visible = stage.whole || below && z < 52 || y >= 9 && Math.abs(x) < 12 && z > 8 && z < 46;
    rooms.engine.visible = stage.whole || below && z > 34 || up && y < 17.5;
    rooms.shaft.visible = stage.whole || below && z > 44 || up || y > 16 && z > 46 && z < 69 && Math.abs(x) < 7;
    rooms.bridge.visible = stage.whole || y > 9 && z > -20 && z < 69;
    s.hold.still.room.mirror.draw();
  });
}
