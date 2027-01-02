/// <reference path="../../../tools/assets/development-content-module.d.ts" />
import { Group, MathUtils, Mesh, Vector3 } from 'three';
import { centre, floeOf, RATE, TOP } from '../../../arctic-engine/sim/floes.ts';
import { ADULT } from '../../../arctic-engine/sim/walker.ts';
import { run, type Game } from '../../../arctic-engine/client/client.ts';
import { release } from '../../../arctic-engine/ice/floes.ts';
import type { Result } from '../server/mode.ts';
import { advance, freezing, icePart, newSurvival, phaseOf, TUNE, unpack, type Shapes, type State, type World } from './sim/survival.ts';
import { furnish } from './view/scenery.ts';
import { openLand } from 'virtual:development-content';
import { PLACE } from './view/place.ts';
import { FILES } from './view/models.ts';
import './style.css';

const SIZE = 1.6, fish = new Map<number, Group>();
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
let phase = '', out = '';

const game: Game<World, Shapes, State, Result> = {
  id: 'last-bear-standing', title: 'Last Bear Standing', lead: 'Up to eight bears, and less and less ice. Jump to sound ice before yours breaks, stay out of the water, and be the last one left.',
  keys: [], least: 2, most: 8, sun: new Vector3(-0.62, 0.3, 0.6), look: { at: new Vector3(0, 0.6, 0), far: 21, high: 5.5 },
  model: { unpack, advance, walkers: (w) => w.bears }, field: (w) => w.field, storm: (w) => MathUtils.clamp(w.tick / RATE / 280, 0.08, 0.72),
  actors: (w) => w.bears.map((walker, n) => ({ walker, size: SIZE, climbs: ADULT.climb, hidden: !!w.out[n] && w.tick - w.out[n]! > 90 })),
  demo() { const s = newSurvival(11, 4); s.tick = 0; s.bears.forEach((b, n) => { const a = n * 1.9 + 0.4, f = s.field.floes[0]!, c = centre(s.field, f, 0); Object.assign(b, { x: c.x + Math.sin(a) * (2 + n * 0.5), z: c.z + Math.cos(a) * (2 + n * 0.5), on: f.id, yaw: a + 2.2 }); }); return s; },
  models: FILES, openLand, furnish,
  land: PLACE,
  draw({ world, models, stage, sound, now, watched, pose }) {
    const seen = new Set<number>();
    for (const f of world.fish) {
      const ice = floeOf(world.field, f.on); if (!ice) continue; seen.add(f.id);
      let g = fish.get(f.id); if (!g) { g = new Group(); const body = models.fish.scene.clone(); body.scale.setScalar(3); body.rotation.z = Math.PI / 2; body.traverse((o) => { if (o instanceof Mesh) o.castShadow = true; }); g.add(body); g.rotation.y = f.id * 2.4; g.userData.on = f.on; stage.scene.add(g); fish.set(f.id, g); }
      const c = centre(world.field, ice, world.tick), hop = Math.max(0, Math.sin(now * 7 + f.id) * Math.sin(now * 1.7 + f.id)); g.position.set(c.x + f.x, TOP + 0.13 + stage.ice.bob(world.field, ice, world.tick, now) + hop * 0.22, c.z + f.z); g.children[0]!.rotation.x = Math.sin(now * 14 + f.id) * 0.22;
    }
    for (const [id, g] of fish) if (!seen.has(id)) { stage.scene.remove(g); release(g); fish.delete(id); if (floeOf(world.field, g.userData.on as number) && world.bears.length && world.tick > 0 && world.bears[watched] && Math.hypot(g.position.x - pose(watched).x, g.position.z - pose(watched).z) < 2) sound.play('good'); }
  },
  hud({ world, mine, player, watched, alone, big, sound }) {
    const now = Math.max(0, world.tick / RATE), left = world.out.filter((o) => !o).length, me = world.bears[mine], gone = mine >= 0 && !!world.out[mine], name = phaseOf(world.tick);
    if (name !== phase) { if (phase && world.tick > 60) big(name, 2.2, true); phase = name; }
    const lost = world.out.map((o, n) => (o ? n : -1)).filter((n) => n >= 0), last = lost.sort((a, b) => world.out[b]! - world.out[a]!)[0], text = last === undefined ? '' : last === mine ? '' : `${player(last)?.name ?? 'A bear'} is out`;
    if (text && text !== out && world.tick - world.out[last!]! < 60) sound.play('ping'); out = text;
    const swims = me && (me.mode === 'swim');
    return {
      phase: name, clock: clock(TUNE.cap - now), side: [`${left} ${left === 1 ? 'bear' : 'bears'} left`, `${Math.round(icePart(world) * 100)}% of the ice left`, ...(text && world.tick - world.out[last!]! < 5 * RATE ? [text] : [])],
      meters: me ? [{ name: 'Strength', value: me.stamina / 100, low: me.stamina < 30 }] : [],
      prompt: gone || mine < 0 ? `Watching ${player(watched)?.name ?? ''}. Tab shows the next bear${alone ? ', Enter goes to the results' : ''}` : swims ? 'Swim against the ice to climb out' : me && !floeOf(world.field, me.on)?.crack && (freezing(world.tick) ? me.stamina < 60 || !freezing(world.tick - 8 * RATE) : me.stamina < 40 && world.fish.length) ? (freezing(world.tick) ? 'The cold takes your strength now. Fish gives it back' : 'Fish on the ice gives strength') : '', part: 0,
    };
  },
  results(r, room, me) {
    const mine = r.ranking.find((o) => room.slots[o.bear] === me), who = (n: number) => room.players.find((p) => p.id === room.slots[n]), first = r.ranking.filter((o) => o.place === 1);
    return {
      title: r.draw ? 'A draw' : mine?.place === 1 ? 'You are the last bear standing' : `${who(first[0]!.bear)?.name ?? 'A bear'} is the last bear standing`,
      lines: [r.draw ? `${first.length} bears went under in the same moment, after ${clock(r.seconds)}.` : `It took ${clock(r.seconds)}.`, ...(mine && mine.place > 1 ? [`You came ${nth(mine.place)}.`] : [])],
      table: r.ranking.map((o) => ({ player: who(o.bear), text: o.place === 1 ? (r.draw ? 'draw' : 'winner') : `${nth(o.place)}, ${clock(o.seconds)}` })), good: mine?.place === 1,
    };
  },
};
run(game);
