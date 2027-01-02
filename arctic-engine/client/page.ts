/** The page of a game on foot: its elements, and what the browser remembers. */
import { NAME_LENGTH } from '../net/protocol.ts';

export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', name = '') => { const e = document.createElement(tag); if (text) e.textContent = text; if (name) e.className = name; return e; };
export const get = (id: string) => document.getElementById(id)!;
export const store = { read(k: string, s: () => Storage = () => localStorage) { try { return s().getItem(k); } catch { return null; } }, write(k: string, v: string, s: () => Storage = () => localStorage) { try { s().setItem(k, v); } catch { /* Not kept then. */ } } };

/** The page itself is the same for each game but for its words. */
export function build(game: { title: string; lead: string; keys: readonly (readonly [string, string])[]; openLand: unknown; choices?: readonly { id: string; name: string; text: string }[] }) {
  document.body.innerHTML = `
    <canvas id="view" aria-label="The game"></canvas>
    <div id="hud" hidden><div id="tags"></div><div id="top"><div id="clock"></div><div id="phase"></div></div><div id="side"></div><div id="net" role="status"></div>
      <div id="big" aria-live="assertive"></div><div id="prompt" hidden><span id="prompt-text"></span><i><b></b></i></div><div id="low"><div id="said" role="status" style="text-align:center;font-weight:600"></div><div id="meters" class="stack" style="gap:.45rem"></div></div></div>
    <main id="menu"><h1 id="title"></h1><p id="lead"></p><p id="note" role="status"></p>
      <form id="join"><label>Your name<input type="text" id="name" maxlength="${NAME_LENGTH}" autocomplete="nickname" spellcheck="false"></label><button class="main" id="enter">Open a room</button><button type="button" class="plain" id="fresh" hidden>Open a room of your own instead</button></form>
      <section id="lobby" class="stack" tabindex="-1" aria-label="Room" hidden><div class="row"><span>Room <span class="code" id="code"></span></span><button type="button" class="plain" id="copy">Copy invite link</button></div><ul id="players" class="players"></ul><fieldset id="choices" class="stack" hidden><legend>Mission</legend></fieldset>
        <div class="row"><span>Computer bears</span><button type="button" id="less" aria-label="One computer bear less">−</button><span class="count" id="bots" aria-live="polite"></span><button type="button" id="more" aria-label="One computer bear more">+</button></div><button class="main" id="start" type="button">Start</button><button class="main" id="ready" type="button">Ready</button><p id="wait" role="status"></p></section>
      <section id="results" class="stack" hidden><h2 id="result-title" tabindex="-1"></h2><div id="result-lines" class="stack"></div><ul id="result-table" class="players"></ul><button class="main" id="again" type="button">Back to the lobby</button><p id="again-wait">The host opens the next round.</p></section>
      <section id="pause" class="stack" aria-label="Menu" hidden><p>The game goes on without you.</p><button class="main" id="back" type="button">Back to the game</button><button type="button" id="leave">Leave the room</button></section><button class="main" id="retry" type="button" hidden>Try again</button>
      <details id="controls" open><summary>Controls</summary><dl id="keys"></dl></details><label>Sound volume<input type="range" id="volume" min="0" max="100" value="70"></label></main><div id="view-text" role="status" style="position:absolute;clip-path:inset(50%)"></div>`;
  if (game.openLand) get('lead').after(element('p', 'Development build. The landscape is still under review and not for release.', 'under-review'));
  get('title').textContent = game.title; get('lead').textContent = game.lead;
  for (const c of game.choices ?? []) { const label = element('label'), input = element('input'), words = element('span', c.name); input.type = 'radio'; input.name = 'choice'; input.value = c.id; words.append(element('small', c.text)); label.append(input, words); get('choices').append(label); } get('choices').hidden = !game.choices;
  for (const [k, what] of [['W A S D', 'Move'], ['Space', 'Jump; in the water, climb out'], ['Shift', 'Walk'], ['Mouse or arrows', 'Look around'], ['C', 'Look ahead'], ...game.keys, ['M', 'Sound on or off'], ['Esc or P', 'Menu, with the volume and the way out'], ['Gamepad', 'Left stick moves, A jumps, X acts, right stick looks around, Start opens the menu']] as const) { const dt = element('dt'), kbd = element('kbd', k); dt.append(kbd); get('keys').append(dt, element('dd', what)); }
}
