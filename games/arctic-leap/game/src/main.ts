import { Mute, openAudio } from './audio/mute';
import { MODEL_IDS } from './assets/ids';
import { isCameraProfile } from './camera/profiles';
import { diagnosticCameraRequest } from './camera/diagnostic-view';
import { diagnosticPresentation } from './camera/diagnostic-presentation';
import type { DebugView } from './game';
import type { HostAdapter } from './host/host';
import { better, crossingCourse, FIRST, readBest, type Best, type Journey } from './session/journey';
import { isLight } from './rendering/light-names';
import { isQuality } from './rendering/quality';
import { backendRequest } from './rendering/backend-selection';
import { startupMessage } from './rendering/startup-message';

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const title = find('title'), container = find('game'), start = find<HTMLButtonElement>('start'), problem = find('problem');
const parameters = new URLSearchParams(location.search), seed = Number(parameters.get('seed'));

/** A choice on the title page: from the address first, else what the player chose last time. Browser storage may be switched off; then the choice lasts for this visit only. */
function choice(name: string, key: string, allowed: (value: unknown) => boolean) {
  const select = find<HTMLSelectElement>(name);
  let chosen = parameters.get(name);
  try { chosen ??= localStorage.getItem(key); } catch { /* not kept */ }
  if (chosen !== null && allowed(chosen)) select.value = chosen;
  select.addEventListener('change', () => { try { localStorage.setItem(key, select.value); } catch { /* not kept */ } });
  return select;
}
const quality = choice('quality', 'arctic-leap.graphics', isQuality), light = choice('light', 'arctic-leap.light', isLight);
const camera = choice('camera', 'arctic-leap.camera', isCameraProfile);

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
  ...(shapes ? {} : { backdropBaseUrl: new URL('backdrops/', document.baseURI).href }),
  sounds: DRAFT_SOUNDS,
  onExit() {
    container.hidden = true;
    title.hidden = false;
    start.focus();
  },
};

// Reads the code of the game while the player is still on the title page. Models and sounds wait for Start. If this fails, Start tries again and reports it.
void import('./game').catch(() => {});

/** A course that the address asks for stands by itself; otherwise Start begins a journey. */
const single = (Number.isInteger(seed) && seed > 0) || parameters.has('course');
const BEST = 'arctic-leap.journey';
const bestUntilNow = () => { try { return readBest(localStorage.getItem(BEST)); } catch { return null; } };
function showBest() {
  const best = bestUntilNow(), line = find('best');
  line.hidden = !best || best.points === 0;
  if (best) line.textContent = `Your best journey: ${best.points} points, ${best.crossings} ${best.crossings === 1 ? 'crossing' : 'crossings'}`;
}
showBest();

async function play(journey: Journey) {
  // First of all, while the browser still counts this as the player's click.
  const context = openAudio();
  start.disabled = true;
  start.textContent = journey.crossing > 1 ? `Loading crossing ${journey.crossing}…` : 'Loading…';
  problem.hidden = true;
  try {
    const { startGame } = await import('./game');
    const diagnosticView = diagnosticCameraRequest(parameters.get('vptCamera'),
      import.meta.env.ARCTIC_LEAP_VPT_CAMERA === '1', parameters.has('debug'), location.hostname);
    const presentation = diagnosticPresentation(diagnosticView, parameters.get('vptLight') ?? undefined,
      parameters.get('vptSurface') ?? undefined, backendRequest(parameters.has('debug'), parameters.get('backend')), parameters.get('vptPose') ?? undefined, parameters.get('vptEnvironment') ?? undefined,
      parameters.has('vptCameraBatch') ? parameters.get('vptCameraBatch') === '1' : undefined,
      parameters.has('vptCameraSequence') ? parameters.get('vptCameraSequence') === '1' : undefined,
      parameters.has('vptPreviewBatch') ? parameters.get('vptPreviewBatch') === '1' : undefined);
    if (diagnosticView && parameters.has('fur')) throw Error('Diagnostic presentation disallows unlabelled fur overrides');
    if (diagnosticView && (shapes || drafts)) throw Error('Diagnostic camera requires packaged model geometry');
    await startGame(container, host, {
      ...(diagnosticView ? { diagnosticView, diagnosticPresentation: presentation } : {}),
      onReady() {
        title.hidden = true;
        container.hidden = false;
      },
      ...(context ? { audio: { context, mute } } : {}),
      dragOnly: find<HTMLInputElement>('drag').checked,
      graphicsBackend: backendRequest(parameters.has('debug'), parameters.get('backend')),
      graphicsProbe: parameters.has('gpuProbe'),
      graphicsRecoveryProbe: parameters.has('debug') && parameters.get('gpuProbe') === 'recovery',
      ...(isQuality(quality.value) ? { quality: quality.value } : {}),
      ...(isLight(light.value) ? { light: light.value } : {}),
      ...(isCameraProfile(camera.value) ? { camera: camera.value } : {}),
      ...(single ? {} : { ...crossingCourse(journey.crossing), journey,
        onResult(result: Best) {
          const before = bestUntilNow();
          try { localStorage.setItem(BEST, JSON.stringify(better(before, result))); } catch { /* not kept */ }
          showBest();
          return before;
        },
        onNext(next: Journey) {
          container.hidden = true;
          title.hidden = false;
          void play(next);
        } }),
      ...(Number.isInteger(seed) && seed > 0 ? { seed } : {}),
      ...(parameters.has('course') ? { course: parameters.get('course')! } : {}),
      // Read by the browser test and by playtest scripts; the game itself never uses it.
      ...(parameters.has('debug') ? { onDebug: (view: DebugView) => Object.assign(window, { arcticLeap: view }) } : {}),
    });
  } catch (error) {
    console.error(error);
    void context?.close().catch(() => {});
    container.replaceChildren();
    start.disabled = false;
    host.onExit();
    problem.textContent = startupMessage(error, backendRequest(parameters.has('debug'), parameters.get('backend')) === 'webgpu');
    problem.hidden = false;
  } finally {
    start.disabled = false;
    start.textContent = 'Start';
  }
}
start.addEventListener('click', () => void play(FIRST));
