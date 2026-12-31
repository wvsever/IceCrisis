/**
 * What to do when the graphics card is lost. A reload brings everything back, so this only counts the losses of a tab and says whether a reload makes sense:
 * after two of them WebGPU is passed over, and when WebGL 2 does not last either, the page stays as it is.
 * What happens to a match or a saved game is up to the game, and so is the reload itself.
 */
import type { Backend, Requested } from './renderer.ts';

export interface RecoverySettings {
  /** Under this name the tab remembers its losses. */
  key: string;
  /** For how many milliseconds a loss counts. */
  memory?: number;
  requested: Requested;
  /** What draws now, or null before anything does. */
  backend(): Backend | null;
  /** Drawing has stopped, which is said once. `reload`: a reload is worth it; otherwise it would go wrong again. */
  stopped(why: string, reload: boolean): void;
}
export interface Recovery {
  /** For `openGraphics`: a reason to pass over WebGPU, or nothing. */
  readonly avoid: string;
  /** Drawing has stopped. `again`: another try with the same backend would go wrong in the same way. */
  lost(why: string, again?: boolean): void;
  /** Someone wants to try everything once more. */
  forget(): void;
}
/** The parts of the browser that this needs. */
export interface Tab { storage(): Pick<Storage, 'getItem' | 'setItem'>; now(): number; on(event: 'pagehide' | 'pageshow', run: () => void): void }
const TAB: Tab = { storage: () => sessionStorage, now: () => Date.now(), on: (event, run) => { addEventListener(event, run); } };

export function recovery({ key, memory = 10 * 60_000, requested, backend, stopped }: RecoverySettings, tab: Tab = TAB): Recovery {
  let over = false, leaving = false, missed: [string, boolean] | null = null;
  const read = (): number[] => { try { const v = JSON.parse(tab.storage().getItem(key) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((t) => typeof t === 'number' && tab.now() - t < memory) : []; } catch { return []; } };
  const write = (all: number[]) => { try { tab.storage().setItem(key, JSON.stringify(all)); } catch { /* Then it cannot count, and must not reload. */ } };
  function lost(why: string, again = false) {
    if (over) return;
    if (leaving) { missed ??= [why, again]; return; }
    over = true;
    const all = [...read(), ...Array<number>(again ? 2 : 1).fill(tab.now())]; write(all);
    // From WebGPU there is always WebGL 2 to go to, unless WebGPU was asked for.
    const other = requested === 'auto' && backend() === 'webgpu', hopeless = !other && (again || all.length > (requested === 'webgpu' ? 1 : 2));
    stopped(why, !hopeless && read().length === all.length);
  }
  // A page that closes also loses its graphics card. The browser may bring that page back.
  tab.on('pagehide', () => { leaving = true; }); tab.on('pageshow', () => { leaving = false; if (missed) lost(...missed); });
  return { avoid: requested === 'auto' && read().length > 1 ? 'repeated-loss' : '', lost, forget: () => write([]) };
}
