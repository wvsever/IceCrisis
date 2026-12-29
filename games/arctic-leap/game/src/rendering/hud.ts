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

const VERDICT = { safe: 'Predicted safe landing', uncertain: 'Uncertain landing', water: 'Lands in the water' } as const;
const MISS = { short: 'too short', far: 'too far', left: 'too far left', right: 'too far right' } as const;

interface Meter { row: HTMLElement; label: HTMLElement; track: HTMLElement; bar: HTMLElement; value: HTMLElement }

export class Hud {
  private readonly root: HTMLElement;
  private readonly points: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly floe: HTMLElement;
  private readonly progress: Meter;
  private readonly popup: HTMLElement;
  private readonly bottom: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly energy: Meter;
  private readonly charge: Meter;
  private panel: HTMLElement | null = null;
  private popupUntil = 0;

  constructor(private readonly container: HTMLElement) {
    this.root = element(container, 'div', 'hud');
    const score = element(this.root, 'div', 'score');
    element(score, 'span', 'hud-label', 'Score');
    this.points = element(score, 'strong');
    this.detail = element(score, 'span');
    const route = element(this.root, 'div', 'floe');
    element(route, 'span', 'hud-label', 'Course progress');
    this.floe = element(route, 'strong', 'floe-label');
    this.progress = this.meter(route, 'Route progress', 'route-progress');
    this.popup = element(this.root, 'div', 'popup');
    this.popup.setAttribute('role', 'status');
    const bottom = this.bottom = element(this.root, 'div', 'bottom');
    this.hint = element(bottom, 'div', 'hint');
    this.charge = this.meter(bottom, 'Jump', 'charge');
    this.energy = this.meter(bottom, 'Energy', 'energy');
  }

  private meter(parent: Element, label: string, name: string) {
    const row = element(parent, 'div', `meter ${name}`);
    const caption = element(row, 'span', '', label);
    const track = element(row, 'div', 'meter-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', label);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    const bar = element(track, 'i');
    const value = element(row, 'b', 'meter-value');
    value.setAttribute('aria-hidden', 'true');
    const meter = { row, label: caption, track, bar, value };
    this.setMeter(meter, 0);
    return meter;
  }

  private setMeter(meter: Meter, fraction: number, description?: string) {
    const bounded = Math.min(1, Math.max(0, fraction));
    const percent = String(Math.round(bounded * 100));
    const transform = `scaleX(${bounded})`;
    if (meter.bar.style.transform !== transform) meter.bar.style.transform = transform;
    if (meter.track.getAttribute('aria-valuenow') !== percent) meter.track.setAttribute('aria-valuenow', percent);
    if (description && meter.track.getAttribute('aria-valuetext') !== description) meter.track.setAttribute('aria-valuetext', description);
    const text = `${percent}%`;
    if (meter.value.textContent !== text) meter.value.textContent = text;
  }

  update(course: Course, state: GameState, preview: JumpPrediction | null, furthest: number, notice: string, now: number) {
    const set = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
    const { score, bear } = state;
    set(this.points, String(score.points));
    set(this.detail, `${score.fish} / ${course.fish.length} fish · ${score.metres} m · Next catch ×${nextMultiplier(score)}`);
    const floe = `Floe ${furthest + 1} of ${course.floes.length}`;
    set(this.floe, floe);
    this.setMeter(this.progress, course.floes.length > 1 ? furthest / (course.floes.length - 1) : 1, floe);
    this.charge.row.hidden = bear.charge < 0;
    this.setMeter(this.charge, bear.charge);
    const energy = state.energy / RECOVERY.energy;
    this.setMeter(this.energy, energy, energy < LOW_ENERGY ? `Low energy: ${Math.round(energy * 100)}%` : `${Math.round(energy * 100)}%`);
    this.energy.row.classList.toggle('low', energy < LOW_ENERGY);
    set(this.energy.label, energy < LOW_ENERGY ? 'Low energy' : 'Energy');
    this.charge.row.classList.toggle('full', bear.charge >= 1);
    const miss = preview && missOf(course, state.tick, bear.floe, preview);
    // A transient notice must not conceal the current landing verdict while aiming.
    const prediction = preview ? VERDICT[preview.verdict] + (miss ? `: ${MISS[miss]}` : '') : '';
    const text = prediction ? (notice ? `${prediction} · ${notice}` : prediction) : notice ? notice
      : bear.mode === 'swim' ? (climbTarget(course, state) >= 0 ? 'Press E to climb out' : 'Swim to the ice')
      : bear.mode === 'ice' && furthest === 0 ? 'Go to the edge, hold Space, let go when the landing is safe' : '';
    // With nothing to say the panel would only cover the ice in front of the bear.
    this.bottom.classList.toggle('idle', !text && energy >= 1 && bear.charge < 0);
    set(this.hint, text || (energy < LOW_ENERGY ? 'Low energy — reach the ice' : ''));
    this.bottom.dataset.verdict = preview?.verdict ?? '';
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
