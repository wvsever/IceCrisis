/** Which Factory parts stand for each thing in the plan of the harbour. More than one: they take turns. */
const HARBOUR = {
  'house-red': ['greenland_small_red'], 'house-blue': ['greenland_small_blue'], 'house-yellow': ['greenland_small_yellow'], 'house-green': ['greenland_small_green'],
  'house-large': ['greenland_large'], farmhouse: ['norway_farmhouse'], cabin: ['norway_rorbu'], church: ['church'], hut: ['hut'], boathouse: ['boathouse'],
  containers: ['container_stack'], container: ['container_blue', 'container_white', 'container_red'], tank: ['fuel_tank_large'], tanks: ['fuel_tanks_small'], mast: ['radio_mast'], rack: ['drying_rack'],
  skiff: ['boat_ashore'], crates: ['crates_pile'], flag: ['flagpole'], snowmobile: ['snowmobile_sled'], jetty: ['jetty_timber'], pier: ['jetty_concrete'],
  boat: ['fishing_boat'], trawler: ['trawler'], buoy: ['buoy_navigation'],
};

/** The same for the platform course. */
const SLALOM = {
  gravity: ['platform_gravity'], jackup: ['platform_jackup'], wellhead: ['platform_wellhead'], supply: ['supply_ship'], icebreaker: ['icebreaker'],
  trawler: ['trawler'], boat: ['fishing_boat'], rescue: ['rescue_boat'], buoy: ['buoy_navigation'],
};

/**
 * Landscapes that get Factory objects. `view`: the module in games/ice-race/src/view that builds it; its import of a module named `...-objects.ts` is replaced.
 * `course`: which trial or course it belongs to, only to say so when it starts.
 */
export const SCENERY = { harbour: { view: 'harbour.ts', course: 'Harbour Run', parts: HARBOUR }, slalom: { view: 'slalom.ts', course: 'Platform Slalom', parts: SLALOM } };
/** The parts that a landscape uses, each once. */
export const partsOf = name => [...new Set(Object.values(SCENERY[name].parts).flat())];
