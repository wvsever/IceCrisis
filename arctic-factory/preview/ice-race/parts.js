/** Which Factory parts stand for each thing in the plan of the harbour. More than one: they take turns. */
const HARBOUR = {
  'house-red': ['greenland_small_red'], 'house-blue': ['greenland_small_blue'], 'house-yellow': ['greenland_small_yellow'], 'house-green': ['greenland_small_green'],
  'house-large': ['greenland_large'], farmhouse: ['norway_farmhouse'], cabin: ['norway_rorbu'], church: ['church'], hut: ['hut'], boathouse: ['boathouse'],
  containers: ['container_stack'], container: ['container_blue', 'container_white', 'container_red'], tank: ['fuel_tank_large'], tanks: ['fuel_tanks_small'], mast: ['radio_mast'], rack: ['drying_rack'],
  skiff: ['boat_ashore'], crates: ['crates_pile'], flag: ['flagpole'], snowmobile: ['snowmobile_sled'], jetty: ['jetty_timber'], pier: ['jetty_concrete'],
  boat: ['fishing_boat'], trawler: ['trawler'], buoy: ['buoy_navigation'],
};

/** The village, the ships in the ice and the huts along the snow trail need only these; what shows the way there is the game's own. */
const TRAIL = ['house-red', 'house-blue', 'house-yellow', 'house-green', 'farmhouse', 'cabin', 'church', 'hut', 'boathouse', 'mast', 'rack', 'tanks', 'skiff', 'crates', 'flag', 'snowmobile', 'trawler', 'boat'];

/**
 * Landscapes that get Factory objects. `view`: the module in games/ice-race/src/view that builds it; its import of a module named `...-objects.ts` is replaced.
 * `course`: which trial or course it belongs to, only to say so when it starts.
 */
export const SCENERY = {
  harbour: { view: 'harbour.ts', course: 'Harbour Run', parts: HARBOUR },
  fjell: { view: 'snow/scenery.ts', course: 'Fjell Trail', parts: Object.fromEntries(TRAIL.map(thing => [thing, HARBOUR[thing]])) },
};
/** The parts that a landscape uses, each once. */
export const partsOf = name => [...new Set(Object.values(SCENERY[name].parts).flat())];
