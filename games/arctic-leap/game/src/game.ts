import { loadAssets } from './assets/loader';
import { Sound, type AudioAccess, type SoundLog } from './audio/sound';
import { FollowCamera } from './camera/camera';
import type { HostAdapter, RunningGame } from './host/host';
import { Input } from './input/input';
import { MomentTracker, type Moment } from './feedback/moments';
import { releasePreview } from './feedback/release-preview';
import { Hud } from './rendering/hud';
import { LIGHTS } from './rendering/light';
import type { LightName } from './rendering/light-names';
import { QUALITY, type QualityName } from './rendering/quality';
import { SceneView } from './rendering/scene';
import type { GraphicsDiagnostics } from './rendering/graphics';
import { probeWebGPU, type ProbeResult } from './rendering/webgpu-probe';
import type { Report } from './rendering/stats';
import { DT, JUMP } from './simulation/constants';
import { catchable, type Course } from './simulation/course';
import { createGame, previewJump, stepGame, type Bear, type GameState, type JumpPrediction } from './simulation/simulation';
import { DEFAULT_SEED, generateCourse } from './world/generate';

export interface GameOptions { /** Everything is loaded and the first picture is about to be drawn: the container has to be visible from here on. */ onReady?(): void; graphicsProbe?: boolean; graphicsRecoveryProbe?: boolean; seed?: number; dragOnly?: boolean; quality?: QualityName; light?: LightName; reducedMotion?: boolean; audio?: AudioAccess; onDebug?(view: DebugView): void }
export interface DebugView { graphics(): GraphicsDiagnostics & { probe: ProbeResult }; course: Course; state(): GameState; preview(): JumpPrediction | null; aim(): { yaw: number; pitch: number }; drawn(): Report; sound(): SoundLog }

/** After a stall the game slows down instead of racing to catch up. */
const MAX_STEPS = 5;

export async function startGame(container: HTMLElement, host: HostAdapter, options: GameOptions = {}): Promise<RunningGame> {
  const course = generateCourse(options.seed ?? DEFAULT_SEED);
  const probe: ProbeResult = options.graphicsProbe ? await probeWebGPU(options.graphicsRecoveryProbe) : { status: 'not-requested' };
  // The sounds are made beside all the rest, and are needed last. Opening them never fails.
  const opening = Sound.open(options.audio, host, !!options.onDebug), assets = await loadAssets(host);
  const removeMute = options.audio?.mute.addButton(container);
  const scene = new SceneView(container, assets, course, QUALITY[options.quality ?? 'medium'], !!options.onDebug, LIGHTS[options.light ?? 'daylight']), hud = new Hud(container), camera = new FollowCamera();
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let state = createGame(course), previous: Bear = structuredClone(state.bear), moments = new MomentTracker(course, state);
  let phase: 'playing' | 'paused' | 'ended' | 'stopped' = 'playing';
  let furthest = 0, waiting = 0, last = 0, frame = 0;

  await scene.prepare(camera.view);
  const sound = await opening;
  // The first pictures also send all textures to the graphics card and make the shaders of the shadows. Nobody sees these two.
  for (let i = 0; i < 2; i++) {
    camera.update(state.bear.position, 0, JUMP.defaultAngle, 0, { mode: state.bear.mode, prediction: null, reducedMotion: true });
    scene.render(state, previous, 1, null, camera.view, 0, performance.now());
  }
  scene.reset();
  camera.reset();
  options.onReady?.();
  last = performance.now();

  const input = new Input(scene.canvas, { pause, toggleCollision: () => scene.toggleCollision() }, options.dragOnly ?? false);
  let size = '', drawn = false;
  scene.graphics.onChange = (status) => {
    if (status === 'lost') pause();
    if (status === 'ready') { size = ''; drawn = false; last = performance.now(); }
  };
  /** Resizing clears the canvas, so it happens just before drawing. True when something changed. */
  const resize = () => {
    const width = container.clientWidth, height = container.clientHeight, now = `${width} ${height} ${devicePixelRatio}`;
    if (now === size) return false;
    size = now;
    scene.resize(width, height, devicePixelRatio);
    camera.resize(width, height);
    return true;
  };

  function pause() {
    if (phase !== 'playing') return;
    phase = 'paused';
    sound.pause();
    input.deactivate();
    hud.showPanel('Paused', '', [{ label: 'Resume', run: play }, { label: 'Restart', run: restart }, { label: 'Exit', run: exit }]);
  }

  function play() {
    if (scene.graphics.diagnostics.phase !== 'ready') return;
    phase = 'playing';
    sound.resume();
    hud.hidePanel();
    waiting = 0;
    input.activate();
  }

  function restart() {
    if (scene.graphics.diagnostics.phase !== 'ready') return;
    state = createGame(course);
    previous = structuredClone(state.bear);
    moments = new MomentTracker(course, state);
    scene.reset();
    camera.reset();
    furthest = 0;
    input.aimYaw = 0;
    play();
  }

  function finish() {
    phase = 'ended';
    sound.pause(true);
    input.deactivate();
    const { score, outcome } = state;
    hud.showPanel(outcome === 'arrived' ? 'You crossed the ice' : 'Out of energy',
      `${score.points} points\n${score.fish} of ${catchable(course)} fish, ${score.metres} m in ${Math.round(state.tick * DT)} s`,
      [{ label: 'Play again', run: restart }, { label: 'Exit', run: exit }]);
  }

  function stop() {
    if (phase === 'stopped') return;
    phase = 'stopped';
    cancelAnimationFrame(frame);
    input.dispose();
    sound.dispose();
    removeMute?.();
    hud.dispose();
    scene.dispose();
  }

  function exit() {
    stop();
    host.onExit();
  }

  function show(event: Moment, now: number, aimed: JumpPrediction | null) {
    if (event.type === 'launch') {
      camera.release(aimed);
      if (aimed) scene.release(aimed);
    }
    scene.effects.handle(event, state.tick * DT);
    if (event.type === 'catch') { scene.hold(event.fish, now); hud.announce(`+${event.points}`, now); }
    if (event.type === 'land' && event.inset < 0) hud.announce('Just made it', now);
  }

  const preview = () => previewJump(course, state, input.aimYaw, input.aimPitch);

  function draw(now: number) {
    if (phase === 'stopped') return;
    frame = requestAnimationFrame(draw);
    const seconds = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    if (scene.graphics.diagnostics.phase !== 'ready') return;
    scene.stats?.frame(now, phase === 'playing');
    const resized = resize();
    if (phase === 'playing') {
      waiting = Math.min(waiting + seconds, MAX_STEPS * DT);
      while (waiting >= DT && !state.outcome) {
        waiting -= DT;
        previous = structuredClone(state.bear);
        const controls = input.take(), aimed = releasePreview(course, state, controls);
        stepGame(course, state, controls);
        scene.advanceWeather(state);
        if (state.bear.mode === 'ice') furthest = Math.max(furthest, state.bear.floe);
        const found = moments.step(state);
        for (const moment of found) show(moment, now, aimed);
        sound.handle(found, { x: state.bear.position.x, z: state.bear.position.z, yaw: input.aimYaw });
      }
      if (state.outcome) finish();
    }
    // Nothing moves while a panel is open: one picture is enough.
    if (phase === 'playing') drawn = false;
    else if (drawn && !resized) return;
    else drawn = true;
    const alpha = state.outcome ? 1 : waiting / DT, jump = preview();
    if (phase === 'playing') sound.handle(moments.aim(jump), { x: 0, z: 0, yaw: 0 });
    camera.update(scene.bearPosition(state, previous, alpha), input.aimYaw, input.aimPitch, phase === 'playing' ? seconds : 0,
      { mode: state.bear.mode, prediction: jump, reducedMotion: options.reducedMotion ?? motionPreference.matches });
    hud.update(course, state, jump, furthest, input.notice, now);
    scene.render(state, previous, alpha, jump, camera.view, phase === 'playing' ? seconds : 0, now, moments.stride);
  }

  options.onDebug?.({ graphics: () => ({ ...scene.graphics.diagnostics, probe }), course, state: () => state, preview, aim: () => ({ yaw: input.aimYaw, pitch: input.aimPitch }), drawn: () => scene.stats!.report(), sound: () => sound.report() });
  input.activate();
  sound.resume();
  // The player may have switched away while the game was loading.
  if (!document.hasFocus() || document.hidden) pause();
  frame = requestAnimationFrame(draw);
  return { stop };
}
