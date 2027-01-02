/** A small panel over the picture with how fast it is drawn, on what, and by which build. Off until somebody ticks its box in the menu, or opens the page with `?diagnostics`. Nothing is sent anywhere. */
import './diagnostics.css';

export class Diagnostics {
  private readonly panel = Object.assign(document.createElement('pre'), { id: 'diagnostics', hidden: true }); private readonly lines: () => string[]; private next = 0;
  /** `into`: where the box comes in the menu. */
  constructor(into: Element, kept: { read(): boolean; write(on: boolean): void }, lines: () => string[]) {
    this.lines = lines; this.panel.setAttribute('aria-hidden', 'true'); document.body.append(this.panel);
    const label = document.createElement('label'), box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: new URLSearchParams(location.search).has('diagnostics') || kept.read() });
    label.className = 'check'; label.append(box, ' Show it while driving'); into.append(label); const turn = () => { this.panel.hidden = !box.checked; this.next = 0; }; turn(); box.addEventListener('change', () => { kept.write(box.checked); turn(); });
  }
  /** With each picture. Twice a second the words are new. */
  picture(now: number) { if (this.panel.hidden || now < this.next) return; this.next = now + 500; this.panel.textContent = this.lines().join('\n'); }
}
