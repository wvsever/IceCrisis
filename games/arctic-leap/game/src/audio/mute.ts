const REMEMBER = 'arctic-leap.muted';
const REMEMBER_VOLUME = 'arctic-leap.volume';

/** Linear master gain; invalid stored or supplied values fail back to the default. */
export function normalizeVolume(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

/** Creates the audio context. Call it directly from a click: browsers keep a context silent that was made at any other time. */
export function openAudio(): AudioContext | null {
  try {
    const context = new AudioContext({ latencyHint: 'interactive' });
    void context.resume().catch(() => {});
    return context;
  } catch { return null; }
}

/** The player's choice, remembered by the browser where it allows that. */
export class Mute {
  private value = false;
  private level = 1;
  private readonly listeners = new Set<(muted: boolean, volume: number) => void>();

  constructor() {
    try {
      this.value = localStorage.getItem(REMEMBER) === 'yes';
      const stored = localStorage.getItem(REMEMBER_VOLUME);
      if (stored !== null && stored.trim() !== '') this.level = normalizeVolume(Number(stored));
    } catch { /* starts with sound */ }
  }

  get muted() { return this.value; }
  get volume() { return this.level; }

  setVolume(volume: number) {
    const level = normalizeVolume(volume);
    if (level === this.level) return;
    this.level = level;
    try { localStorage.setItem(REMEMBER_VOLUME, String(level)); } catch { /* lasts for this visit */ }
    this.changed();
  }

  private changed() {
    for (const listener of this.listeners) listener(this.value, this.level);
  }

  toggle() {
    this.value = !this.value;
    try { localStorage.setItem(REMEMBER, this.value ? 'yes' : 'no'); } catch { /* lasts for this visit */ }
    this.changed();
  }

  /** Returns the function that ends it. */
  onChange(listener: (muted: boolean, volume: number) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** M switches the sound anywhere on the page. It is not a game key, so keys being held stay held. */
  listenForKey(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      // In a list, letters choose an entry.
      if (e.target instanceof Element && e.target.matches('select, textarea, input:not([type=checkbox])')) return;
      this.toggle();
    });
  }

  /** Adds a switch to the page; remove it with the returned function. */
  addButton(parent: Element): () => void {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mute';
    const control = document.createElement('label');
    control.className = 'volume-control';
    const caption = document.createElement('span');
    caption.textContent = 'Volume';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.setAttribute('aria-label', 'Master volume');
    const percent = document.createElement('span');
    percent.setAttribute('aria-hidden', 'true');
    control.append(caption, slider, percent);
    slider.addEventListener('input', () => this.setVolume(Number(slider.value) / 100));
    const show = (muted: boolean, volume: number) => {
      button.textContent = muted ? 'Sound off' : 'Sound on';
      button.setAttribute('aria-pressed', String(muted));
      slider.value = String(Math.round(volume * 100));
      slider.setAttribute('aria-valuetext', `${slider.value}%`);
      percent.textContent = `${slider.value}%`;
    };
    button.setAttribute('aria-label', 'Mute sound');
    button.title = 'M';
    show(this.value, this.level);
    // Keeps the focus where it is, so that Space goes on charging the jump.
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', () => this.toggle());
    parent.append(button, control);
    const end = this.onChange(show);
    return () => { end(); button.remove(); control.remove(); };
  }
}
