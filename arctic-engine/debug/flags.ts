/**
 * Switches for what is being tried out, so that anybody can play with and without it. A game lists its flags, asks `on`, and shows them in its menu with `panel`.
 * Most of them settle how the picture is made while it opens, so a change opens the page again. All are off until somebody switches them on.
 */
export interface Flag { /** In the menu. */ name: string; /** One line on what it does, and what to watch for. */ says: string }
/** Where the choice is kept, such as the browser's storage. */
export interface Kept { read(): string | null; write(names: string): void }

export class Flags<Id extends string> {
  readonly all: Readonly<Record<Id, Flag>>; private readonly kept: Kept; private readonly chosen: Set<Id>;
  /** `address`: the value of `flags` in the address of the page, such as `steady,clouds`. It goes before what is kept, and an empty one means none, so a link always shows the same. */
  constructor(all: Readonly<Record<Id, Flag>>, kept: Kept, address: string | null = null) {
    this.all = all; this.kept = kept; this.chosen = new Set((address ?? kept.read() ?? '').split(',').map((s) => s.trim()).filter((s): s is Id => Object.hasOwn(all, s)));
  }
  on(id: Id) { return this.chosen.has(id); }
  /** The names of those that are on, as in the address. */ get names() { return [...this.chosen].join(','); }
  set(id: Id, on: boolean) { if (on) this.chosen.add(id); else this.chosen.delete(id); this.kept.write(this.names); }
}

/** A box to tick for each flag. `changed` runs after a choice has been kept. */
export function panel<Id extends string>(flags: Flags<Id>, into: HTMLElement, changed: () => void) {
  for (const [id, { name, says }] of Object.entries(flags.all) as [Id, Flag][]) {
    const l = document.createElement('label'), box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: flags.on(id) }), text = document.createElement('span'); box.dataset.flag = id;
    text.append(Object.assign(document.createElement('b'), { textContent: name }), ` ${says}`); l.append(box, text); into.append(l); box.addEventListener('change', () => { flags.set(id, box.checked); changed(); });
  }
}
