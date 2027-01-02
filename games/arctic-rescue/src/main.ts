/// <reference path="../../../tools/assets/development-content-module.d.ts" />
import { Vector3 } from 'three';
import { centre, floeOf, RATE } from '../../../arctic-engine/sim/floes.ts';
import { ADULT } from '../../../arctic-engine/sim/walker.ts';
import { run, type Game } from '../../../arctic-engine/client/client.ts';
import type { Result } from '../server/mode.ts';
import { LOST_CUB, missionOf, MISSIONS } from './missions/mission.ts';
import { ashore, CUB, foresee, newRescue, offer, sheltered, unpack, type Outcome, type Shapes, type State, type World } from './sim/rescue.ts';
import { driftIce } from './view/drift.ts';
import { landscape } from './view/landscape.ts';
import { openLand } from 'virtual:development-content';
import { FILES } from './view/models.ts';
import './style.css';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const ENDS: Record<Outcome, string> = { rescued: 'Everyone is safe', 'cub-lost': 'The cub froze', 'bear-lost': 'A bear was lost', 'too-late': 'The storm closed the way', 'nobody-left': 'The mission was given up' };
const DOES = { calm: 'Hold E to calm the cub', boost: 'Hold E to help the cub over the water', save: 'Hold E to pull the bear up', listen: 'Stand still and hold E to listen for the cub', hand: 'Hold E to guide the cub yourself' };
let called = 0, found = false;

const game: Game<World, Shapes, State, Result> = {
  id: 'arctic-rescue', title: 'Arctic Rescue', lead: 'Polar bears bring the lost back to the shore, together, over ice that breaks behind them.', choices: MISSIONS.map((m) => ({ id: m.id, name: m.name, text: m.briefing })),
  keys: [['E', 'Hold to listen, calm, help or guide'], ['1 to 5', 'Call: regroup, help, danger, safe way, found']], least: 2, most: 4, sun: new Vector3(0.55, 0.36, -0.7), look: { at: new Vector3(0, 0.9, -3), far: 13, high: 3.2 },
  model: { unpack, advance: foresee, walkers: (w) => (w.cub ? [...w.bears, w.cub.body] : w.bears) }, field: (w) => w.field, storm: (w) => w.storm,
  actors: (w) => [...w.bears.map((walker, n) => ({ walker, size: 1.7, climbs: ADULT.climb, hidden: w.away[n]! })), ...(w.cub ? [{ walker: w.cub.body, size: 0.82, climbs: CUB.climb, hidden: false, cub: true }] : [])],
  demo() { const s = newRescue(LOST_CUB, 5, 2); s.tick = 0; s.storm = 0.1; Object.assign(s.bears[0]!, { x: -1.4, z: -3.4, yaw: 0.5 }); Object.assign(s.bears[1]!, { x: 2.7, z: -5.2, yaw: -0.3 }); Object.assign(s.cub.body, { x: 0.3, z: -2.7, yaw: 0.8, on: s.shore }); return s; },
  models: FILES, openLand, furnish(stage, models) { landscape(stage, models, game.sun); stage.scenery.add(driftIce(LOST_CUB, game.sun)); },
  // A low beach with mountains behind it; the pack ice lies on the open sea before it.
  land: { at: [1880, 420], sun: new Vector3(-0.78, 0.42, 0.34), far: 300, middle: new Vector3(0, 3, 100), eyes: [[-45, 3, -20], [0, 3, -20], [45, 3, -20], [0, 3, 150], [0, 3, 320]], keep: (kind, x, z, r) => { const out = Math.max(Math.abs(x) - LOST_CUB.width / 2, z - LOST_CUB.length, -30 - z) - r; return out > (kind === 'iceberg' ? 70 : 45); } },
  draw({ world: w, tag, mine, sound, big }) {
    if (w.tick <= 0 || mine < 0 && !w.bears.length) return;
    const flat = (x: number, z: number) => { const b = w.bears[Math.max(0, mine)]!; return Math.round(Math.hypot(b.x - x, b.z - z)); }, { cub } = w;
    if (cub && !found && cub.mode === 'lost') { found = true; big('There is the cub', 2.4, true); sound.play('good'); } if (!cub) found = false;
    if (!cub && w.call) { if (w.call.tick !== called) { called = w.call.tick; sound.play('call', 0.9 - Math.min(0.6, w.call.r / 60)); } if (w.tick - w.call.tick < Math.min(8, w.mission.calls - 1) * RATE) tag('call', `◌ The cub calls\n within ${w.call.r} m, ${flat(w.call.x, w.call.z)} m away`, w.call.x, 2, w.call.z, 'goal', true); }
    if (cub && cub.mode !== 'safe') { const p = cub.body, what = cub.mode === 'lost' ? 'The cub' : cub.mode === 'blocked' ? '✋ Too wide for the cub' : cub.mode === 'wait' ? 'The cub sees no way' : p.mode === 'swim' ? '⚠ The cub is in the water' : 'Cub'; tag('cub', `${what} · ${flat(p.x, p.z)} m`, p.x, p.y + 1.15, p.z, cub.mode === 'blocked' || p.mode === 'swim' ? 'alarm' : 'goal', true); }
    if (cub && cub.mode !== 'lost' || w.bears[mine]?.on === w.shore) tag('shore', `⌂ Shore${flat(w.bears[Math.max(0, mine)]!.x, -5) > 12 && w.bears[Math.max(0, mine)]!.z > 8 ? ` · ${Math.round(w.bears[Math.max(0, mine)]!.z)} m` : ''}`, w.bears[Math.max(0, mine)]!.x * 0.5, 3.2, -9, 'goal', true);
    for (const s of w.shelters) { const f = floeOf(w.field, s.id); if (!f) continue; const c = centre(w.field, f, w.tick), d = flat(c.x, c.z); if (d < w.mission.shown && d > 6) tag(`shelter${s.id}`, `△ Shelter · ${d} m`, c.x, 4.2, c.z); }
    w.bears.forEach((b, n) => { if (n !== mine && b.mode === 'out' && !w.away[n]) tag(`out${n}`, `✋ Needs help · ${Math.ceil(w.window[n]! / RATE)} s`, b.x, 1, b.z, 'alarm', true); });
  },
  hud({ world: w, mine, player, watched }) {
    const { cub } = w, me = w.bears[mine], o = me ? offer(w, mine) : null, work = w.work.find((k) => k.by === mine), other = o && w.work.find((k) => k.at === o.at && k.by !== mine), out = me?.mode === 'out';
    const goal = !cub ? (w.mission.calls > 10 ? 'Find the cub: stop and listen' : 'Find the cub: follow its calls') : cub.mode === 'lost' ? 'Go to the cub and calm it' : cub.mode === 'safe' ? 'The cub is safe. Everyone to the shore' : cub.guide < 0 ? 'The cub needs a guide' : cub.guide === mine ? 'Lead the cub to the shore' : `Help ${player(cub.guide)?.name ?? 'the guide'} bring the cub to the shore`;
    const team = w.bears.flatMap((b, n) => (n === mine || w.away[n] ? [] : [`${player(n)?.name ?? ''}: ${b.mode === 'out' ? 'needs help' : b.mode === 'swim' ? 'swims' : ashore(w, b) ? 'on the shore' : 'on the ice'}`]));
    const storm = w.storm > 0.75 ? 'Heavy storm' : w.storm > 0.45 ? 'Storm' : w.storm > 0.2 ? 'Snow' : 'Calm';
    return {
      phase: goal, clock: clock(w.mission.cap - Math.max(0, w.tick / RATE)), side: [storm, ...(cub && cub.mode !== 'lost' ? [`Cub: ${cub.warmth > 60 ? 'warm' : cub.warmth > 30 ? 'cold, find a shelter' : '⚠ freezing'}`] : []), ...team],
      meters: me ? [{ name: 'Strength', value: me.stamina / 100, low: me.stamina < 30 }, { name: 'Warmth', value: w.warmth[mine]! / 100, low: w.warmth[mine]! < 30 }, ...(cub && cub.mode !== 'lost' ? [{ name: 'Cub', value: cub.warmth / 100, low: cub.warmth < 35 }] : [])] : [],
      prompt: w.minded[mine] ? 'The computer plays your bear while you are away. Press a key to go on yourself' : mine < 0 ? `Watching ${player(watched)?.name ?? ''}. Tab shows the next bear` : out ? `You are exhausted. Someone has to pull you up within ${Math.ceil(w.window[mine]! / RATE)} seconds` : work && o ? (o.what === 'listen' ? 'Listening for the cub…' : DOES[o.what]) : other ? `${player(other.by)?.name ?? 'Someone'} is helping` : o && (o.what !== 'listen' || Math.hypot(me!.vx, me!.vz) < 0.5) ? DOES[o.what] : me?.mode === 'swim' ? 'Swim against the ice to climb out' : me && me.on !== w.shore && sheltered(w, me) && w.warmth[mine]! < 95 ? 'You are getting warm here' : '', part: work ? work.ticks / work.need : 0,
    };
  },
  results(r, room) {
    const safe = r.outcome === 'rescued';
    return { title: ENDS[r.outcome], good: safe, lines: [missionOf(r.mission).name, safe ? `The cub and ${r.bears} bears reached the shore in ${clock(r.seconds)}.` : `After ${clock(r.seconds)}. ${r.cubSafe ? 'The cub was safe, but not every bear.' : r.found ? 'The cub was found, but did not reach the shore.' : 'The cub was not found.'}`, `Bears on the shore: ${r.safe} of ${r.bears}`, `Times the cub was helped over the water: ${r.helps}`, ...(r.saves ? [`Bears pulled out of the water: ${r.saves}`] : [])], table: room.slots.map((id) => ({ player: room.players.find((p) => p.id === id), text: '' })) };
  },
};
run(game);
