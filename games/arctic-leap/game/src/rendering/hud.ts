import { nextMultiplier } from '../session/score';
import { RECOVERY } from '../simulation/constants';
import { missOf } from '../feedback/aim';
import { LOW_ENERGY } from '../feedback/moments';
import type { Course } from '../simulation/course';
import { climbTarget, type GameState, type JumpPrediction } from '../simulation/simulation';

export interface PanelAction { label: string; run(): void }

function element(parent: Element, tag: string, className = '', text = ''): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  parent.append(e);
  return e;
}

const VERDICT = { safe: 'Safe landing', uncertain: 'Uncertain landing', water: 'Lands in the water' } as const;
const MISS = { short: 'too short', far: 'too far', left: 'too far left', right: 'too far right' } as const;

export class Hud {
  private readonly root: HTMLElement;
  private readonly points: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly floe: HTMLElement;
  private readonly popup: HTMLElement;
  private readonly bottom: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly energy: { row: HTMLElement; bar: HTMLElement };
  private readonly charge: { row: HTMLElement; bar: HTMLElement };
  private panel: HTMLElement | null = null;
  private popupUntil = 0;

  constructor(private readonly container: HTMLElement) {
    this.root = element(container, 'div', 'hud');
    const score = element(this.root, 'div', 'score');
    this.points = element(score, 'strong');
    this.detail = element(score, 'span');
    this.floe = element(this.root, 'div', 'floe');
    this.popup = element(this.root, 'div', 'popup');
    this.popup.setAttribute('role', 'status');
    const bottom = this.bottom = element(this.root, 'div', 'bottom');
    this.hint = element(bottom, 'div', 'hint');
    this.charge = this.meter(bottom, 'Jump', 'charge');
    this.energy = this.meter(bottom, 'Energy', 'energy');
  }

  private meter(parent: Element, label: string, name: string) {
    const row = element(parent, 'div', `meter ${name}`);
    element(row, 'span', '', label);
    return { row, bar: element(element(row, 'div'), 'i') };
  }

  update(course: Course, state: GameState, preview: JumpPrediction | null, furthest: number, notice: string, now: number) {
    const set = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
    const { score, bear } = state;
    set(this.points, String(score.points));
    set(this.detail, `${score.fish} fish, ${score.metres} m, next fish ×${nextMultiplier(score)}`);
    set(this.floe, `Floe ${furthest + 1} of ${course.floes.length}`);
    this.charge.bar.style.transform = `scaleX(${Math.max(0, bear.charge)})`;
    const energy = state.energy / RECOVERY.energy;
    this.energy.bar.style.transform = `scaleX(${energy})`;
    this.energy.row.classList.toggle('low', energy < LOW_ENERGY);
    this.charge.row.classList.toggle('full', bear.charge >= 1);
    const miss = preview && missOf(course, state.tick, bear.floe, preview);
    const text = notice ? notice : preview ? VERDICT[preview.verdict] + (miss ? `: ${MISS[miss]}` : '')
      : bear.mode === 'swim' ? (climbTarget(course, state) >= 0 ? 'Press E to climb out' : 'Swim to the ice')
      : bear.mode === 'ice' && furthest === 0 ? 'Go to the edge, hold Space, let go when the landing is safe' : '';
    // With nothing to say the panel would only cover the ice in front of the bear.
    this.bottom.classList.toggle('idle', !text && energy >= 1);
    if (text || energy < 1) set(this.hint, text);
    this.popup.classList.toggle('on', now < this.popupUntil);
  }

  announce(text: string, now: number) {
    this.popup.textContent = text;
    this.popupUntil = now + 1100;
  }

  showPanel(title: string, text: string, actions: PanelAction[]) {
    this.hidePanel();
    this.panel = element(this.container, 'div', 'panel');
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', title);
    // A key still held from playing must not press the button that has just received the focus.
    this.panel.addEventListener('keydown', (e) => { if (e.repeat && e.code !== 'Tab') e.preventDefault(); });
    element(this.panel, 'h2', '', title);
    if (text) element(this.panel, 'p', '', text);
    const buttons = element(this.panel, 'div', 'buttons');
    actions.forEach(({ label, run }, i) => {
      const button = element(buttons, 'button', i ? 'plain' : '', label) as HTMLButtonElement;
      button.type = 'button';
      button.addEventListener('click', run);
      if (!i) button.focus();
    });
  }

  hidePanel() {
    this.panel?.remove();
    this.panel = null;
  }

  dispose() {
    this.hidePanel();
    this.root.remove();
  }
}
