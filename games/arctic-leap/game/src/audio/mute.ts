const REMEMBER = 'arctic-leap.muted';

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
  private readonly listeners = new Set<(muted: boolean) => void>();

  constructor() { try { this.value = localStorage.getItem(REMEMBER) === 'yes'; } catch { /* starts with sound */ } }

  get muted() { return this.value; }

  toggle() {
    this.value = !this.value;
    try { localStorage.setItem(REMEMBER, this.value ? 'yes' : 'no'); } catch { /* lasts for this visit */ }
    for (const listener of this.listeners) listener(this.value);
  }

  /** Returns the function that ends it. */
  onChange(listener: (muted: boolean) => void): () => void {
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
    const show = (muted: boolean) => {
      button.textContent = muted ? 'Sound off' : 'Sound on';
      button.setAttribute('aria-pressed', String(muted));
    };
    button.setAttribute('aria-label', 'Mute sound');
    button.title = 'M';
    show(this.value);
    // Keeps the focus where it is, so that Space goes on charging the jump.
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', () => this.toggle());
    parent.append(button);
    const end = this.onChange(show);
    return () => { end(); button.remove(); };
  }
}
