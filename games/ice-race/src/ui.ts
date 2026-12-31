import { COLORS, type FromServer, type Player } from './net/protocol.ts';
import { BOOST, lapOf, LAPS, MAX_PLAYERS, ranking, RATE, speedOf, type Race } from './sim/race.ts';
import { COURSES, courseOf } from './sim/courses.ts';
import type { Course } from './sim/track.ts';

type Room = Extract<FromServer, { t: 'room' }>;
export const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (color: number) => `#${(COLORS[color] ?? 0xffffff).toString(16).padStart(6, '0')}`;
export const time = (seconds: number) => { const t = Math.max(0, Math.round(seconds * 100)); return `${Math.floor(t / 6000)}:${String(Math.floor(t / 100) % 60).padStart(2, '0')}.${String(t % 100).padStart(2, '0')}`; };
export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;
const text = (e: Element, value: string) => { if (e.textContent !== value) e.textContent = value; };

function row(first: string, color: number, name: string, last?: string) {
  const li = document.createElement('li'), a = document.createElement('span'), i = document.createElement('i'), b = document.createElement('b');
  a.textContent = first; i.style.setProperty('--c', hex(color)); b.textContent = name; li.append(a, i, b);
  if (last !== undefined) { const s = document.createElement('span'); s.textContent = last; li.append(s); }
  return li;
}

/** The people in the room, or the result of the last race. */
export function showRoom(room: Room, me: number) {
  const { results, players, host } = room, results_ = room.phase === 'results', watching = room.phase === 'race';
  const online = players.filter((p) => p.online && !p.computer), loaded = online.filter((p) => p.ready).length, boss = players.find((p) => p.id === host);
  text(get('title'), results_ ? 'Result' : watching ? 'A race is under way' : `Bears in this race: ${players.length} of ${MAX_PLAYERS}`);
  const state = (p: Player) => (p.computer ? 'Computer' : !p.online ? 'Connection lost' : !p.ready ? 'Loading' : p.id === host ? 'Host' : 'Ready'), mark = (id: number, name: string) => (id === me ? `${name} (you)` : name);
  get('players').replaceChildren(
    ...(results_ ? results.map((r, n) => row(`${n + 1}`, r.color, mark(r.id, r.name), r.time === null ? 'Not finished' : time(r.time))) : []),
    ...players.filter((p) => !(results_ && p.computer)).filter((p) => !results_ || !results.some((r) => r.id === p.id)).map((p) => row('', p.color, mark(p.id, p.name), state(p))),
  );
  const chosen = courseOf(room.course)!, mayChoose = host === me && !watching;
  get('courses').hidden = watching; get('courses').setAttribute('aria-label', mayChoose ? 'Choose the course' : 'Course');
  get('courses').replaceChildren(...COURSES.filter((c) => mayChoose || c === chosen).map((c) => {
    const b = document.createElement('button'), line = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path'), name = document.createElement('span');
    line.setAttribute('viewBox', '0 0 400 330'); line.setAttribute('aria-hidden', 'true'); path.setAttribute('d', `M${c.LINE.filter((_, n) => n % 6 === 0).map((p) => plan.get(c)!(p.x, p.z).map((v) => v.toFixed(0)).join(' ')).join('L')}Z`); line.append(path);
    b.type = 'button'; b.className = 'quiet'; b.dataset.course = c.id; b.disabled = !mayChoose; b.setAttribute('aria-pressed', String(c === chosen)); name.textContent = c.name; b.append(line, name); return b;
  }));
  const start = get<HTMLButtonElement>('start'); start.hidden = host !== me || watching; start.disabled = !players.find((p) => p.id === me)?.ready;
  get('computers').hidden = host !== me || watching; text(get('many'), String(room.computers)); get<HTMLButtonElement>('fewer').disabled = room.computers === 0; get<HTMLButtonElement>('more').disabled = room.computers >= MAX_PLAYERS - 1;
  text(start, results_ ? 'Race again' : 'Start race');
  text(get('wait'), watching ? 'You can join the next one. It opens here when this race is over.' : host !== me ? `Waiting for ${boss?.name ?? 'the host'} to start the race.`
    : online.length < 2 && !room.computers ? 'You will race alone, against the clock.' : loaded < online.length ? 'Players who are still loading miss the race if you start now.' : '');
}

/** The times of your laps in this race, and the best one ever in this browser. */
export function showLaps({ last, best, record }: { last: number; best: number; record: number }) {
  get('laps').hidden = !last && !record;
  get('laps').replaceChildren(...([['Last lap', last], ['Best lap', best], ['Record', record]] as const).filter(([, t]) => t).map(([name, t]) => { const p = document.createElement('span'), b = document.createElement('b'); b.textContent = time(t); p.append(name, b); return p; }));
}

/** Seen from above, with the same turning direction as in the race. Returns where a place in the world is on the map. */
const plan = new Map<Course, (x: number, z: number) => [number, number]>(COURSES.map((course) => {
  const b = course.LINE.reduce((b, p) => ({ l: Math.min(b.l, p.x), r: Math.max(b.r, p.x), t: Math.min(b.t, p.z), b: Math.max(b.b, p.z) }), { l: 1e9, r: -1e9, t: 1e9, b: -1e9 }), k = Math.min(360 / (b.r - b.l), 290 / (b.b - b.t));
  return [course, (x, z) => [200 + (x - (b.l + b.r) / 2) * k, 165 + (z - (b.t + b.b) / 2) * k]];
}));

export function showRace(race: Race, mine: number, watch: number, players: (Player | undefined)[]) {
  const order = ranking(race.boats), b = race.boats[watch]!;
  text(get('place').children[0]!, mine < 0 ? '' : ordinal(order.indexOf(mine) + 1)); text(get('place').children[1]!, mine < 0 ? 'Watching' : `of ${race.boats.length}`);
  const list = get('order'), key = order.map((n) => `${n}${race.boats[n]!.finish ? 'f' : ''}${players[n]?.name}`).join();
  if (list.dataset.key !== key) { list.dataset.key = key; list.replaceChildren(...order.map((n, k) => { const li = row(`${k + 1}`, players[n]?.color ?? 5, players[n]?.name ?? 'Left the race'); if (n === mine) li.className = 'me'; return li; })); }
  text(get('clock').children[0]!, time((b.finish || Math.max(0, race.tick)) / RATE)); text(get('clock').children[1]!, `Lap ${lapOf(race.course, b)} of ${LAPS}`);
  text(get('speed').children[0]!, String(Math.round(speedOf(b) * 3.6)));
  const boost = get('boost'), on = b.boost > 0, state = on ? 'on' : b.fish ? 'ready' : '';
  boost.hidden = mine < 0; if (boost.className !== state) boost.className = state; boost.style.setProperty('--left', `${(b.boost / BOOST) * 100}%`);
  boost.setAttribute('aria-label', on ? 'Boost' : b.fish ? `Boost ready, ${b.fish} fish` : 'No fish for a boost'); get('fish').hidden = !b.fish; get('fish').style.setProperty('--fish', String(b.fish));
  const c = get<HTMLCanvasElement>('map').getContext('2d')!; c.clearRect(0, 0, 400, 330); c.lineJoin = 'round';
  const { LINE, RAMPS } = race.course, spot = plan.get(race.course)!, line = new Path2D(); LINE.forEach((p, n) => { if (n % 4 === 0) line.lineTo(...spot(p.x, p.z)); }); line.closePath();
  c.lineWidth = 22; c.strokeStyle = 'rgba(4,22,33,.7)'; c.stroke(line); c.lineWidth = 13; c.strokeStyle = 'rgba(242,250,253,.85)'; c.stroke(line);
  // The ramps, as arrows in the direction of the race.
  c.fillStyle = '#e2461c'; c.strokeStyle = '#fff'; c.lineWidth = 2; for (const o of RAMPS) { const [x, y] = spot(o.x, o.z), at = (a: number, r: number) => [x + (o.tx * a - o.tz * r), y + (o.tz * a + o.tx * r)] as const; c.beginPath(); c.moveTo(...at(13, 0)); c.lineTo(...at(-8, 9)); c.lineTo(...at(-8, -9)); c.closePath(); c.stroke(); c.fill(); }
  const [sx, sy] = spot(LINE[0]!.x, LINE[0]!.z); c.fillStyle = '#071c28'; c.fillRect(sx - 9, sy - 2, 18, 5);
  for (const n of [...order].reverse().sort((i) => (i === mine ? 1 : 0))) { const [x, y] = spot(race.boats[n]!.x, race.boats[n]!.z); c.beginPath(); c.arc(x, y, n === mine ? 13 : 10, 0, 7); c.fillStyle = hex(players[n]?.color ?? 5); c.fill(); c.lineWidth = n === mine ? 5 : 3; c.strokeStyle = n === mine ? '#fff' : '#071c28'; c.stroke(); }
}
