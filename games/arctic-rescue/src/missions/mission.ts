/** A mission is data: it says what is where and when, never how. The server only plays missions from `MISSIONS`. */
export interface Mission {
  id: string; name: string; version: number; /** The rules it was made for. */ rules: string;
  briefing: string; targets: string[]; fails: string[];
  /** Size of the pack ice in metres, and how far apart the middles of its pieces are. The safe shore is at z < 0. */ width: number; length: number; grain: number;
  /** Width of the water between two pieces, least and most. */ channel: readonly [number, number];
  /** How many cubs there are to bring home. */ cubs: number;
  /** Places where a cub may be, of which each gets another one by lot: across and along, 0 to 1. */ sites: readonly (readonly [number, number])[];
  /** Firm ice in the lee of an iceberg, where bears get warm. */ shelters: readonly (readonly [number, number])[];
  /** Pieces that break: seconds of the first, seconds between them, and how many at most. */ breaks: { from: number; every: number; most: number; warning: number };
  /** Storm over time: [seconds, 0 to 1]. */ storm: readonly (readonly [number, number])[];
  /** Calls of a cub that nobody has seen: seconds between two of them. */ calls: number;
  /** How much faster than in an ordinary storm everyone gets cold. */ cold: number; /** Metres from which a shelter is shown. */ shown: number;
  /** Seconds. */ cap: number; /** Seconds in which an exhausted bear can be helped. */ window: number;
}
export const LOST_CUB: Mission = {
  id: 'the-lost-cub', name: 'The Lost Cub', version: 1, rules: 'arctic-rescue/1',
  briefing: 'A cub is stranded somewhere out on the pack ice. Follow its calls, calm it, and bring it back to the shore together.',
  targets: ['Find the cub', 'Calm it and guide it over the ice', 'Get the cub and every bear to the shore'],
  fails: ['The cub freezes', 'An exhausted bear is not helped in time', 'The storm closes the way after 15 minutes'],
  width: 96, length: 330, grain: 13.5, channel: [0.8, 3.2], cubs: 1,
  sites: [[0.1, 0.95], [0.5, 0.98], [0.9, 0.95], [0.08, 0.8], [0.92, 0.8]], shelters: [[0.5, 0.72], [0.2, 0.48], [0.8, 0.48], [0.5, 0.24]],
  breaks: { from: 45, every: 9, most: 90, warning: 6 },
  storm: [[0, 0.1], [90, 0.25], [210, 0.65], [270, 0.35], [390, 0.8], [450, 0.45], [600, 1], [900, 1]],
  calls: 5, cold: 1, shown: 75, cap: 15 * 60, window: 45,
};
/** Hardly anything to see, few calls, and a cold that makes the shelters on the way matter. */
export const WHITEOUT: Mission = {
  id: 'whiteout', name: 'Whiteout', version: 1, rules: 'arctic-rescue/1',
  briefing: 'The storm is here already. You see only a few metres and the cub seldom calls: stand still and listen for it, and warm it in the shelters on the way home.',
  targets: ['Stop and listen to find the cub', 'Lead it from shelter to shelter', 'Get the cub and every bear to the shore'],
  fails: ['The cub freezes', 'An exhausted bear is not helped in time', 'The storm closes the way after 15 minutes'],
  width: 96, length: 330, grain: 13.5, channel: [0.8, 3.2], cubs: 1,
  sites: [[0.1, 0.95], [0.5, 0.97], [0.9, 0.95], [0.07, 0.78], [0.93, 0.78], [0.3, 0.86], [0.7, 0.86]], shelters: [[0.5, 0.74], [0.16, 0.56], [0.84, 0.56], [0.5, 0.4], [0.24, 0.2], [0.76, 0.2]],
  breaks: { from: 60, every: 11, most: 70, warning: 6 },
  storm: [[0, 0.5], [45, 0.8], [180, 0.7], [240, 0.95], [330, 0.72], [450, 1], [900, 1]],
  calls: 25, cold: 1.5, shown: 32, cap: 15 * 60, window: 45,
};
/** Two cubs, far apart, on ice that goes fast: the team has to split up, or hurry twice. */
export const BREAKING_ICE: Mission = {
  id: 'breaking-ice', name: 'Breaking Ice', version: 1, rules: 'arctic-rescue/1',
  briefing: 'Two cubs are stranded far apart and the pack ice is breaking up fast. Split up, or stay together and hurry: both have to come home.',
  targets: ['Find both cubs', 'Calm them and guide them over the ice', 'Get both cubs and every bear to the shore'],
  fails: ['A cub freezes', 'An exhausted bear is not helped in time', 'The storm closes the way after 15 minutes'],
  width: 96, length: 330, grain: 13.5, channel: [0.8, 3.2], cubs: 2,
  sites: [[0.08, 0.95], [0.92, 0.95], [0.08, 0.72], [0.92, 0.72]], shelters: [[0.5, 0.82], [0.2, 0.5], [0.8, 0.5], [0.5, 0.26]],
  breaks: { from: 25, every: 4.5, most: 130, warning: 5 },
  storm: [[0, 0.15], [90, 0.35], [200, 0.55], [300, 0.45], [420, 0.8], [600, 1], [900, 1]],
  calls: 8, cold: 1.1, shown: 75, cap: 15 * 60, window: 45,
};
export const MISSIONS: readonly Mission[] = [LOST_CUB, WHITEOUT, BREAKING_ICE];
/** The mission with this id, or the first one. */
export const missionOf = (id: string): Mission => MISSIONS.find((m) => m.id === id) ?? LOST_CUB;

/** What is wrong with a mission, or nothing. Checked before one is played. */
export function faults(m: Mission): string[] {
  const out: string[] = [], part = (v: number) => v >= 0 && v <= 1, need = (ok: boolean, what: string) => { if (!ok) out.push(what); };
  need(/^[a-z0-9-]+$/.test(m.id), 'id'); need(Number.isInteger(m.version) && m.version > 0, 'version'); need(m.rules === 'arctic-rescue/1', 'rules');
  need(m.width >= 40 && m.width <= 200 && m.length >= 60 && m.length <= 400 && m.grain >= 8 && m.width * m.length / m.grain ** 2 <= 400, 'size');
  need(m.channel[0] > 0.6 && m.channel[1] > m.channel[0] && m.channel[1] < m.grain / 2, 'channel');
  need(Number.isInteger(m.cubs) && m.cubs > 0 && m.cubs <= 2 && m.sites.length >= m.cubs, 'cubs'); need( [...m.sites, ...m.shelters].every(([a, b]) => part(a) && part(b)), 'places');
  need(m.breaks.from >= 0 && m.breaks.every > 0 && m.breaks.warning >= 3 && Number.isInteger(m.breaks.most) && m.breaks.most >= 0, 'breaks');
  need(m.storm.length > 0 && m.storm.every(([t, v], n) => part(v) && (n === 0 || t > m.storm[n - 1]![0])), 'storm');
  need(m.calls >= 2 && Number.isInteger(m.calls) && m.cold > 0 && m.cold <= 4 && m.shown > 0, 'senses');
  need(m.cap > 60 && m.cap <= 3600 && m.window >= 10, 'time'); need(m.targets.length > 0 && m.fails.length > 0, 'text');
  return out;
}
