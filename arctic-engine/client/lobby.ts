/** The menu: name, room, who is there, how a match ended. During a match it opens over the game, which goes on. */
import { cleanName, isCode, MARKS } from '../net/protocol.ts';
import type { Game, World } from './game.ts';
import { element, get, store } from './page.ts';
import type { Session } from './session.ts';

export interface Wanted {
  /** Into the room with this code, or into a new one. */ enter(code: string | null): void; quit(): void; retry(): void;
  /** Let go of all keys. */ release(): void; /** Browsers allow sound after this. */ touched(): void; volume(part: number): void;
}
/** The code in the address of an invitation. */
export const invited = () => { const c = location.hash.slice(1).toUpperCase(); return isCode(c) ? c : null; };

export class Lobby<W extends World, T, S, R> {
  /** Open over a match. */ away = false; /** Said instead of anything else. */ trouble = ''; /** The game has been drawn, so a match may begin. */ settled = false;
  private readonly game: Game<W, T, S, R>; private readonly session: Session<W, T, S, R>; private readonly wanted: Wanted;
  constructor(game: Game<W, T, S, R>, session: Session<W, T, S, R>, wanted: Wanted) {
    this.game = game; this.session = session; this.wanted = wanted;
    const on = (id: string, f: () => void) => get(id).addEventListener('click', f), bots = (more: number) => session.send({ t: 'bots', count: (session.room?.bots ?? 0) + more }), { touched } = wanted;
    (get('name') as HTMLInputElement).value = store.read('bear-name') ?? '';
    if (invited()) { get('enter').textContent = `Join room ${invited()}`; get('fresh').hidden = false; }
    get('join').addEventListener('submit', (e) => { e.preventDefault(); touched(); wanted.enter(invited()); });
    on('fresh', () => { touched(); wanted.enter(null); });
    on('start', () => { touched(); session.send({ t: 'start' }); }); on('ready', () => { touched(); session.send({ t: 'ready', on: !session.player(session.me)?.ready }); });
    on('less', () => bots(-1)); on('more', () => bots(1)); on('again', () => session.send({ t: 'lobby' }));
    get('choices').addEventListener('change', (e) => session.send({ t: 'course', course: (e.target as HTMLInputElement).value }));
    on('copy', () => { void navigator.clipboard?.writeText(location.origin + location.pathname + location.hash).then(() => { get('copy').textContent = 'Copied'; }, () => {}); });
    on('back', () => this.aside(false)); on('leave', () => { wanted.quit(); this.note('You left the room. Your bear waits a while for you.'); get('name').focus(); });
    on('retry', wanted.retry);
    get('volume').addEventListener('input', (e) => wanted.volume(Number((e.target as HTMLInputElement).value) / 100));
  }

  note(s: string) { get('note').textContent = this.trouble || s; }
  /** The name that was filled in, which the browser also remembers. */
  name() { const name = cleanName((get('name') as HTMLInputElement).value); store.write('bear-name', name); return name; }
  /** Back to the first page. The session has already left. */
  closed() { get('join').hidden = false; get('lobby').hidden = get('results').hidden = true; this.aside(false); get('menu').hidden = false; get('hud').hidden = true; }
  aside(on: boolean) {
    this.away = on; get('pause').hidden = !on; this.wanted.release(); if (on && document.pointerLockElement) document.exitPointerLock();
    if (this.session.room?.phase === 'active') { get('menu').hidden = !on; if (on) get('back').focus(); else if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }
  }

  draw() {
    const { session, game, settled } = this, { room, me } = session;
    if (!room) return; const host = room.host === me, idle = room.phase !== 'active', self = session.player(me), people = room.players.filter((p) => !p.bot);
    if (!get('join').hidden) { get('join').hidden = true; (get('controls') as HTMLDetailsElement).open = false; } get('lobby').hidden = room.phase !== 'lobby'; get('results').hidden = room.phase !== 'results'; get('menu').hidden = !idle && !this.away; get('hud').hidden = idle;
    get('players').replaceChildren(...room.players.map((p) => { const li = element('li'), sign = element('span', MARKS[p.mark]!.sign, 'sign'); sign.style.color = MARKS[p.mark]!.color; sign.ariaHidden = 'true'; const what = p.bot ? 'computer' : !p.online ? 'connection lost' : p.watching ? 'watches' : p.id === room.host ? 'host' : p.ready ? 'ready' : 'not ready'; li.append(sign, element('span', p.name + (p.id === me ? ' (you)' : '')), element('small', what)); if (host && !p.bot && p.id !== me) { const b = element('button', 'Remove', 'plain'); b.type = 'button'; b.ariaLabel = `Remove ${p.name}`; b.addEventListener('click', () => session.send({ t: 'remove', id: p.id })); li.append(b); } return li; }));
    get('bots').textContent = String(room.bots); for (const id of ['less', 'more']) get(id).hidden = !host; (get('less') as HTMLButtonElement).disabled = room.bots <= 0; (get('more') as HTMLButtonElement).disabled = room.bots >= game.most - 1;
    for (const input of get('choices').querySelectorAll('input')) { input.checked = input.value === room.course; input.disabled = !host; }
    const waits = people.filter((p) => p.online && !p.watching && p.id !== room.host && !p.ready).length, count = room.players.filter((p) => p.online && !p.watching).length, start = get('start') as HTMLButtonElement, ready = get('ready') as HTMLButtonElement;
    start.hidden = !host; start.disabled = waits > 0 || count < game.least || !settled; ready.hidden = host; ready.disabled = !settled; ready.textContent = self?.ready ? 'Not ready after all' : 'Ready'; ready.ariaPressed = String(!!self?.ready);
    get('wait').textContent = !settled ? 'Loading the bears…' : host ? (count < game.least ? `You need at least ${game.least} bears. Invite someone or add a computer bear.` : waits ? `Waiting for ${waits} ${waits === 1 ? 'player' : 'players'} to be ready.` : '') : self?.ready ? 'The host starts the game.' : '';
    get('again').hidden = !host; get('again-wait').hidden = host;
  }

  /** The room went on to another phase. `ended` hears whether a match that was just played went well. */
  phase(before: string | undefined, ended: (good: boolean) => void) {
    const { session } = this, { room, me } = session; if (!room) return;
    if (room.phase === 'active') { get('view-text').textContent = 'The game has started.'; if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); return; }
    if (document.pointerLockElement) document.exitPointerLock();
    if (room.phase === 'results' && room.result) {
      const r = this.game.results(room.result, room, me); get('result-title').textContent = r.title; get('result-lines').replaceChildren(...r.lines.map((l) => element('p', l)));
      get('result-table').replaceChildren(...r.table.map(({ player, text }) => { const li = element('li'), m = player && MARKS[player.mark]!, sign = element('span', m?.sign ?? '', 'sign'); if (m) sign.style.color = m.color; sign.ariaHidden = 'true'; li.append(sign, element('span', player ? player.name + (player.id === me ? ' (you)' : '') : 'Left the game'), element('small', text)); return li; }));
      if (before === 'active') ended(r.good);
    }
    // Not onto a button: Space is still held from the last jump and would press it.
    setTimeout(() => { get(session.room?.phase === 'results' ? 'result-title' : 'lobby').focus({ preventScroll: true }); get('menu').scrollTop = 0; }, 0);
  }
}
