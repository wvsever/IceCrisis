import shape from './harbour-shape.json';
import { Land } from './land';
import { region, type Level } from './level';
import { add, box, build, type Box, type V3 } from './solid';

const BREAKERS = ['breaker-boathouse', 'breaker-stack', 'breaker-ship'] as const;
/** Kept between visits: nothing in it changes. */
const LAND = new Land(shape.land);
const SHIPS = /^(research|trawler|patrol|tug|passenger|boats|skiffs)/, ROCKS = /^(moraine|shore-blocks|waymark)/;
/** What was measured in the harbour: quays and cargo, ships, houses and stones. A tool calculated the file from the harbour itself: do not edit it. */
const measured = (): Box[] => Object.entries(shape.things).flatMap(([name, all]) => {
  const kind: Box['kind'] = SHIPS.test(name) ? 'hull-part' : ROCKS.test(name) ? 'land' : name.startsWith('houses') ? 'house' : 'quay';
  return all.map((b) => { const [x0, x1, y0, y1, z0, z1] = b as [number, number, number, number, number, number]; return { ...box(kind, x0, x1, y0, y1, z0, z1), of: name }; });
});
/** The deck of the bridge rises towards the middle. */
const bridge = (): Box[] => [-102, -96, -90, -78, -72, -66].flatMap((z, n, all) => {
  const to = all[n + 1], top = [3.5, 3.75, 4, 3.75, 3.5][n]!; if (to === undefined) return [];
  return [box('quay', 54.4, 57.6, top - 0.6, top, z, to, `bridge-${n}`), ...[54.4, 57.45].map((x) => box('quay', x, x + 0.15, top, top + 1.1, z, to, `bridge-rail-${n}`))];
});

/** What reaches too high for the measured boxes, which leave out rigging and jibs: legs of cranes and gantries, winches and lamp posts. x from and to, z from and to. */
const POSTS: [name: string, low: number, high: number, at: [number, number, number, number][]][] = [
  ['research-ship', 2.75, 7, [[-32.25, -31.75, 30.25, 31], [-29.25, -28.75, 30.25, 31], [-36.5, -35, 31.5, 33], [-14.75, -14, 33.75, 34.5], [-14.75, -14, 40.75, 41.5], [-25, -18.5, 40.5, 43]]],
  ['trawler-quay', 3.4, 9, [[-34, -30.5, -2, -1.5], [-29, -28.25, -1.25, -0.25], [-24.25, -23.5, -0.5, 0.25], [-33.75, -31.75, -0.25, 1.25], [-14.5, -13.5, -0.25, 0.5], [-29, -27, 1.5, 2], [-29, -27, 5.25, 5.5], [-33.75, -31.75, 6, 7.5], [-14.5, -13.5, 6.75, 7.5], [-24.25, -23.5, 7, 7.75], [-34, -30.5, 8.75, 9.25]]],
  ['supply-quay', 2.85, 9, [[-39.25, -38.75, 11, 11.25], [-25.75, -25.25, 11, 11.25], [-12.25, -11.75, 11, 11.25], [1.25, 1.75, 11, 11.25], [14.75, 15.25, 11, 11.25], [7.75, 8.25, 24.25, 24.75]]],
];
const posts = (): Box[] => POSTS.flatMap(([of, low, high, at]) => at.map(([x0, x1, z0, z1]) => ({ ...box(of === 'supply-quay' ? 'quay' : 'hull-part', x0, x1, low, high, z0, z1), of })));
/** Level 3: into the harbour. The quays, ships, houses and the land stand where the harbour that development builds show has them. */
export function harbour(): Level {
  const boxes: Box[] = [
    ...measured(), ...posts(), ...bridge(),
    // The floor of the sea, and the end of the land on three sides.
    box('land', -150, -4, -12, -9, -200, 200), box('land', -4, 140, -12, 60, -126, -123.2), box('land', -4, 140, -12, 60, 125.2, 128), box('land', 133.2, 136, -12, 60, -126, 128),
    // Drifting ice outside the harbour.
    box('floe', -39, -29, -0.8, 0.55, -72, -62, 'floe-start'),
    box('floe', -25.5, -19, -0.8, 0.55, -67, -60, 'floe-1'),
    box('floe', -16, -10, -0.8, 0.55, -62.5, -56.5, 'floe-2'),
    box('floe', -6.5, 0, -0.8, 0.55, -57, -49.5, 'floe-3'),
    box('floe', -1, 5, -0.8, 0.55, -46, -36.8, 'floe-4'),
    box('floe', -51, -45.5, -0.8, 0.55, -64, -58.5, 'floe-west'),
    // The quays, and the boathouse with its open door.
    box('quay', -42.25, 18, -9, 2.85, 10, 26, 'quay-supply'),
    box('quay', -7, 17, -9, 1.8, -33.5, -26.5, 'quay-fishing'),
    box('house', 20.5, 28.9, 2, 3.8, -25.6, -20.1, 'boathouse-floor'),
    box('house', 20.5, 28.9, 3.8, 6.6, -25.6, -25.4, 'boathouse-north'), box('house', 20.5, 28.9, 3.8, 6.6, -20.3, -20.1, 'boathouse-south'),
    box('house', 28.7, 28.9, 3.8, 6.6, -25.4, -20.3, 'boathouse-east'),
    box('house', 20.5, 20.7, 3.8, 6.6, -25.4, -22.9, 'boathouse-west-1'), box('house', 20.5, 20.7, 3.8, 6.6, -21.6, -20.3, 'boathouse-west-2'), box('house', 20.5, 20.7, 5.9, 6.6, -22.9, -21.6, 'boathouse-lintel'),
    box('house', 20.5, 28.9, 6.6, 6.9, -25.6, -20.1, 'boathouse-roof'),
    // A rowing boat lies in it. She walks over it.
    box('house', 22.2, 27, 3.8, 4.24, -23.5, -21.9, 'boathouse-boat'),
    // What the level itself brings: the crate, the cage, and blocks to climb from the quay up to the yard.
    box('block', -26, -24, 2.85, 4.85, 17, 19, 'crate-quay'),
    box('quay', 15.6, 18, 2.85, 4.35, 21, 24, 'own-step-1'), box('quay', 18, 20.6, 2.85, 5.85, 21, 24, 'own-step-2'),
    box('cage', 8.6, 11.4, 2.85, 5.65, 18.6, 21.4, 'cage-cub'),
  ];
  return {
    id: 3, title: 'The Sleeping Harbour', opening: 'The cub smelled fish. The tracks end where the lights begin.',
    pitch: 'The ice has carried them to a harbour. The cub followed the smell of fish ashore, and now waits in a cage for the supply ship. Siku has until the harbour wakes.',
    mass: build([add(-150, -149, -12, -11, -200, -199)]), land: LAND, boxes,
    opens: {}, gateLines: {},
    power: { levers: BREAKERS, cage: 'cage-cub', line: 'The harbour goes dark. On the quay, a lock falls open.' },
    cub: { at: [10, 2.85, 20], exit: region(40, 80, 0, 20, -123, -101.5) },
    wind: { ...region(-52, -12, 5, 14, 28, 47), push: [0, 0, -4.2], period: 8, blow: 2.2 },
    water: [{ min: [-150, -12, -200], max: [133.2, 0, 200] }],
    movers: [{ id: 'floe-2', from: [-16, -0.8, -62.5], to: [-13, -0.8, -62.5], period: 9 }],
    start: [-34, 0.55, -67],
    checkpoints: [
      { id: 'floe', ...region(-39, -29, 0, 5, -72, -62), spawn: [-34, 0.55, -67], yaw: 1.2 },
      { id: 'fishing-quay', ...region(-7, 17, 1.5, 4, -33.5, -26.5), spawn: [-1, 1.8, -28.5], yaw: Math.PI / 2 },
      { id: 'boathouse', ...region(20.7, 28.7, 3.6, 6, -25.4, -20.3), spawn: [24, 4.24, -22.6], yaw: -Math.PI / 2 },
      { id: 'yard', ...region(18, 27, 5, 9, 11.5, 30), spawn: [22, 6.3, 13.5], yaw: 0 },
      { id: 'supply-quay', ...region(-42, 18, 2.6, 4, 10, 26), spawn: [13, 2.85, 15], yaw: -Math.PI / 2 },
      { id: 'stack', ...region(-35, -29.5, 7.8, 10, 10.2, 16.5), spawn: [-30.8, 8, 14.5], yaw: Math.PI },
      { id: 'ship', ...region(-39, -12, 2.5, 4, 29.5, 46), spawn: [-24.3, 2.75, 35.2], yaw: -Math.PI / 2 },
      { id: 'bridge', ...region(52, 60, 3, 6, -74, -60), spawn: [56.2, 4.65, -66.8], yaw: Math.PI },
    ],
    levers: [
      { id: 'breaker-boathouse', at: [27.9, 3.8, -22.9], hint: 'Pull the boathouse breaker', look: 'breaker', yaw: Math.PI / 2 },
      { id: 'breaker-stack', at: [-33.6, 8, 11.2], hint: 'Pull the crane breaker', look: 'breaker', yaw: Math.PI },
      { id: 'breaker-ship', at: [-43.6, 5.75, 40.4], hint: 'Pull the ship breaker', look: 'breaker', yaw: Math.PI },
    ],
    plates: [], hearts: [], icicles: [], vents: [],
    stones: [
      { id: 'stone-west', at: [-48, 0.55, -61], text: 'As the sea ice shrinks, polar bears spend more of the year on land, and the smell of food draws some of them into towns.' },
      { id: 'stone-hill', at: [32, 3, -10], text: 'Where people and polar bears live close together, patrols use noise and light to turn a bear around before anyone gets hurt.' },
      { id: 'stone-bridge', at: [61, 8.55, -58.5], text: 'A polar bear finds most of its food by smell. It can find a seal\'s breathing hole under a thick layer of snow.' },
    ],
    fish: FISH,
    drones: [
      { id: 'drone-fishing', path: [[-3, 7.6, -30], [14, 7.6, -30]], speed: 2.8 },
      { id: 'drone-yard', path: [[23.5, 11.4, 4], [23.5, 11.4, 26]], speed: 2.8 },
      { id: 'drone-quay', path: [[-27, 10, 21], [4, 10, 21]], speed: 3.2 },
    ],
    zones: [
      { name: 'The Drift Ice', sky: 1, ...region(-150, 25, -12, 40, -200, -48) },
      { name: 'The Far Shore', sky: 1, line: 'No lights on the other side. Only the wind.', ...region(25, 140, -12, 40, -200, -64) },
      { name: 'The Fishing Quay', sky: 1, line: 'Fish. So this is what the cub smelled.', ...region(-60, 30, -12, 40, -48, -13) },
      { name: 'The Supply Quay', sky: 1, line: 'A small voice calls from a cage. The lock hums with power.', ...region(-42.5, 18.5, 2.5, 40, 9.5, 27) },
      { name: 'The Research Ship', sky: 1, line: 'Clean decks and humming boxes. The wind comes over the side.', ...region(-85, -11.5, 2.5, 40, 27, 48) },
      { name: 'The Settlement', sky: 1, line: 'Everyone is asleep. Walk softly.', ...region(4, 140, -2, 40, -64, 128) },
      { name: 'The Harbour', sky: 1, ...region(-150, 140, -12, 60, -200, 200) },
    ],
    objective(g) {
      if (g.cub) return g.pos[2] > -60 ? 'Take the cub through the settlement to the bridge in the north' : 'Cross the bridge together';
      if (g.powerOff) return 'Go to the cage on the supply quay';
      const left = BREAKERS.filter((b) => !g.levers.has(b)), done = `Cut the power: ${3 - left.length} of 3.`;
      if (left[0] === 'breaker-boathouse') return g.zone === 'The Drift Ice' ? 'Cross the drifting ice to the harbour' : 'Find the breaker in the boathouse behind the fishing quay';
      if (g.zone !== 'The Supply Quay' && g.zone !== 'The Research Ship') return `${done} Go south through the yard to the supply quay`;
      if (left[0] === 'breaker-stack') return `${done} Move the crate to the tall containers and climb them`;
      return `${done} ${g.zone === 'The Research Ship' ? 'Climb the containers to the roof on the ship' : 'Jump to the blue ship'}`;
    },
  };
}

const FISH: V3[] = [[-22, 0.55, -63.5], [-3, 0.55, -53], [3, 0.55, -40], [-5.5, 1.8, -28], [9, 1.8, -32.6], [22, 3.8, -24.6], [29, 3, -11], [24.3, 6.2, 22.2], [-10, 2.85, 13], [-41, 2.85, 24], [-30.5, 8, 11.5], [-20, 2.75, 33.4], [-33.5, 5.5, 40.5], [56, 4.02, -84.3]];
