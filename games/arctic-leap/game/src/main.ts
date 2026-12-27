import type { DebugView } from './game';
import type { HostAdapter } from './host/host';

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const title = find('title'), container = find('game'), start = find<HTMLButtonElement>('start'), problem = find('problem');
const parameters = new URLSearchParams(location.search), seed = Number(parameters.get('seed'));

/** The standalone page is the first host. */
const host: HostAdapter = {
  assetBaseUrl: new URL('assets/', document.baseURI).href,
  onExit() {
    container.hidden = true;
    title.hidden = false;
    start.focus();
  },
};

start.addEventListener('click', async () => {
  start.disabled = true;
  start.textContent = 'Loading…';
  problem.hidden = true;
  try {
    const { startGame } = await import('./game');
    title.hidden = true;
    container.hidden = false;
    await startGame(container, host, {
      dragOnly: find<HTMLInputElement>('drag').checked,
      ...(Number.isInteger(seed) && seed > 0 ? { seed } : {}),
      // Read by the browser test and by playtest scripts; the game itself never uses it.
      ...(parameters.has('debug') ? { onDebug: (view: DebugView) => Object.assign(window, { arcticLeap: view }) } : {}),
    });
  } catch (error) {
    console.error(error);
    container.replaceChildren();
    start.disabled = false;
    host.onExit();
    problem.textContent = 'The game could not start. It needs a desktop browser with WebGL 2 and hardware acceleration turned on.';
    problem.hidden = false;
  } finally {
    start.disabled = false;
    start.textContent = 'Start';
  }
});
