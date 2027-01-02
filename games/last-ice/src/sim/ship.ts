import { region, type Level } from './level';
import { add, box, build, carve, toBoxes, type Box, type Op } from './solid';

/** The frozen sea around the ship, closed in by bergs. */
const SEA: Op[] = [
  add(-60, 60, -8, 0, -75, 100),
  add(-60, 60, 0, 12, -75, -60), add(-60, -30, 0, 10, -60, 86), add(30, 60, 0, 10, -60, 86), add(-60, 60, 0, 14, 86, 100),
  // The lead that the ship broke, now skinned with thin ice.
  carve(-30, 30, -7, 0, -37, -24),
  // Pressure ridges: cover on the ice, and the way up the ship's side.
  add(-9, -5, 0, 1.6, -18, -16), add(4, 9, 0, 1.8, -13, -11), add(-22, -17, 0, 2.6, -10, -5), add(18, 23, 0, 3, -48, -43), add(-20, -15, 0, 2.2, -50, -46),
  add(10, 14.5, 0, 3, 3, 8.5), add(9, 13.5, 0, 6, 9.5, 15),
];

/** The icebreaker: deck at nine metres, rooms cut out of solid steel. */
const HULL: Op[] = [
  add(-9, 9, -1, 9, 0, 76), // The bow narrows in small steps; the plates drawn over it are smooth.
  ...Array.from({ length: 18 }, (_, n) => { const w = Math.min(9, 9.05 - n * 0.4545); return add(-w, w, -1, 9, -(n + 1) / 2, -n / 2); }),
  add(-7, 7, 9, 21, 46, 70),
  // Cargo hold with its hatch.
  carve(-8, 8, 1, 8, 14, 40), carve(-4, 4, 8, 9, 22, 32),
  // Passage, engine room and the catwalk at its end.
  carve(-1.5, 1.5, 1, 4.4, 40, 44),
  carve(-8, 8, 1, 8, 44, 68),
  add(-8, 8, 1, 5.6, 61.5, 68),
  // Shaft up to the bridge.
  carve(-6.5, 6.5, 8, 16.4, 60.5, 68), carve(-2, 6, 16.4, 20.4, 64, 68),
  add(2, 6, 8, 8.6, 66.4, 68), add(2, 3.6, 8.6, 11.6, 66.4, 68), add(4.4, 6, 13.9, 14.3, 65, 68),
  // The bridge, its door and its windows.
  carve(-6, 6, 17, 20.4, 49, 64),
  carve(-1.5, 1.5, 17, 20, 46, 49), carve(-6, -2.4, 18.2, 19.8, 46, 49), carve(2.4, 6, 18.2, 19.8, 46, 49),
  add(-4, 4, 16.6, 17, 42.5, 46),
];

export const BREAKERS = ['breaker-engine', 'breaker-bridge', 'breaker-mast'] as const;

/** Level 2: aboard the icebreaker, at night. */
export function ship(): Level {
  const mass = build(SEA), hull = build(HULL);
  const belt: Box = { ...box('belt', -8, 8, 0.8, 1.06, 52, 56), belt: [0, 0, -3] };
  const boxes: Box[] = [
    ...toBoxes(mass), ...toBoxes(hull, 'hull'),
    box('crumble', -4, 0, -0.45, 0, -36, -33), box('crumble', -1, 3, -0.45, 0, -31.8, -28.8), box('crumble', -3.5, 0.5, -0.45, 0, -27.6, -25),
    // Deck.
    box('container', -7, -1, 9, 11.6, 39.2, 42.2), box('container', -7, -4.4, 11.6, 14.2, 39.2, 45),
    box('container', -8, -5.4, 9, 11.6, 15, 21), box('container', 5.4, 8, 9, 11.6, 26, 32), box('container', -2.5, 3.5, 9, 11.6, 16.5, 19.5),
    box('container', -8, -5.4, 9, 11.6, 25, 31),
    box('cage', -1.5, 1.5, 9, 11.8, 34, 37, 'cage-cub'),
    // The crane's load, going back and forth above the deck.
    box('container', -2, 2, 13.6, 16.2, 36.5, 40.5, 'load-1'), box('container', -2, 2, 12.8, 15.4, 11, 15, 'load-2'),
    // Foremast with its platform.
    box('steel', -2.5, 2.5, 14.4, 14.8, 3.5, 8.5, 'mast'), box('steel', -0.4, 0.4, 9, 14.4, 5.6, 6.4),
    // Legs of the crane.
    box('steel', -8.75, -8.25, 9, 25, 9.55, 10.05, 'crane-1'), box('steel', 8.25, 8.75, 9, 25, 9.55, 10.05, 'crane-2'),
    // Hold.
    box('container', 0, 4, 1, 3.6, 26.5, 29.5), box('container', 0, 4, 1, 6.4, 30, 32),
    box('container', 5, 8, 1, 3.6, 17, 23),
    box('block', -6, -4, 1, 3, 28, 30, 'crate'),
    box('gate', -1.5, 1.5, 1, 4.4, 40.4, 41.2, 'gate-engine'),
    // Engine room.
    belt,
    box('piston', -6, -3, -1.6, 1.4, 57.5, 60.8, 'piston-1'), box('piston', 3, 6, -1.6, 1.4, 57.5, 60.8, 'piston-2'),
    // Furniture and cargo in the rooms.
    box('steel', 3.25, 3.95, 17, 18.35, 51.2, 51.95, 'room-chair-1'), box('steel', -4.35, -3.65, 17, 18.35, 51.2, 51.95, 'room-chair-2'),
    box('steel', 4.75, 6, 17, 17.95, 56.8, 59.4, 'room-chart'), box('steel', -6, -5.2, 17, 17.95, 57, 59.4, 'room-settee'),
    box('steel', 2.4, 4.8, 17, 18.05, 49, 50.05, 'room-console-1'), box('steel', -5.2, -2.8, 17, 18.05, 49, 50.05, 'room-console-2'),
    box('steel', -7.9, -6.1, 1, 1.95, 44.1, 44.95, 'room-bench'),
    box('steel', -7.9, -6.5, 1, 2.2, 15.4, 17.7, 'room-sacks-1'), box('steel', -7.9, -6.6, 1, 1.68, 18.1, 19.9, 'room-sacks-2'), box('steel', 6.5, 7.9, 1, 2.05, 33.6, 35.6, 'room-drums-1'), box('steel', -7.9, -6.6, 1, 2.2, 32.4, 34.6, 'room-cases'),
    box('steel', 6.4, 7.9, 1, 2.5, 14.3, 15.2, 'room-spool'),
  ];
  return {
    id: 2, title: 'The Iron Ship', opening: 'The floe is empty. Drag marks lead to the lights.',
    pitch: 'The sea has frozen, and the company has sent an icebreaker to open it again. Its drones have taken the cub. Siku follows the lights across the ice.',
    mass, hull, boxes,
    opens: {}, platesOpen: 'gate-engine', gateLines: { 'gate-engine': 'The gate to the engine room is open.' },
    power: { levers: BREAKERS, cage: 'cage-cub', line: 'The whole ship goes dark. On deck, a lock falls open.' },
    cub: { at: [0, 9, 35.5], exit: region(-25, 25, -1, 2, -22, -1) },
    wind: { ...region(-9, 9, 8.9, 12.5, 0, 46), push: [4.4, 0, 0], period: 9, blow: 2.8 },
    water: [{ min: [-30, -7, -37], max: [30, -0.35, -24] }],
    movers: [
      { id: 'load-1', from: [-2, 13.6, 36.5], to: [-2, 13.6, 26], period: 11 },
      { id: 'load-2', from: [-2, 12.8, 11], to: [-2, 12.8, 21], period: 11 },
      { id: 'piston-1', from: [-6, -1.6, 57.5], to: [-6, 1.2, 57.5], period: 6 },
      { id: 'piston-2', from: [3, -1.6, 57.5], to: [3, 1.2, 57.5], period: 6, phase: 0.5 },
    ],
    start: [0, 0, -54],
    checkpoints: [
      { id: 'ice', ...region(-12, 12, -1, 3, -60, -48), spawn: [0, 0, -54], yaw: 0 },
      { id: 'lead', ...region(-30, 30, -1, 3, -24, -20), spawn: [-1.5, 0, -22], yaw: 0 },
      { id: 'side', ...region(9, 20, -1, 8, 0, 16), spawn: [16, 0, 3], yaw: -0.4 },
      { id: 'deck', ...region(-9, 9, 8.9, 10, 1, 24), spawn: [0, 9, 13], yaw: 0 },
      { id: 'hold', ...region(-8, 8, 0.5, 3, 14, 40), spawn: [-2, 1, 24], yaw: 0 },
      { id: 'engine', ...region(-8, 8, 0.5, 3, 41.3, 46), spawn: [0, 1, 42.6], yaw: 0 },
      { id: 'catwalk', ...region(-8, 8, 5.4, 7, 62, 68), spawn: [-2, 5.6, 64.5], yaw: Math.PI / 2 },
      { id: 'bridge', ...region(-6, 6, 16.8, 19, 46, 64), spawn: [4, 17, 62], yaw: Math.PI },
      { id: 'balcony', ...region(-4, 4, 16.8, 19, 42.5, 46), spawn: [0, 17, 45], yaw: Math.PI },
      { id: 'mast', ...region(-2.5, 2.5, 14.6, 17, 3.5, 8.5), spawn: [0, 14.8, 7], yaw: 0 },
    ],
    levers: [
      { id: 'breaker-engine', at: [-6, 5.6, 66], hint: 'Pull the engine breaker', look: 'breaker' },
      { id: 'breaker-bridge', at: [-4, 17, 61], hint: 'Pull the bridge breaker', look: 'breaker' },
      { id: 'breaker-mast', at: [0, 14.8, 4.6], hint: 'Pull the crane breaker', look: 'breaker', yaw: Math.PI },
    ],
    plates: [{ id: 'plate-hold', min: [-2, 1, 36], max: [0, 1, 38] }],
    hearts: [], icicles: [],
    stones: [
      { id: 'stone-ridge', at: [-24, 0, -44], text: 'Ringed seals scratch breathing holes through the sea ice with the claws on their flippers, and keep them open all winter.' },
      { id: 'stone-lead', at: [22, 0, -14], text: 'Salt drains out of sea ice as it ages. Ice that has lasted for years can be fresh enough to melt and drink.' },
      { id: 'stone-stern', at: [0, 0, 81], text: 'Polar bear cubs stay with their mother for about two and a half years. She teaches them everything about the ice.' },
    ],
    fish: [[1, 0, -30.3], [-7, 0, -14], [20.5, 3, -45.5], [12, 3, 5.8], [-6.7, 11.6, 18], [6.7, 11.6, 29], [6.5, 3.6, 20], [-7, 1, 38.5], [7, 1, 45.5], [4.5, 5.6, 62.8], [2.8, 11.6, 67.2], [5, 17, 51], [0, 9, 74], [-14, 0, 40]],
    drones: [
      { id: 'drone-ice', path: [[-10, 8, -8], [10, 8, -8], [10, 8, -17], [-10, 8, -17]], speed: 3.4 },
      { id: 'drone-hold', path: [[3.5, 6.6, 17], [3.5, 6.6, 24], [3, 6.6, 37], [3.5, 6.6, 24]], speed: 2.4 },
      { id: 'drone-deck', path: [[4, 14, 4], [4, 14, 38]], speed: 3 },
    ],
    vents: [
      { at: [0, 1, 48], size: [16, 3, 1.6], period: 4, open: 1.8, phase: 0 },
      { at: [0, 1, 50.8], size: [16, 3, 1.4], period: 4, open: 1.8, phase: 3 },
      { at: [0, 17, 55], size: [12, 3, 1.6], period: 3.6, open: 1.7, phase: 1 },
    ],
    zones: [
      { name: 'The Cargo Hold', sky: 0.1, line: 'It smells of oil and fear. The engine room is behind that gate.', ...region(-8.5, 8.5, 0.5, 8.2, 13, 40.5) },
      { name: 'The Engine Room', sky: 0.05, line: 'This is what breaks the ice.', ...region(-8.5, 8.5, 0.5, 8.2, 40.5, 69) },
      { name: 'The Shaft', sky: 0.05, ...region(-7, 7, 8.2, 16.4, 60, 69) },
      { name: 'The Bridge', sky: 0.12, line: 'From up here, all that ice looks like nothing.', ...region(-7, 7, 8.2, 21, 46, 70) },
      { name: 'The Deck', sky: 0.8, line: 'The wind takes hold of everything up here. Stay behind the steel when it blows.', ...region(-9.5, 9.5, 8.2, 40, -9.5, 77) },
      { name: 'The Frozen Sea', sky: 1, ...region(-80, 80, -12, 40, -80, 110) },
    ],
    objective(g) {
      if (g.cub) return 'Jump from the bow and take the cub home';
      if (g.powerOff) return 'Go to the cage on deck';
      const left = BREAKERS.filter((b) => !g.levers.has(b));
      if (g.zone === 'The Frozen Sea' || !g.zone) return g.pos[2] < -24 ? 'Cross the thin ice to the ship' : 'Climb the ice blocks on the left of the ship';
      if (g.zone === 'The Cargo Hold') return !left.includes('breaker-engine') ? 'Climb the containers back to the deck' : g.opened.has('gate-engine') ? 'Go through the gate to the engine room' : 'Move the crate onto the plate';
      if (g.zone === 'The Engine Room' && left.includes('breaker-engine')) return 'Ride a piston up to the breaker';
      if (g.zone === 'The Engine Room' || g.zone === 'The Shaft') return 'Climb the shaft to the bridge';
      if (g.zone === 'The Bridge' && left.includes('breaker-bridge')) return 'Pull the breaker on the bridge';
      if (left.includes('breaker-engine')) return `Cut the power: ${3 - left.length} of 3. Drop through the hatch`;
      if (left.includes('breaker-bridge')) return `Cut the power: ${3 - left.length} of 3. Reach the bridge`;
      return `Cut the power: ${3 - left.length} of 3. ${g.pos[1] < 13 ? 'Climb the containers behind the cage to the balcony' : 'Ride the crane to the foremast'}`;
    },
  };
}
