import { add, box, build, carve, toBoxes, type Box, type Op } from './solid';
import { region, type Level } from './level';

const GLACIER: Op[] = [
  add(-62, 72, -8, 22, -16, 96),
  // Shore: a beach, two ledges and a cave mouth.
  add(-12, 12, -8, 1, -27, -16),
  add(-10, -2, 1, 3.6, -20, -16),
  add(0, 10, 1, 6.2, -20, -16),
  carve(4, 9, 6.2, 10.4, -16, -6),
  // The frozen hall.
  carve(-14, 14, 2, 17, -6, 22),
  carve(-4, 4, 17, 22, 4, 12),
  add(3, 10, 2, 6.2, -6, -2.5),
  add(-6, 6, 7, 8, 18, 22),
  add(-3.5, 3.5, 2, 2.4, 4.5, 11.5),
  add(-2.5, 2.5, 2.4, 2.8, 5.5, 10.5),
  // Four pillars.
  add(-11, -8.5, 2, 17, -1, 1.5), add(-11, -8.5, 2, 17, 14.5, 17),
  add(8.5, 11, 2, 17, 0.5, 3), add(8.5, 11, 2, 17, 17, 19.5),
  // Hall of weights (west).
  carve(-16, -14, 2, 6, 4, 8),
  carve(-36, -16, 2, 13, -2, 18),
  add(-36, -32, 2, 7, 10, 18),
  carve(-30, -28, 2, 4.4, -4, -2),
  carve(-27, -23, 2, 6, 18, 23),
  // Drowned passage (east).
  carve(14, 16, 2, 6, 4, 8),
  carve(16, 26, 2, 8, -2, 14),
  carve(19, 26, -6, 2, 0, 12),
  carve(26, 40, -6, -2.6, 4, 8),
  carve(31, 34, -2.6, 3.4, 4.5, 7.5),
  carve(40, 58, 2, 17, -4, 20),
  carve(40, 47, -6, 2, -2, 14),
  add(51, 58, 2, 4.8, -4, 2),
  add(45, 49.5, 2, 9.2, 14.5, 20),
  add(40, 43.5, 8.8, 10, 12, 17),
  carve(14, 40, 10, 14, 12, 16),
  // North passage and the crater with the pump station.
  carve(-2.5, 2.5, 2, 6.5, 22, 36),
  carve(-22, 22, 2, 22, 36, 82),
  add(-9, 9, 2, 5, 75, 82),
];

const VALVES = ['valve-west', 'valve-gantry', 'valve-north'] as const;

/** Level 1: into the glacier. */
export function glacier(): Level {
  const mass = build(GLACIER);
  const boxes: Box[] = [
    ...toBoxes(mass),
    // Shore floes.
    box('floe', -5, 5, -0.8, 0.55, -64, -54, 'floe-start'),
    box('floe', -3, 3, -0.8, 0.55, -50, -44, 'floe-1'),
    box('floe', -3, 3, -0.8, 0.55, -40.5, -34.5, 'floe-2'),
    box('floe', -28, -22, -0.8, 0.55, -44, -38, 'floe-west'),
    box('cracked', 4, 9, 6.2, 10.4, -13, -12, 'crack-cave'),
    // Hall.
    box('gate', -2.5, 2.5, 2, 6.5, 22.4, 23.2, 'gate-north'),
    // Hall of weights.
    box('block', -26, -24, 2, 4, 2, 4, 'block-a'),
    box('block', -30, -28, 2, 4, -4, -2, 'block-b'),
    box('gate', -30, -28, 2, 4.4, -2, -1.6, 'gate-cage'),
    box('gate', -27, -23, 2, 6, 18.4, 19.2, 'gate-weights'),
    // Drowned passage: the climb to the heart.
    box('crumble', 51, 55, 5.3, 5.9, 5, 8, 'crumble-1'),
    box('crumble', 51, 55, 6.4, 7, 11, 14, 'crumble-2'),
    box('cracked', 38, 39, 10, 14, 12, 16, 'crack-chute'),
    // Pump station.
    box('container', 10, 16, 2, 4.6, 41, 44),
    box('container', -20, -14, 2, 4.6, 45, 48),
    box('container', -13, -10.4, 2, 4.6, 54, 60),
    box('container', -8, -2, 2, 4.6, 66, 69),
    box('container', 6, 8.6, 2, 4.6, 60, 66),
    box('steel', 13, 19, 7, 7.4, 46, 72, 'gantry'),
    box('steel', 13.2, 13.8, 2, 7, 47, 47.6), box('steel', 18.2, 18.8, 2, 7, 47, 47.6),
    box('steel', 13.2, 13.8, 2, 7, 70.4, 71), box('steel', 18.2, 18.8, 2, 7, 70.4, 71),
    box('steel', -3.5, 3.5, 2, 3.2, 55.5, 62.5, 'tower-base'),
    box('cage', -1.4, 1.4, 2, 4.8, 51, 53.8, 'cage'),
    // What stands on the site: vehicle, boiler house, tank, pumps, freight, cable reels, and the legs of the tower with the guard around the drill.
    box('steel', -21.6, -18.8, 2, 3.5, 37.6, 42.4, 'site-snowcat'), box('steel', -21.4, -19, 3.5, 4.7, 38, 40.4, 'site-snowcab'),
    box('steel', -21.9, -19.3, 2, 4.7, 51, 57, 'site-boiler'), box('steel', -21.9, -19.7, 2, 4.2, 69.6, 76, 'site-tank'),
    box('steel', 9.4, 12.2, 2, 3.4, 51.5, 56, 'site-pumps'), box('steel', -12, -9.6, 2, 3.3, 40.4, 42.8, 'site-crates'),
    box('steel', 20.2, 21.9, 2, 2.9, 47, 50.4, 'site-reel'), box('steel', -0.75, 0.75, 3.2, 4.5, 58.25, 59.75, 'site-wellhead'),
    box('steel', -3.4, -2.75, 3.2, 6.6, 55.6, 56.25, 'site-leg-1'), box('steel', 2.75, 3.4, 3.2, 6.6, 55.6, 56.25, 'site-leg-2'),
    box('steel', -3.4, -2.75, 3.2, 6.6, 61.75, 62.4, 'site-leg-3'), box('steel', 2.75, 3.4, 3.2, 6.6, 61.75, 62.4, 'site-leg-4'),
  ];
  return {
    id: 1, title: 'The Frozen Heart', opening: 'Stay on the ice, little one. I will bring the cold back.',
    pitch: 'Hot water from a drilling station is hollowing out the glacier, and the sea no longer freezes. Siku leaves her cub on the last floe and goes in to stop it.',
    mass, boxes, opens: { 'lever-cage': 'gate-cage' }, platesOpen: 'gate-weights',
    gateLines: { 'gate-cage': 'Below, a gate has opened. There is a second block behind it.', 'gate-weights': 'The way to the heart is open.', 'gate-north': 'The gate behind the altar is open.' }, altarOpens: 'gate-north',
    power: { levers: VALVES, cage: 'cage', line: 'The pumps fall silent. The cage around the heart is open.' },
    water: [
      { min: [-140, -12, -160], max: [140, 0, -16] },
      { min: [19, -6, 0], max: [40, 1.5, 12] },
      { min: [40, -6, -2], max: [47, 1.5, 14] },
    ],
    movers: [{ id: 'floe-2', from: [-3, -0.8, -40.5], to: [2.5, -0.8, -40.5], period: 9 }],
    start: [0, 0.55, -60],
    checkpoints: [
      { id: 'floe', ...region(-5, 5, 0, 5, -64, -54), spawn: [0, 0.55, -60], yaw: 0 },
      { id: 'beach', ...region(-12, 12, 0.5, 3, -27, -20), spawn: [0, 1, -24], yaw: 0 },
      { id: 'cave', ...region(3, 10, 6, 10, -20, -13), spawn: [6.5, 6.2, -17], yaw: 0 },
      { id: 'hall', ...region(-14, 14, 1.5, 9, -2, 22), spawn: [0, 2, 1], yaw: 0 },
      { id: 'weights', ...region(-36, -17, 1.5, 6, -2, 18), spawn: [-18.5, 2, 6], yaw: -Math.PI / 2 },
      { id: 'pool', ...region(16, 19, 1.5, 6, -2, 14), spawn: [17.3, 2, 6], yaw: Math.PI / 2 },
      { id: 'cavern', ...region(47, 58, 1.5, 4, -4, 20), spawn: [49, 2, 6], yaw: Math.PI / 2 },
      { id: 'chute', ...region(40, 43.5, 9.8, 13, 12, 17), spawn: [42, 10, 14.5], yaw: -Math.PI / 2 },
      { id: 'station', ...region(-3, 3, 1.5, 6, 35, 39), spawn: [0, 2, 37], yaw: 0 },
      { id: 'gantry', ...region(13, 19, 7, 10, 45, 50), spawn: [16, 7.4, 47.5], yaw: 0 },
      { id: 'north', ...region(-9, 9, 4.8, 8, 75, 82), spawn: [-6, 5, 80], yaw: Math.PI },
    ],
    levers: [
      { id: 'lever-cage', at: [-34, 7, 16], hint: 'Pull the lever', look: 'lever' },
      { id: 'valve-west', at: [-18, 2, 66], hint: 'Close the valve', look: 'valve' },
      { id: 'valve-gantry', at: [16, 7.4, 70], hint: 'Close the valve', look: 'valve' },
      { id: 'valve-north', at: [0, 5, 79.5], hint: 'Close the valve', look: 'valve' },
    ],
    plates: [
      { id: 'plate-1', min: [-22, 2, 12], max: [-20, 2, 14] },
      { id: 'plate-2', min: [-30, 2, 4], max: [-28, 2, 6] },
    ],
    hearts: [
      { id: 'heart-weights', at: [-25, 2, 21.4], name: 'Heart of Stillness' },
      { id: 'heart-water', at: [42, 10, 14.5], name: 'Heart of Tides' },
      { id: 'heart-station', at: [0, 2, 52.4], name: 'Heart of Winter', caged: true },
    ],
    stones: [
      { id: 'stone-shore', at: [-25, 0.55, -41], text: 'White ice sends most of the sunlight back to the sky. Dark open water swallows most of it, and warms.' },
      { id: 'stone-hall', at: [0, 8, 19], text: 'Polar bears hunt from the sea ice. When it melts earlier, they have less time to eat before the lean summer.' },
      { id: 'stone-pool', at: [52, 2, 18], text: 'Polar bears are strong swimmers, and some have swum for days on end. Long swims cost cubs dearly.' },
    ],
    fish: [
      [0, 0.55, -47], [2.5, 1, -23], [-6, 3.6, -18], [6.5, 6.2, -9], [-12, 2, 20], [12.4, 2, -4], [-34, 7, 12], [-18, 2, 16],
      [22, -4.5, 6], [32.5, 1, 6], [55, 4.8, -1], [53, 5.9, 6.5], [26, 10, 14], [13, 4.6, 42.5], [16, 7.4, 59], [-5, 4.6, 67.5], [-20, 2, 80], [20, 2, 79],
    ],
    drones: [
      { id: 'drone-west', path: [[-18, 7, 51], [-18, 7, 68], [-12, 7, 68], [-18, 7, 68]], speed: 2.6 },
      { id: 'drone-middle', path: [[-7, 7, 44], [7, 7, 44], [7, 7, 52], [-7, 7, 52]], speed: 3 },
      { id: 'drone-north', path: [[-7, 9.5, 78.5], [7, 9.5, 78.5]], speed: 2.4 },
    ],
    vents: [
      { at: [16, 7.4, 53], size: [6, 3, 1.6], period: 4, open: 1.7, phase: 0, off: 'valve-gantry' },
      { at: [16, 7.4, 59], size: [6, 3, 1.6], period: 4, open: 1.7, phase: 1.3, off: 'valve-gantry' },
      { at: [16, 7.4, 65], size: [6, 3, 1.6], period: 3.4, open: 1.5, phase: 2.2, off: 'valve-gantry' },
    ],
    icicles: [{ at: [0.8, 6.3, 26] }, { at: [-0.8, 6.3, 29.5] }, { at: [0.6, 6.3, 33] }, { at: [32, 13.8, 14] }, { at: [22, 13.8, 14] }],
    zones: [
      { name: 'The Broken Shore', sky: 1, ...region(-140, 140, -12, 40, -160, -15) },
      { name: 'The Frozen Hall', sky: 0.32, line: 'The old hall. Three hearts of ice once kept the sea frozen from here.', ...region(-14, 14, -8, 22, -15, 23) },
      { name: 'Hall of Weights', sky: 0.12, line: 'Blocks as heavy as a walrus. Something on the ledge above.', ...region(-37, -14, -8, 22, -5, 24) },
      { name: 'The Drowned Passage', sky: 0.08, line: 'Meltwater. It was a dry path when her mother walked it.', ...region(14, 59, -8, 22, -5, 21) },
      { name: 'Pump Station Nine', sky: 0.8, line: 'Here is the heat. Stay out of the lights.', ...region(-23, 23, -8, 40, 34, 96) },
    ],
    altar: [0, 2.8, 8],
    objective(g) {
        if (g.zone === 'The Broken Shore' || !g.zone) return g.opened.has('crack-cave') ? 'Enter the glacier' : 'Reach the cave in the glacier';
        const has = (id: string) => g.carried.includes(id) || g.placed.includes(id);
        if (g.zone === 'Pump Station Nine') {
          const left = VALVES.filter((v) => !g.levers.has(v)).length;
          if (left) return `Shut down the pumps: ${left} valve${left > 1 ? 's' : ''} left`;
          return has('heart-station') ? 'Carry the last heart back to the hall' : 'Take the heart from the drill';
        }
        if (g.zone === 'Hall of Weights' && !has('heart-weights')) return g.opened.has('gate-weights') ? 'Take the heart behind the open gate' : g.levers.has('lever-cage') ? `Set a block on each plate: ${g.plates.size} of 2` : 'Move a block to the high ledge and climb to the lever';
        if (g.zone === 'The Drowned Passage' && !has('heart-water')) return g.pos[0] < 40 ? 'Dive through the flooded tunnel' : 'Climb to the heart';
        if (g.carried.length) return `Place the ice heart${g.carried.length > 1 ? 's' : ''} on the altar`;
        if (g.placed.length >= 2) return 'Go through the gate behind the altar';
        return g.placed.length === 0 ? 'Find the ice hearts in the side halls, left and right' : `Find the ice heart in the ${has('heart-weights') ? 'drowned passage' : 'hall of weights'}`;
    },
  };
}
