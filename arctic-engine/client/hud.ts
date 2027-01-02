/** What is written over the picture: words at places in the world, big words, clock, meters and the prompt. */
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import type { Pose } from '../net/pilot.ts';
import { MARKS, type Ping, type Player } from '../net/protocol.ts';
import { floeOf, RATE, type Field } from '../sim/floes.ts';
import type { Actor, Game, Scene } from './game.ts';
import { secondsLeft } from '../ice/floes.ts';
import { element, get } from './page.ts';
import type { Sound } from './sound.ts';

const { clamp } = MathUtils;
const SAY: Record<Ping, string> = { regroup: 'Regroup here', help: 'Help me', danger: 'Danger here', safe: 'Safe way', found: 'Found something' };
const SIGN: Record<Ping, string> = { regroup: '⦿', help: '✋', danger: '⚠', safe: '➜', found: '◎' };
type Tag = Scene<unknown, unknown>['tag']; type Big = Scene<unknown, unknown>['big']; type Shown = ReturnType<Game<never, unknown, unknown, unknown>['hud']>;
const put = (id: string, text: string) => { const e = get(id); if (e.textContent !== text) e.textContent = text; };

export class Hud {
  private readonly camera: PerspectiveCamera; private readonly sound: Sound; private readonly at = new Vector3(); private now = 0;
  private placed: { x: number; y: number; wide: number }[] = []; private boxes: DOMRect[] = []; private boxesDue = 0;
  private readonly tags = new Map<string, { root: HTMLElement; text: HTMLElement; used: boolean; /** Half its width on the screen, or 0 when that is not known. */ wide: number }>();
  private readonly pings: { from: number; what: Ping; x: number; z: number; until: number }[] = [];
  private bigUntil = 0; private count = 99; private crackNote = 0; private due = 0; private spoken = '';
  constructor(camera: PerspectiveCamera, sound: Sound) { this.camera = camera; this.sound = sound; }

  /** Another match, or none. */
  renew() { this.pings.length = 0; this.count = 99; get('big').textContent = ''; }
  resize() { for (const t of this.tags.values()) t.wide = 0; document.documentElement.style.setProperty('--ui', String(clamp(Math.min(innerWidth / 1280, innerHeight / 720), 0.8, 1.7))); }
  say(text: string) { get('said').textContent = text; }
  ping(from: number, what: Ping, x: number, z: number, name: string, now: number) { this.pings.push({ from, what, x, z, until: now + 6 }); this.sound.play('ping'); this.say(`${name}: ${SAY[what]}`); }

  /** Before the words of a picture. */
  begin(now: number) {
    this.now = now; for (const t of this.tags.values()) t.used = false; this.placed = [];
    if (now > this.boxesDue) { this.boxesDue = now + 0.5; this.boxes = ['top', 'side', 'low'].map((id) => get(id).getBoundingClientRect()).filter((b) => b.width > 0); }
  }
  /** After them: words that were not used again go away. */
  end() {
    for (const [id, t] of this.tags) if (!t.used) { t.root.remove(); this.tags.delete(id); }
    if (this.bigUntil && this.now > this.bigUntil) { get('big').textContent = ''; this.bigUntil = 0; }
  }

  readonly tag: Tag = (id, text, x, y, z, look = '', keep = false, color = '') => {
    const { at, tags, boxes, placed } = this;
    at.set(x, y, z).project(this.camera); const behind = at.z > 1; if (!keep && (behind || Math.abs(at.x) > 1 || Math.abs(at.y) > 1)) return;
    let t = tags.get(id); if (!t) { const root = element('div'), span = element('span'); root.append(span); get('tags').append(root); if (color) span.style.borderLeft = `.3rem solid ${color}`; if (look === 'alarm') this.aloud(text); tags.set(id, t = { root, text: span, used: true, wide: 0 }); }
    let px = behind ? -at.x : at.x, py = behind ? -1 : at.y; const over = Math.max(Math.abs(px) / 0.9, Math.abs(py) / 0.82); if (keep && (over > 1 || behind)) { const k = Math.max(over, 0.001); px /= k; py /= k; }
    t.root.className = `tag ${look}`; if (t.text.textContent !== text) { t.text.textContent = text; t.wide = 0; } const wide = t.wide ||= t.text.offsetWidth / 2 + 8;
    let sx = ((px + 1) / 2) * innerWidth, sy = ((1 - py) / 2) * innerHeight; if (keep) sx = clamp(sx, wide, Math.max(wide, innerWidth - wide));
    // Words that would lie on each other move up.
    for (let n = 0; n < 6; n++) { const o = placed.find((q) => Math.abs(q.x - sx) < q.wide + wide && Math.abs(q.y - sy) < 21); if (!o) break; sy = o.y - 22; }
    // Nor over the clock and the meters: under what is at the top, over what is at the bottom.
    for (const b of boxes) if (sx + wide > b.left && sx - wide < b.right && sy + 24 > b.top && sy - 24 < b.bottom) sy = b.top > innerHeight / 2 ? b.top - 26 : b.bottom + 26;
    placed.push({ x: sx, y: sy, wide });
    t.used = true; t.root.style.transform = `translate(${sx}px, ${sy}px)`;
  };
  readonly big: Big = (text, seconds, less = false, alarm = false) => { const b = get('big'); if (b.textContent !== text) b.textContent = text; b.className = `${less ? 'less' : ''} ${alarm ? 'alarm' : ''}`; this.bigUntil = this.now + seconds; };

  /** What both games show during a match: names, pings, the count at the start, and a warning about the ice underfoot. */
  match(tick: number, field: Field, all: readonly Actor[], mine: number, pose: (n: number) => Pose, player: (n: number) => Player | undefined) {
    const { now, pings, sound, tag, big } = this;
    all.forEach((a, n) => { const p = player(n); if (!p || a.hidden || n === mine) return; const q = pose(n), m = MARKS[p.mark]!; tag(`bear${n}`, `${m.sign} ${p.name}${p.online ? '' : ' (away)'}`, q.x, q.y + 1.75, q.z, '', false, m.color); });
    for (let n = pings.length - 1; n >= 0; n--) { const p = pings[n]!; if (now > p.until) pings.splice(n, 1); else tag(`ping${p.from}`, `${SIGN[p.what]} ${SAY[p.what]}`, p.x, 2.4, p.z, p.what === 'danger' || p.what === 'help' ? 'alarm' : 'goal', true); }
    const count = tick < 0 ? Math.ceil(-tick / RATE) : 0; if (count !== this.count) { if (count > 0 && count < 4) sound.play('count'); if (count === 0 && this.count < 9) { sound.play('go'); big('Go', 1); } this.count = count; } if (count > 0) big(count > 3 ? 'Get ready' : String(count), 0.2);
    const own = all[mine]?.walker, f = own?.on ? floeOf(field, own.on) : null; if (f?.crack && !all[mine]!.hidden) { big(`⚠ This ice breaks in ${Math.max(1, Math.ceil(secondsLeft(f, tick)))}`, 0.2, true, true); if (now > this.crackNote) { this.crackNote = now + 1; sound.play('crack', 0.6); } }
  }
  /** Clock, meters and prompt, which need not be new in every picture. `out` is a player without a bear. */
  show(seconds: number, what: () => Shown, out: () => boolean) { this.due -= seconds; if (this.due <= 0) { this.due = 0.09; this.write(what(), out()); } }
  private write(h: Shown, out: boolean) {
    put('phase', h.phase); put('clock', h.clock); put('side', ''); get('side').replaceChildren(...h.side.map((s) => element('span', s)));
    get('meters').hidden = out; h.meters.forEach((m, n) => { let e = get('meters').children[n] as HTMLElement | undefined; if (!e) { e = element('div', '', 'meter'); const i = element('i'); i.append(element('b')); e.append(element('span', m.name), i); get('meters').append(e); } e.hidden = false; if (e.firstElementChild!.textContent !== m.name) e.firstElementChild!.textContent = m.name; e.classList.toggle('low', m.low); (e.lastElementChild!.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(m.value, 0, 1)})`; e.role = 'meter'; e.ariaLabel = m.name; e.ariaValueNow = String(Math.round(m.value * 100)); }); for (const e of [...get('meters').children].slice(h.meters.length)) (e as HTMLElement).hidden = true;
    get('prompt').hidden = !h.prompt; put('prompt-text', h.prompt); if (h.prompt) this.aloud(h.prompt); (get('prompt').lastElementChild as HTMLElement).hidden = h.part <= 0; (get('prompt').lastElementChild!.firstElementChild as HTMLElement).style.transform = `scaleX(${h.part})`;
  }
  /** Read out once, not again for each second that is counted down in it. */
  private aloud(text: string) { const plain = text.replace(/\d+/g, ''); if (plain === this.spoken) return; this.spoken = plain; get('view-text').textContent = text; }
}
