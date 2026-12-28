import { Mute, openAudio } from './audio/mute';
import { MODEL_IDS } from './assets/ids';
import type { DebugView } from './game';
import type { HostAdapter } from './host/host';
import { isQuality } from './rendering/quality';

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const title = find('title'), container = find('game'), start = find<HTMLButtonElement>('start'), problem = find('problem');
const parameters = new URLSearchParams(location.search), seed = Number(parameters.get('seed'));

const quality = find<HTMLSelectElement>('quality'), REMEMBER = 'arctic-leap.graphics';
/** Browser storage may be switched off; then the choice lasts for this visit only. */
const remembered = () => { try { return localStorage.getItem(REMEMBER); } catch { return null; } };
const chosen = parameters.get('quality') ?? remembered();
if (isQuality(chosen)) quality.value = chosen;
quality.addEventListener('change', () => { try { localStorage.setItem(REMEMBER, quality.value); } catch { /* not kept */ } });

/** Drafts on this computer replace the models of the game. `?shapes` draws temporary shapes instead, for tests and comparison. */
const drafts = DRAFT_MODELS.length > 0 || DRAFT_SOUNDS.length > 0, shapes = parameters.has('shapes');
if (shapes) find('models').textContent = 'The bear, fish and ice are temporary shapes.';
else if (DRAFT_MODELS.length) find('models').textContent = `Local build with ${DRAFT_MODELS.length} factory drafts. They have not been reviewed or accepted.`;

const mute = new Mute();
mute.addButton(find('sound'));
mute.listenForKey(window);

/** The standalone page is the first host. */
const host: HostAdapter = {
  assetBaseUrl: new URL(drafts ? 'drafts/' : 'models/', document.baseURI).href,
  models: shapes ? [] : drafts ? DRAFT_MODELS : MODEL_IDS,
  levels: !drafts,
  sounds: DRAFT_SOUNDS,
  onExit() {
    container.hidden = true;
    title.hidden = false;
    start.focus();
  },
};

start.addEventListener('click', async () => {
  // First of all, while the browser still counts this as the player's click.
  const context = openAudio();
  start.disabled = true;
  start.textContent = 'Loading…';
  problem.hidden = true;
  try {
    const { startGame } = await import('./game');
    title.hidden = true;
    container.hidden = false;
    await startGame(container, host, {
      ...(context ? { audio: { context, mute } } : {}),
      dragOnly: find<HTMLInputElement>('drag').checked,
      graphicsBackend: parameters.has('debug') && parameters.get('backend') === 'webgpu' ? 'webgpu' : 'webgl2',
      graphicsProbe: parameters.has('gpuProbe'),
      graphicsRecoveryProbe: parameters.has('debug') && parameters.get('gpuProbe') === 'recovery',
      ...(isQuality(quality.value) ? { quality: quality.value } : {}),
      ...(Number.isInteger(seed) && seed > 0 ? { seed } : {}),
      // Read by the browser test and by playtest scripts; the game itself never uses it.
      ...(parameters.has('debug') ? { onDebug: (view: DebugView) => Object.assign(window, { arcticLeap: view }) } : {}),
    });
  } catch (error) {
    console.error(error);
    void context?.close().catch(() => {});
    container.replaceChildren();
    start.disabled = false;
    host.onExit();
    problem.textContent = parameters.has('debug') && parameters.get('backend') === 'webgpu'
      ? 'Experimental WebGPU startup failed. Remove backend=webgpu to use the established WebGL 2 game.'
      : 'The game could not start. It needs a desktop browser with WebGL 2 and hardware acceleration turned on.';
    problem.hidden = false;
  } finally {
    start.disabled = false;
    start.textContent = 'Start';
  }
});
