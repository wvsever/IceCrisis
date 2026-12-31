/** Which Factory parts stand for each thing in the plan of the harbour. More than one: they take turns. */
const HARBOUR = {
  'house-red': ['greenland_small_red'], 'house-blue': ['greenland_small_blue'], 'house-yellow': ['greenland_small_yellow'], 'house-green': ['greenland_small_green'],
  'house-large': ['greenland_large'], farmhouse: ['norway_farmhouse'], cabin: ['norway_rorbu'], church: ['church'], hut: ['hut'], boathouse: ['boathouse'],
  containers: ['container_stack'], container: ['container_blue', 'container_white', 'container_red'], tank: ['fuel_tank_large'], tanks: ['fuel_tanks_small'], mast: ['radio_mast'], rack: ['drying_rack'],
  skiff: ['boat_ashore'], crates: ['crates_pile'], flag: ['flagpole'], snowmobile: ['snowmobile_sled'], jetty: ['jetty_timber'], pier: ['jetty_concrete'],
  boat: ['fishing_boat'], trawler: ['trawler'], buoy: ['buoy_navigation'],
};

/** The same for the passage: a camp on the ice, a settlement, two ships that lie fast and the icebreaker that sails. */
const PASSAGE = {
  'house-red': ['greenland_small_red'], 'house-blue': ['greenland_small_blue'], 'house-yellow': ['greenland_small_yellow'], 'house-large': ['greenland_large'], hut: ['hut'],
  containers: ['container_stack'], container: ['container_blue', 'container_white', 'container_red'], tanks: ['fuel_tanks_small'], mast: ['radio_mast'], rack: ['drying_rack'],
  skiff: ['boat_ashore'], crates: ['crates_pile'], flag: ['flagpole'], snowmobile: ['snowmobile_sled'], 'supply-ship': ['supply_ship'], 'rescue-boat': ['rescue_boat'], icebreaker: ['icebreaker'],
};

/** The village, the ships in the ice and the huts along the snow trail need only these; what shows the way there is the game's own. */
const TRAIL = ['house-red', 'house-blue', 'house-yellow', 'house-green', 'farmhouse', 'cabin', 'church', 'hut', 'boathouse', 'mast', 'rack', 'tanks', 'skiff', 'crates', 'flag', 'snowmobile', 'trawler', 'boat'];
/** The same for the platform course. */
const SLALOM = {
  gravity: ['platform_gravity'], jackup: ['platform_jackup'], wellhead: ['platform_wellhead'], supply: ['supply_ship'], icebreaker: ['icebreaker'],
  trawler: ['trawler'], boat: ['fishing_boat'], rescue: ['rescue_boat'], buoy: ['buoy_navigation'],
};

/**
 * Pipes that hang from a platform into the water where the course goes through it. The rules know only the legs, so these are left out: every triangle
 * that reaches below `under` and lies in one of the `boxes` [x from, x to, z from, z to], in metres from the middle of the part.
 */
export const LEFT_OUT = {
  platform_gravity: { under: 22.5, boxes: [[-15.2, 15.2, -40, 40]] },
  platform_jackup: { under: 14.5, boxes: [[-28, -20, -7, 1], [-7, 1, -26, -18]] },
};

/** Large parts with much behind them. Their distance is drawn first, so that what they hide costs nothing; see objects.js. */
export const SCREENS = new Set(['platform_gravity', 'platform_jackup', 'platform_wellhead', 'supply_ship', 'icebreaker']);

/**
 * Landscapes that get Factory objects. `view`: the module in games/ice-race/src/view that builds it; its import of a module named `...-objects.ts` is replaced.
 * `course`: which trial or course it belongs to, only to say so when it starts.
 * `look`: at dusk the lamps behind the windows are `lamps` times as strong as by day; things that `sails` names move, and their dirt and snow go along.
 */
export const SCENERY = {
  harbour: { view: 'harbour.ts', course: 'Harbour Run', parts: HARBOUR },
  passage: { view: 'passage.ts', course: 'Icebreaker Passage', parts: PASSAGE, look: { lamps: 5, sails: ['icebreaker'] } },
  slalom: { view: 'slalom.ts', course: 'Platform Slalom', parts: SLALOM },
  fjell: { view: 'snow/scenery.ts', course: 'Fjell Trail', parts: Object.fromEntries(TRAIL.map(thing => [thing, HARBOUR[thing]])) },
};
/** The parts that a landscape uses, each once. */
export const partsOf = name => [...new Set(Object.values(SCENERY[name].parts).flat())];
