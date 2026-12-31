import { COLORS, type FromServer, type Player } from './net/protocol.ts';
import { BOOST, lapOf, LAPS, MAX_PLAYERS, MOST_FISH, ranking, RATE, speedOf, type Race } from './sim/race.ts';
import { COURSES, courseOf } from './sim/courses.ts';
import type { Course } from './sim/track.ts';

type Room = Extract<FromServer, { t: 'room' }>;
export const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (color: number) => `#${(COLORS[color] ?? 0xffffff).toString(16).padStart(6, '0')}`;
export const time = (seconds: number) => { const t = Math.max(0, Math.round(seconds * 100)); return `${Math.floor(t / 6000)}:${String(Math.floor(t / 100) % 60).padStart(2, '0')}.${String(t % 100).padStart(2, '0')}`; };
export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;
/** These write to the page only when something is new, so a picture without news costs no layout. */
export const text = (e: Element, value: string) => { if (e.textContent !== value) e.textContent = value; };
const attribute = (e: Element, name: string, value: string) => { if (e.getAttribute(name) !== value) e.setAttribute(name, value); };
const variable = (e: HTMLElement, name: string, value: string) => { if (e.style.getPropertyValue(name) !== value) e.style.setProperty(name, value); };
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, value = '', look = '') => { const e = document.createElement(tag); if (value) e.textContent = value; if (look) e.className = look; return e; };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** A short movement that ends as the page already is. Only transform and opacity, which need no layout. */
const move = (e: Element, frames: Keyframe[], duration: number, easing = 'cubic-bezier(.2,.8,.2,1)') => { if (!calm.matches) e.animate(frames, { duration, easing }); };

function row(first: string, color: number, name: string, ...last: HTMLElement[]) {
  const li = make('li'), i = make('i'); i.style.setProperty('--c', hex(color)); li.append(make('span', first), i, make('b', name), ...last);
  return li;
}

/** What this browser knows about lap times; 0 when it knows nothing. */
export interface Times { /** Of a boat in the last race. */ best(boat: number): number; /** Best ever on this course, here. */ record(course: Course): number }

/** The people in the room, or the result of the last race. */
export function showRoom(room: Room, me: number, times: Times) {
  const { results, players, host } = room, results_ = room.phase === 'results', watching = room.phase === 'race';
  const online = players.filter((p) => p.online && !p.computer), loaded = online.filter((p) => p.ready).length, boss = players.find((p) => p.id === host);
  get('menu').dataset.view = results_ ? 'results' : 'lobby';
  const state = (p: Player) => (p.computer ? 'Computer' : !p.online ? 'Connection lost' : !p.ready ? 'Loading' : p.id === host ? 'Host' : 'Ready'), mark = (id: number, name: string) => (id === me ? `${name} (you)` : name);
  const bests = results.map((r) => times.best(room.grid.indexOf(r.id))), quickest = Math.min(...bests.filter((t) => t)), first = results[0]?.time ?? null;
  const rows = results_ ? results.map((r, n) => {
    const best = make('span', bests[n] ? time(bests[n]!) : '–', bests[n] === quickest ? 'lap quickest' : 'lap'), behind = r.time !== null && first !== null && n ? `+${(r.time - first).toFixed(2)}` : '';
    if (bests[n] === quickest) best.title = 'Fastest lap of the race';
    const li = row(`${n + 1}`, r.color, mark(r.id, r.name), best, ...(r.time === null ? [make('span', 'Not finished', 'took out')] : [make('span', time(r.time), 'took'), make('span', behind, 'behind')])); if (r.id === me) li.className = 'me'; return li;
  }) : [];
  get('players').replaceChildren(...rows, ...players.filter((p) => !(results_ && p.computer)).filter((p) => !results_ || !results.some((r) => r.id === p.id)).map((p) => { const li = row('', p.color, mark(p.id, p.name), make('span', state(p), 'state')); if (p.id === me) li.className = 'me'; return li; }));
  get('heads').hidden = !results_; showPodium(results_ ? results : []);
  const mine = results.findIndex((r) => r.id === me), own = results[mine], before = results[mine - 1];
  text(get('title'), watching ? 'A race is under way' : !results_ ? `Bears in this race: ${players.length} of ${MAX_PLAYERS}` : !own ? `${results[0]?.name ?? 'Nobody'} wins` : own.time === null ? 'Not finished' : mine === 0 ? 'You win' : `You finish ${ordinal(mine + 1)}`);
  text(get('margin'), !results_ ? '' : own && own.time !== null && mine > 0 && before?.time != null ? `${(own.time - before.time).toFixed(2)} s behind ${before.name}` : own && mine === 0 && own.time !== null && results[1]?.time != null ? `${(results[1].time - own.time).toFixed(2)} s ahead of ${results[1].name}` : own ? '' : 'You were not in this race.');

  const chosen = courseOf(room.course)!, mayChoose = host === me && !watching, courses = get('courses'), held = courses.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.course : undefined;
  courses.hidden = watching; courses.setAttribute('aria-label', mayChoose ? 'Choose the course' : 'Course');
  courses.replaceChildren(...COURSES.filter((c) => mayChoose || c === chosen).map((c) => {
    const b = make('button'), line = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path'), about = make('span'), record = times.record(c);
    line.setAttribute('viewBox', '0 0 400 330'); line.setAttribute('aria-hidden', 'true'); path.setAttribute('d', outline(c)); line.append(path);
    about.append(make('b', c.name), make('small', `${Math.round(c.LENGTH)} m, ${c.RAMPS.length ? `${c.RAMPS.length} ramps` : 'high waves'}`), make('small', record ? `Record ${time(record)}` : 'No record yet'));
    b.type = 'button'; b.dataset.course = c.id; b.disabled = !mayChoose; b.setAttribute('aria-pressed', String(c === chosen)); b.append(line, about); return b;
  }));
  // The buttons are new, so whoever chose with the keyboard would lose their place.
  if (held) courses.querySelector<HTMLElement>(`[data-course="${held}"]`)?.focus();
  const start = get<HTMLButtonElement>('start'); start.hidden = host !== me || watching; start.disabled = !players.find((p) => p.id === me)?.ready;
  get('computers').hidden = host !== me || watching; text(get('many'), String(room.computers)); get<HTMLButtonElement>('fewer').disabled = room.computers === 0; get<HTMLButtonElement>('more').disabled = room.computers >= MAX_PLAYERS - 1;
  text(start, results_ ? 'Race again' : 'Start race');
  text(get('wait'), watching ? 'You can join the next one. It opens here when this race is over.' : host !== me ? `Waiting for ${boss?.name ?? 'the host'} to start the race.`
    : online.length < 2 && !room.computers ? 'You will race alone, against the clock.' : loaded < online.length ? 'Players who are still loading miss the race if you start now.' : '');
}

/** The first three, the winner in the middle. The list below it says the same in words. */
function showPodium(results: Room['results']) {
  const e = get('podium'), best = results.slice(0, 3), key = JSON.stringify(best); if (e.dataset.key === key) return;
  e.dataset.key = key; e.hidden = best.length < 2;
  e.replaceChildren(...best.map((r, n) => { const li = make('li'), step = make('i', String(n + 1)); li.style.setProperty('--c', hex(r.color)); li.append(make('b', r.name), step); move(step, [{ transform: 'translateY(100%)' }, { transform: 'none' }], 420 + (2 - n) * 160); return li; }));
}

/** The times of your laps in this race, and the best one ever in this browser. `praise` marks the lap that was just driven as the best. */
export function showLaps({ last, best, record }: { last: number; best: number; record: number }, praise = '') {
  get('laps').hidden = !last && !record;
  get('laps').replaceChildren(...([['Last lap', last], ['Best lap', best], ['Record', record]] as const).filter(([, t]) => t).map(([name, t]) => { const p = make('span', name); if (praise && t === last) p.className = 'new'; p.append(make('b', time(t))); return p; }));
}

/** A few words in large type over the race, with a smaller line under it. */
export function call(words: string, kind: string, more: string) {
  const e = get('big'), [main, sub] = e.children as unknown as [HTMLElement, HTMLElement];
  if (main.textContent === words && sub.textContent === more) return;
  e.className = kind; text(main, words); text(sub, more);
  if (words) move(e, kind.startsWith('count') || kind === 'start' ? [{ transform: 'scale(1.35)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ transform: 'translateY(-40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 220);
}

/** Before a course can be drawn, its line stands where the picture will be. */
export function showLoading(course: Course | null, stopped: boolean) {
  const e = get('loading'), key = course ? `${course.id}${stopped}` : ''; if (e.dataset.key === key) return;
  e.dataset.key = key; e.hidden = !course; if (!course) return;
  e.classList.toggle('stopped', stopped); for (const p of e.querySelectorAll('path')) p.setAttribute('d', outline(course));
  text(e.querySelector('p')!, stopped ? '' : `Loading ${course.name}`);
}

/** Seen from above, with the same turning direction as in the race. Returns where a place in the world is on the map. */
const plan = new Map<Course, (x: number, z: number) => [number, number]>(COURSES.map((course) => {
  const b = course.LINE.reduce((b, p) => ({ l: Math.min(b.l, p.x), r: Math.max(b.r, p.x), t: Math.min(b.t, p.z), b: Math.max(b.b, p.z) }), { l: 1e9, r: -1e9, t: 1e9, b: -1e9 }), k = Math.min(360 / (b.r - b.l), 290 / (b.b - b.t));
  return [course, (x, z) => [200 + (x - (b.l + b.r) / 2) * k, 165 + (z - (b.t + b.b) / 2) * k]];
}));

const SVG = 'http://www.w3.org/2000/svg';
const outline = (c: Course) => `M${c.LINE.filter((_, n) => n % 6 === 0).map((p) => plan.get(c)!(p.x, p.z).map((v) => v.toFixed(0)).join(' ')).join('L')}Z`;

/** The part of the map that stays the same, drawn once for each course. */
const grounds = new Map<Course, { picture: HTMLCanvasElement; line: [number, number][] }>();
function groundOf(course: Course) {
  const made = grounds.get(course); if (made) return made;
  const picture = make('canvas'), c = picture.getContext('2d')!, { LINE, RAMPS } = course, spot = plan.get(course)!, line = LINE.map((p) => spot(p.x, p.z)), way = new Path2D(outline(course));
  picture.width = 400; picture.height = 330; c.lineJoin = 'round';
  c.lineWidth = 30; c.strokeStyle = 'rgba(244,250,252,.7)'; c.stroke(way); c.lineWidth = 25; c.strokeStyle = '#0a202c'; c.stroke(way); c.lineWidth = 4; c.strokeStyle = '#6f8b99'; c.stroke(way);
  // The ramps, as arrows in the direction of the race.
  c.fillStyle = '#ff6a3d'; for (const o of RAMPS) { const [x, y] = spot(o.x, o.z), at = (a: number, r: number) => [x + (o.tx * a - o.tz * r), y + (o.tz * a + o.tx * r)] as const; c.beginPath(); c.moveTo(...at(9, 0)); c.lineTo(...at(-6, 8)); c.lineTo(...at(-6, -8)); c.closePath(); c.fill(); }
  // The start line, across the course.
  const s = LINE[0]!, [x, y] = line[0]!; c.lineWidth = 6; c.strokeStyle = '#f4fafc'; c.beginPath(); c.moveTo(x - s.tz * 17, y + s.tx * 17); c.lineTo(x + s.tz * 17, y - s.tx * 17); c.stroke();
  const ground = { picture, line }; grounds.set(course, ground); return ground;
}

/** What the race showed last, to see what has changed. */
let place = -1, rows = new Map<number, { li: HTMLElement; at: number }>(), gapsDue = 0;
export function newHud() { place = -1; rows = new Map(); gapsDue = 0; get('order').dataset.key = ''; }

const away = (metres: number, lap: number) => (metres < lap ? `${Math.round(metres)} m` : metres < 2 * lap ? '1 lap' : `${Math.floor(metres / lap)} laps`);

/** `watch` is the boat in the picture, `mine` your own, below zero for someone who watches. */
export function showRace(race: Race, mine: number, watch: number, players: (Player | undefined)[]) {
  const order = ranking(race.boats), b = race.boats[watch]!, at = order.indexOf(mine) + 1, [spot, of, change] = get('place').children as unknown as [HTMLElement, HTMLElement, HTMLElement];
  text(spot.children[0]!, mine < 0 ? '' : String(at)); text(spot.children[1]!, mine < 0 ? '' : ordinal(at).slice(String(at).length)); text(of, mine < 0 ? 'Watching' : `of ${race.boats.length}`);
  if (mine >= 0 && place !== at) {
    // The grid is not a place that was won or lost.
    if (place > 0 && race.tick > RATE) {
      const won = at < place, steps = Math.abs(at - place); text(change, `${won ? '▲' : '▼'} ${steps}`); change.className = won ? 'won' : 'lost';
      for (const a of change.getAnimations()) a.cancel(); change.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], 2200);
      move(spot, [{ transform: `translateY(${won ? 45 : -45}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 300);
    }
    place = at;
  }
  const list = get('order'), key = order.map((n) => `${n}${race.boats[n]!.finish ? 'f' : ''}${players[n]?.name}`).join();
  if (list.dataset.key !== key) {
    list.dataset.key = key; const old = rows; rows = new Map(); gapsDue = 0;
    list.replaceChildren(...order.map((n, k) => { const li = row(`${k + 1}`, players[n]?.color ?? 5, players[n]?.name ?? 'Left the race', make('span')), was = old.get(n)?.at ?? k; if (n === mine) li.className = 'me'; li.style.setProperty('--at', String(k)); rows.set(n, { li, at: k }); if (was !== k) move(li, [{ transform: `translateY(${(was - k) * 100}%)` }, { transform: 'none' }], 320); return li; }));
  }
  // How far the others are from the boat in the picture. Often enough to read, not so often that it flickers.
  if (--gapsDue <= 0) { gapsDue = 6; for (const [n, { li }] of rows) { const o = race.boats[n]!; text(li.lastElementChild!, o.finish ? time(o.finish / RATE) : n === watch || race.tick < 0 || b.finish ? '' : away(Math.abs(o.progress - b.progress), race.course.LENGTH)); } }

  const lap = lapOf(race.course, b), clock = get('clock'), [counter, bars] = clock.children[0]!.children as unknown as [HTMLElement, HTMLElement];
  text(clock.children[1]!, time((b.finish || Math.max(0, race.tick)) / RATE)); text(counter, `Lap ${lap} of ${LAPS}`); attribute(clock, 'data-lap', b.finish ? 'done' : lap === LAPS ? 'last' : '');
  for (let n = 0; n < LAPS; n++) variable(bars.children[n] as HTMLElement, '--full', (b.finish ? 1 : Math.max(0, Math.min(1, b.progress / race.course.LENGTH - n))).toFixed(2));

  const speed = Math.round(speedOf(b) * 3.6); text(get('speed').children[1]!, String(speed)); attribute(get('arc'), 'stroke-dasharray', `${Math.min(160, speed)} 400`);
  const boost = get('boost'), on = b.boost > 0, look = on ? 'on' : b.fish ? 'ready' : '';
  if (boost.hidden !== mine < 0) boost.hidden = mine < 0; if (boost.className !== look) boost.className = look;
  attribute(boost, 'aria-label', on ? `Boost, ${b.fish} fish left` : b.fish ? `Boost ready, ${b.fish} fish` : 'No fish for a boost');
  for (let n = 0; n < MOST_FISH; n++) { const fish = get('fish').children[n]!, there = n < b.fish ? 'there' : ''; if (fish.getAttribute('class') !== there) { attribute(fish, 'class', there); if (there) move(fish, [{ transform: 'translateY(-60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], 260); } }
  variable(get('burn'), '--left', (b.boost / BOOST).toFixed(2)); text(boost.querySelector('p span')!, on ? `${(b.boost / RATE).toFixed(1)} s` : b.fish ? 'Boost' : 'Catch a fish');

  const c = get<HTMLCanvasElement>('map').getContext('2d')!, { picture, line } = groundOf(race.course), to = plan.get(race.course)!; c.clearRect(0, 0, 400, 330); c.drawImage(picture, 0, 0);
  // What has been driven of this lap.
  const { LENGTH } = race.course, part = b.finish ? 0 : Math.floor((((b.progress % LENGTH) + LENGTH) % LENGTH) / LENGTH * line.length);
  if (part > 1 && b.progress > 0) { c.beginPath(); for (let n = 0; n <= part; n += 4) c.lineTo(...line[n]!); c.lineWidth = 6; c.lineJoin = 'round'; c.strokeStyle = '#f4fafc'; c.stroke(); }
  for (let k = order.length; k >= 0; k--) { const n = k ? order[k - 1]! : watch; if (k && n === watch) continue; const [x, y] = to(race.boats[n]!.x, race.boats[n]!.z), own = n === watch; c.beginPath(); c.arc(x, y, own ? 14 : 10, 0, 7); c.fillStyle = hex(players[n]?.color ?? 5); c.fill(); c.lineWidth = own ? 6 : 3; c.strokeStyle = '#f4fafc'; c.stroke(); if (own) { c.beginPath(); c.arc(x, y, 18, 0, 7); c.lineWidth = 3; c.strokeStyle = '#0a202c'; c.stroke(); } }
}
