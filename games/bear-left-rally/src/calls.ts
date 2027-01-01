/** What the co-driver says: the pace notes as cards, and aloud with a voice that is on the computer itself. */
import type { Note } from '../../../arctic-engine/sim/pace-notes.ts';

const NUMBERS = ['hairpin', 'one', 'two', 'three', 'four', 'five', 'six'];
const extras = (n: Note) => (n.kind === 'crest' ? '' : [n.long && 'long', n.tightens && 'tightens', n.opens && 'opens'].filter(Boolean).join(' '));
/** As it is said: "left four long". */
export const saidOf = (n: Note) => (n.kind === 'crest' ? (n.jump ? 'jump' : 'crest') : [n.grade ? `${n.way} ${NUMBERS[n.grade]}` : `hairpin ${n.way}`, extras(n)].filter(Boolean).join(' '));
/** An arrow that turns as far as the bend is sharp. */
function arrow(n: Note) {
  if (n.kind === 'crest') return '<svg viewBox="0 0 40 40"><path d="M3 30Q20 4 37 30" fill="none" stroke="#fff" stroke-width="5"/></svg>';
  const way = n.way === 'left' ? -1 : 1, turned = [165, 112, 92, 74, 56, 38, 22][n.grade]! * (Math.PI / 180), r = n.grade === 0 ? 7 : 13, x0 = 20 - way * (n.grade < 4 ? 9 : 4), steps: [number, number][] = [[x0, 37], [x0, 23]];
  for (let k = 1; k <= 10; k++) { const a = (turned * k) / 10; steps.push([x0 + way * r * (1 - Math.cos(a)), 23 - r * Math.sin(a)]); }
  const [ex, ey] = steps.at(-1)!, dx = way * Math.sin(turned), dy = -Math.cos(turned), tx = ex + dx * 9, ty = ey + dy * 9, f = (v: number) => v.toFixed(1);
  return `<svg viewBox="0 0 40 40"><path d="M${steps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}" fill="none" stroke="#fff" stroke-width="5"/><path d="M${f(tx)} ${f(ty)}L${f(ex - dy * 7)} ${f(ey + dx * 7)}L${f(ex + dy * 7)} ${f(ey - dx * 7)}z" fill="#fff"/></svg>`;
}
export class Calls {
  private shown = ''; private next = 0; aloud = true; private readonly list: HTMLElement; private readonly notes: readonly Note[];
  constructor(list: HTMLElement, notes: readonly Note[]) { this.list = list; this.notes = notes; }
  reset() { this.next = 0; this.shown = ''; this.list.replaceChildren(); this.quiet(); }
  quiet() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }
  /** `s` along the road at a speed in metres a second. */
  update(s: number, speed: number) {
    const ahead = Math.max(70, speed * 4.2), now = this.notes.filter((n) => n.to > s + 2 && n.from < s + ahead).slice(0, 4), key = now.map((n) => n.from).join();
    if (key !== this.shown) { this.shown = key; this.list.innerHTML = now.map((n) => `<li class="call${n.kind === 'bend' && n.grade <= 2 ? ' sharp' : ''}">${arrow(n)}<b>${n.kind === 'crest' ? '' : n.grade || 'HP'}</b><small>${n.kind === 'crest' ? (n.jump ? 'jump' : 'crest') : extras(n)}</small></li>`).join(''); }
    while (this.next < this.notes.length && this.notes[this.next]!.from < s + ahead) { const n = this.notes[this.next++]!; if (n.from > s) this.say(saidOf(n)); }
  }
  /** Only with a voice of the computer itself: others send the words to a server. */
  private say(words: string) {
    if (!this.aloud || !('speechSynthesis' in window)) return; const voice = speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith('en')); if (!voice) return;
    const u = new SpeechSynthesisUtterance(words); u.voice = voice; u.lang = voice.lang; u.rate = 1.35; speechSynthesis.speak(u);
  }
}
