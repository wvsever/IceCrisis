import { loadAssets } from './assets/loader';
import { ownSessionAssets, type SessionAssets } from './assets/asset-library';
import { Sound, type AudioAccess, type SoundLog } from './audio/sound';
import { FollowCamera } from './camera/camera';
import type { CameraEvidenceSnapshot } from './camera/evidence';
import type { CameraProfile } from './camera/profiles';
import { diagnosticCameraRequest, isDiagnosticView, type DiagnosticView } from './camera/diagnostic-view';
import { diagnosticPresentation, type DiagnosticPresentation } from './camera/diagnostic-presentation';
import type { HostAdapter, RunningGame } from './host/host';
import { Input } from './input/input';
import { MomentTracker, type Moment } from './feedback/moments';
import { releasePreview } from './feedback/release-preview';
import { Hud } from './rendering/hud';
import { QUALITY, type QualityName } from './rendering/quality';
import { SceneView } from './rendering/scene';
import { WebGPUGraphics } from './rendering/webgpu-graphics';
import { admitBackend, BackendStartupError, AUTOMATIC_WEBGPU_ENABLED, type BackendRequest, type StartupSelection } from './rendering/backend-selection';
import { environmentFallback, initializeNativeEnvironment } from './rendering/native-environment-startup';
import { startupDimensions } from './rendering/startup-requirements';
import { qualifyFirstFrame } from './rendering/first-frame-startup';
import { GameStartupTiming, type GameStartupReport } from './rendering/startup-timing';
import { GpuFrames } from './rendering/gpu-frames';
import { RecoveryLifecycle, type DeviceLoss } from './rendering/recovery-lifecycle';
import { prepareRecoveryScene, type PreparedRecoveryScene } from './rendering/recovery-scene';
import { leaseScene, ownRecoverySceneSource, type SceneLease } from './rendering/recovery-scene-owner';
import { FrameClock } from './rendering/frame-clock';
import { loadBackdrop, type Backdrop } from './rendering/backdrop';
import { LIGHTS, VPT_NEUTRAL } from './rendering/light';
import type { LightName } from './rendering/light-names';
import type { GraphicsDiagnostics } from './rendering/graphics';
import { probeWebGPU, type ProbeResult } from './rendering/webgpu-probe';
import type { Report } from './rendering/stats';
import { DT, JUMP } from './simulation/constants';
import { catchable, type Course } from './simulation/course';
import { createGame, previewJump, stepGame, type Bear, type GameState, type JumpPrediction } from './simulation/simulation';
import { modelsFor } from './assets/ids';
import { coldOf, FIRST, onwards, paceOf, type Best, type Journey } from './session/journey';
import { FLOE_COUNT, generateCourse, isCourseProfile, LAUNCH_SEED, quicken } from './world/generate';

export interface GameOptions { /** Startup validation is complete; the container can now become visible. */ onReady?(): void; graphicsBackend?: BackendRequest; graphicsProbe?: boolean; graphicsRecoveryProbe?: boolean; seed?: number; /** Which kind of course the seed gives. Left out, the seed decides. */ course?: string; dragOnly?: boolean; quality?: QualityName; light?: LightName; camera?: CameraProfile; diagnosticView?: DiagnosticView; diagnosticPresentation?: DiagnosticPresentation; reducedMotion?: boolean; audio?: AudioAccess; /** Left out, the course stands by itself. */ journey?: Journey; /** The player goes on. Everything of this crossing has been released. */ onNext?(next: Journey): void; /** Keeps the result and returns the best one until now, if there was one. */ onResult?(result: Best): Best | null; onDebug?(view: DebugView): void }
export interface DebugView { startupTiming?(): GameStartupReport; graphics(): GraphicsDiagnostics & { probe: ProbeResult; startup: StartupSelection; gpuFramesCompleted?: number; gpuFailure?: string | null; gpuStage?: 'initial-frame' | 'ready'; nodeFrameStage?: string; nodePresentedFrames?: number; gtao?: SceneView['gtaoDiagnostics']; recovery?: ReturnType<RecoveryLifecycle<PreparedRecoveryScene<SceneView>>['diagnostics']>; lastDeviceLoss?: DeviceLoss | null; recoveryCleanupFailure?: string | null }; course: Course; state(): GameState; preview(): JumpPrediction | null; aim(): { yaw: number; pitch: number }; drawn(): Report; sound(): SoundLog; desiredCamera(): { profile: CameraProfile; position: number[]; quaternion: number[]; fov: number }; renderedCamera(): CameraEvidenceSnapshot | null; bearLighting(): ReturnType<SceneView['bearLightingReport']>; bearAnimation?(): ReturnType<SceneView['animationReport']>; bearProvenance(): ReturnType<SceneView['bearProvenanceReport']>; selectDiagnosticView?(view: DiagnosticView, expectedTick?: number): void }

/** After a stall the game slows down instead of racing to catch up. */
const MAX_STEPS = 5;

/** WebGL makes its shaders one after the other, and there is nothing left to fall back to. */
const WEBGL_START_MS = 120000;

export async function startGame(container: HTMLElement, host: HostAdapter, options: GameOptions = {}): Promise<RunningGame> {
  const startupTiming = options.onDebug ? new GameStartupTiming(performance.now()) : undefined;
  const diagnosticView = diagnosticCameraRequest(options.diagnosticView ?? null,
    import.meta.env.ARCTIC_LEAP_VPT_CAMERA === '1', !!options.onDebug, window.location.hostname);
  if (diagnosticView && (!host.levels || !host.models?.includes('polar-bear-cub')))
    throw Error('Diagnostic camera requires packaged bear geometry');
  const presentation = diagnosticPresentation(diagnosticView, options.diagnosticPresentation?.light,
    options.diagnosticPresentation?.surface, options.graphicsBackend, options.diagnosticPresentation?.pose, options.diagnosticPresentation?.environment, options.diagnosticPresentation?.cameraBatch, options.diagnosticPresentation?.cameraSequence, options.diagnosticPresentation?.previewBatch);
  if (presentation.previewBatch && (options.light !== 'daylight' || !options.onDebug))
    throw Error('Preview batching requires explicit daylight debug capture');
  const profile = presentation.light === 'neutral' ? VPT_NEUTRAL : LIGHTS[options.light ?? 'daylight'];
  const seed = options.seed ?? LAUNCH_SEED, course = quicken(generateCourse(seed, FLOE_COUNT, isCourseProfile(options.course) ? options.course : undefined), options.journey ? paceOf(options.journey.crossing) : 1), needed: readonly string[] = modelsFor(course);
  const probe: ProbeResult = options.graphicsProbe ? await probeWebGPU(options.graphicsRecoveryProbe) : { status: 'not-requested' };
  startupTiming?.mark('courseAndProbe', performance.now());
  // The sounds are made beside all the rest, and are needed last. Opening them never fails.
  const opening = Sound.open(options.audio, host, !!options.onDebug);
  // Arrives beside the models. It never fails either: without it the land is painted.
  const fjord = loadBackdrop(host.backdropBaseUrl, profile);
  let nodes: WebGPUGraphics | undefined;
  const parts = import('./rendering/node-scene');
  parts.catch(() => {});
  let scene: SceneView;
  let startup: StartupSelection;
  let constructed: SceneView | undefined;
  // One library for the whole session; every scene borrows it for its lifetime.
  let sessionAssets: SessionAssets | undefined, lease: SceneLease | undefined, backdrop: Backdrop | null;
  try {
    const assets = sessionAssets = ownSessionAssets(await loadAssets({ ...host, models: host.models?.filter((id) => needed.includes(id)) }, undefined, !!options.onDebug && ['localhost', '127.0.0.1'].includes(location.hostname)));
    startupTiming?.mark('assetsReady', performance.now());
    backdrop = await fjord;
    startupTiming?.mark('backdropReady', performance.now());
    const dimensions = startupDimensions(container, { width: window.innerWidth, height: window.innerHeight,
      density: devicePixelRatio }, QUALITY[options.quality ?? 'medium']);
    const admission = await admitBackend(options.graphicsBackend ?? 'auto', AUTOMATIC_WEBGPU_ENABLED,
      true, dimensions.textureDimension, () => WebGPUGraphics.openForGame(undefined, dimensions.textureDimension));
    startupTiming?.mark('rendererAdmission', performance.now());
    startup = admission.selection;
    nodes = admission.session;
    const loaded = await parts;
    startupTiming?.mark('sceneModuleReady', performance.now());
    // Input, simulation and the page itself wait until the first picture has been shown.
    const begin = async (native: WebGPUGraphics) => {
      const milliseconds = native.activeBackend === 'webgl2' ? WEBGL_START_MS : undefined;
      await initializeNativeEnvironment(native.device, () => {
        lease = leaseScene(assets.acquire());
        constructed = new SceneView(container, lease.library, course, QUALITY[options.quality ?? 'medium'], !!options.onDebug, profile, { graphics: native, parts: loaded }, diagnosticView, presentation.surface, presentation.pose, presentation.environment, presentation.cameraBatch, backdrop, presentation.cameraSequence);
      }, () => native.lifecyclePhase === 'ready', milliseconds);
      startupTiming?.mark(native.activeBackend === 'webgpu' ? 'webgpuEnvironmentReady' : 'webgl2EnvironmentReady', performance.now());
      const first = constructed;
      if (!first) throw Error('Scene initialization did not transfer ownership');
      // The standalone host is still hidden. Size the real canvas using its
      // available bounds (viewport fallback); normal resize runs after activation.
      const { width, height, density } = dimensions;
      const initial = createGame(course), initialCamera = new FollowCamera(options.camera);
      await qualifyFirstFrame(native.device, () => {
        first.resize(width, height, density);
        initialCamera.resize(width, height);
        initialCamera.update(initial.bear.position, 0, JUMP.defaultAngle, 0,
          { mode: initial.bear.mode, prediction: null, reducedMotion: true });
        return first.render(initial, structuredClone(initial.bear), 1, null,
          initialCamera.view, 0, performance.now());
      }, () => native.lifecyclePhase === 'ready', () => first.nodePresentedFrames > 0, milliseconds);
      startupTiming?.mark(native.activeBackend === 'webgpu' ? 'webgpuFirstFrame' : 'webgl2FirstFrame', performance.now());
      return first;
    };
    const openWebGL = async () => {
      const opened = await WebGPUGraphics.openWebGL();
      if (opened.status !== 'ready') throw new BackendStartupError(opened.status);
      startupTiming?.mark('webgl2RendererReady', performance.now());
      return nodes = opened.session;
    };
    let first: SceneView | undefined;
    if (nodes) {
      const native = nodes;
      try { first = await begin(native); }
      catch (error) {
        startupTiming?.mark('webgpuSceneFailed', performance.now());
        const failed = constructed;
        // A constructor that throws cannot transfer its partially built scene.
        // Let the outer cleanup dispose the native session; do not retry.
        if (!failed) throw error;
        constructed = undefined;
        nodes = undefined;
        startup = environmentFallback(startup, error, () => {
          try { lease!.dispose(failed); } finally { native.dispose(); }
        });
        startupTiming?.mark('webgpuRollback', performance.now());
      }
    }
    scene = first ?? await begin(await openWebGL());
    if (scene.graphics.activeBackend !== startup.selected) throw Error('Renderer selection mismatch');
    scene.canvas.dataset.backend = scene.graphics.activeBackend;
    scene.canvas.dataset.backendRequested = startup.requested;
    scene.canvas.dataset.backendReason = startup.reason;
    startupTiming?.mark('backendVerified', performance.now());
  } catch (error) {
    try {
      try { lease?.dispose(constructed); }
      finally { try { sessionAssets?.close(); } finally { nodes?.dispose(); } }
    } finally { (await opening).dispose(); }
    throw error;
  }
  const removeMute = options.audio?.mute.addButton(container);
  const hud = new Hud(container), camera = new FollowCamera(options.camera);
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const { journey } = options, beginning = journey ? { streak: journey.streak, ...(journey.crossing > 1 ? { cold: coldOf(journey.crossing) } : {}) } : {};
  let state = createGame(course, beginning), previous: Bear = structuredClone(state.bear), moments = new MomentTracker(course, state);
  let phase: 'playing' | 'paused' | 'ended' | 'stopped' = 'playing';
  // Read the live lifecycle across asynchronous boundaries. A stop may occur
  // while a GPU pipeline or submission is pending, even after draw entered.
  const isStopped = (): boolean => phase === 'stopped';
  let furthest = 0, waiting = 0, frame = 0;
  const clock = new FrameClock();

  const sound = await opening;
  scene.reset();
  camera.reset();
  options.onReady?.();
  clock.reset(performance.now());

  const makeInput = (canvas: HTMLCanvasElement) => new Input(canvas, { pause, toggleCollision: () => scene.toggleCollision() }, options.dragOnly ?? false);
  let input = makeInput(scene.canvas);
  const initialScene = scene, initialLease = lease!, activeAssets = sessionAssets;
  let disposeActive = () => initialLease.dispose(initialScene);
  let size = '', drawn = false;
  let gpuFailure: string | null = null;
  const failGPU = (message: string) => {
    if (isStopped()) return;
    if (gpuFailure) return;
    gpuFailure = message;
    pause();
    // Nothing is drawn after this, so resuming or restarting could only look broken. A lost device takes another road: `recoverNative`.
    hud.showPanel('Graphics stopped', 'The graphics card reported an error. Exit and start a new session.', [{ label: 'Exit', run: exit }]);
  };
  const recovery = new RecoveryLifecycle<PreparedRecoveryScene<SceneView>>();
  let lastDeviceLoss: DeviceLoss | null = null, recoveryCleanupFailure: string | null = null;
  let gpuFrames: GpuFrames;
  let unbindNative: (() => void) | undefined;

  function nativeBinding(native: WebGPUGraphics) {
    const live = () => !isStopped() && nodes === native && native.lifecyclePhase === 'ready' && !gpuFailure;
    const frames = new GpuFrames(native.device, live, message => { if (live()) failGPU(message); });
    const onError = (event: GPUUncapturedErrorEvent) => { if (live()) failGPU(`WebGPU: ${event.error.message}`); };
    const generation = recovery.diagnostics().generation;
    native.device.addEventListener('uncapturederror', onError);
    native.onChange = status => {
      if (status === 'lost' && nodes === native && !isStopped()) void recoverNative(native, generation);
    };
    return { frames, retire: () => {
      frames.retire();
      native.onChange = undefined;
      native.device.removeEventListener('uncapturederror', onError);
    } };
  }

  function bindNative(native: WebGPUGraphics) {
    const binding = nativeBinding(native);
    gpuFrames = binding.frames;
    unbindNative = binding.retire;
  }

  function pausedPanel(message = '') {
    hud.showPanel('Paused', message, [{ label: 'Resume', run: play }, again('Restart'), { label: 'Exit', run: exit }]);
  }

  async function recoverNative(lost: WebGPUGraphics, generation: number) {
    const lifecycle = recovery.diagnostics();
    if (isStopped() || nodes !== lost || lifecycle.generation !== generation ||
        (lifecycle.phase !== 'idle' && lifecycle.phase !== 'recovered')) return;
    lastDeviceLoss = lost.loss;
    gpuFailure = `Device lost (${lastDeviceLoss?.reason ?? 'unknown'}): ${lastDeviceLoss?.message ?? ''}`;
    unbindNative?.();
    unbindNative = undefined;
    pause();
    const oldScene = scene, oldInput = input, disposeOld = disposeActive;
    const yaw = input.aimYaw, pitch = input.aimPitch;
    const history = oldScene.recoveryHistory();
    hud.showPanel('Graphics recovery', 'Rebuilding the graphics session. Your game is paused.', [{ label: 'Exit', run: exit }]);
    // The replacement borrows the same library while the old scene still does.
    const quality = QUALITY[options.quality ?? 'medium'];
    const request = {
      oldDevice: lost.device, oldCanvas: lost.canvas, backend: startup.selected, shadowSize: quality.shadowSize,
      frame: {
        state, previous, alpha: state.outcome ? 1 : waiting / DT, jump: preview(),
        camera: camera.view, now: performance.now(), stride: moments.stride,
        width: Math.max(1, container.clientWidth || window.innerWidth),
        height: Math.max(1, container.clientHeight || window.innerHeight), density: devicePixelRatio,
      },
      restore: (candidate: SceneView) => candidate.restoreRecoveryHistory(history),
      acquire: async (signal: AbortSignal) => {
        const loaded = await parts;
        signal.throwIfAborted();
        return ownRecoverySceneSource(activeAssets.acquire(), (staging, library, graphics) =>
          new SceneView(staging, library, course, quality, !!options.onDebug, profile, { graphics, parts: loaded }, diagnosticView, presentation.surface, presentation.pose, presentation.environment, presentation.cameraBatch, backdrop, presentation.cameraSequence));
      },
    };
    const result = await recovery.recover(generation, signal => prepareRecoveryScene(request, signal), candidate => {
      if (isStopped() || nodes !== lost || scene !== oldScene || oldScene.canvas.parentElement !== container ||
          candidate.graphics.lifecyclePhase !== 'ready') throw Error('recovery handover lost ownership');
      const next = candidate.scene.canvas;
      next.dataset.backend = startup.selected;
      next.dataset.backendRequested = startup.requested;
      next.dataset.backendReason = startup.reason;
      const nextInput = makeInput(next);
      nextInput.aimYaw = yaw;
      nextInput.aimPitch = pitch;
      // Preserve the usual pause semantics: held input is cleared, not replayed.
      nextInput.deactivate();
      let binding: ReturnType<typeof nativeBinding> | undefined;
      try {
        binding = nativeBinding(candidate.graphics);
        container.replaceChild(next, oldScene.canvas);
      } catch (error) {
        try { binding?.retire(); } finally { nextInput.dispose(); }
        throw error;
      }
      // Ownership transfer is synchronous. Nothing below may invalidate the
      // published candidate by throwing into RecoveryLifecycle's rollback.
      scene = candidate.scene;
      nodes = candidate.graphics;
      input = nextInput;
      gpuFrames = binding.frames;
      unbindNative = binding.retire;
      disposeActive = candidate.dispose;
      gpuFailure = null;
      size = '';
      drawn = false;
      clock.reset(performance.now());
      try { oldInput.dispose(); } catch (error) { recoveryCleanupFailure = String(error); }
      try { disposeOld(); } catch (error) { recoveryCleanupFailure = String(error); }
    }, { maxAttempts: 1, milliseconds: 60000 });
    if (isStopped() || result === 'ignored' || result === 'cancelled' ||
        recovery.diagnostics().generation !== generation + 1) return;
    if (result === 'recovered') {
      if (state.outcome) finish();
      else pausedPanel('Graphics restored. Resume when ready.');
    } else {
      gpuFailure = recovery.diagnostics().failure ?? 'Graphics recovery failed';
      hud.showPanel('Graphics recovery failed', 'The graphics device could not be restored. Exit and start a new session.', [{ label: 'Exit', run: exit }]);
    }
  }

  bindNative(scene.graphics);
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
    pausedPanel();
  }

  function play() {
    if (isStopped() || scene.graphics.lifecyclePhase !== 'ready' || gpuFailure) return;
    phase = 'playing';
    sound.resume();
    hud.hidePanel();
    waiting = 0;
    clock.reset(performance.now());
    input.activate();
  }

  /** Once more. Later in a journey that means from its first crossing: one that could be tried for ever would put nothing at stake. */
  function again(label: string) {
    return journey && journey.crossing > 1 && options.onNext ? { label: 'New journey', run: () => { stop(); options.onNext!(FIRST); } } : { label, run: restart };
  }

  function restart() {
    if (isStopped() || scene.graphics.lifecyclePhase !== 'ready' || gpuFailure) return;
    state = createGame(course, beginning);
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
    const { score, outcome } = state, arrived = outcome === 'arrived';
    const lines = [`${score.points} points`, `${score.fish} of ${catchable(course)} fish, ${score.metres} m in ${Math.round(state.tick * DT)} s`];
    if (journey) {
      const points = journey.points + score.points, best = options.onResult?.({ points, crossings: journey.crossing - (arrived ? 0 : 1) }) ?? null;
      if (journey.crossing > 1) lines.push(`Journey: ${points} points, crossing ${journey.crossing}`);
      if (best && best.points > 0) lines.push(points > best.points ? `Your best journey until now. It was ${best.points} points` : `Your best journey: ${best.points} points`);
    }
    const next = arrived && journey && options.onNext ? [{ label: 'Next crossing', run: () => { const to = onwards(journey, score); stop(); options.onNext!(to); } }] : [];
    hud.showPanel(arrived ? 'You crossed the ice' : journey && journey.crossing > 1 ? 'Out of energy. Your journey ends here' : 'Out of energy', lines.join('\n'),
      [...next, again('Play again'), { label: 'Exit', run: exit }]);
  }

  function stop() {
    if (phase === 'stopped') return;
    phase = 'stopped';
    recovery.cancel();
    unbindNative?.();
    unbindNative = undefined;
    scene.graphics.onChange = undefined;
    cancelAnimationFrame(frame);
    // Continue shutdown even if one domain resource reports a cleanup failure.
    for (const release of [() => input.dispose(), () => sound.dispose(), () => removeMute?.(), () => hud.dispose(), disposeActive, () => activeAssets.close()]) {
      try { release(); } catch (error) { recoveryCleanupFailure = String(error); }
    }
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

  let batchFrozen = false;
  let redrawPreview: ((view: DiagnosticView) => Promise<void>) | undefined;
  function draw(now: number) {
    if (phase === 'stopped') return;
    frame = requestAnimationFrame(draw);
    if ((presentation.cameraBatch || presentation.previewBatch) && !presentation.cameraSequence && batchFrozen) return;
    // The test clock owns progression. Never step or pose over an in-flight
    // camera-only redraw (or any pending sequence submission).
    if (presentation.cameraSequence && gpuFrames.diagnostics().pending !== 0) return;
    // Startup compilation may still mutate scene state asynchronously. Do not
    // advance gameplay during that exclusive first frame, or accrue its delay.
    const starting = gpuFrames.completed === 0;
    const seconds = clock.tick(now, starting);
    if (input.poll(Math.min(seconds, 0.1))) hud.pressFirst();
    if (scene.graphics.lifecyclePhase !== 'ready' || gpuFailure) return;
    if (starting && gpuFrames.busy) return;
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
    // Backpressure gates presentation only. The simulation and its tick-driven
    // input, sound and weather above already advanced on this browser callback.
    if (phase === 'playing') drawn = false;
    if (gpuFrames.busy) return;
    scene.stats?.frame(now, phase === 'playing');
    const resized = resize();
    // Nothing moves while a panel is open: one picture is enough.
    if (phase !== 'playing' && drawn && !resized) return;
    if (phase !== 'playing') drawn = true;
    const presentationSeconds = clock.present(now);
    const alpha = state.outcome ? 1 : waiting / DT, jump = preview();
    if (phase === 'playing') sound.handle(moments.aim(jump), { x: 0, z: 0, yaw: 0 });
    camera.update(scene.bearPosition(state, previous, alpha), input.aimYaw, input.aimPitch, phase === 'playing' ? presentationSeconds : 0,
      { mode: state.bear.mode, prediction: jump, reducedMotion: options.reducedMotion ?? motionPreference.matches });
    hud.update(course, state, jump, furthest, input.notice, now);
    const frameSeconds = phase === 'playing' ? presentationSeconds : 0;
    if (presentation.cameraBatch && !presentation.cameraSequence) {
      if (state.tick !== 0) throw Error('Camera batch requires spawn checkpoint');
      batchFrozen = true;
    }
    if (presentation.previewBatch) {
      if (state.tick !== 0) throw Error('Preview batch requires spawn checkpoint');
      batchFrozen = true;
      const owner = scene, frozenState = structuredClone(state), frozenPrevious = structuredClone(previous),
        frozenCamera = camera.view.clone(), frozenJump = structuredClone(jump), frozenStride = moments.stride;
      redrawPreview = async view => {
        if (scene !== owner || state.tick !== 0) throw Error('Preview batch lost its original scene');
        // Replay the presentation reset used before the initial game frame;
        // the ordinary render path recomputes all camera-dependent detail,
        // scenery, shadows and reflection passes. No simulation/input advance.
        owner.reset();
        await owner.render(frozenState, frozenPrevious, alpha, frozenJump, frozenCamera.clone(), frameSeconds, now, frozenStride, view);
      };
    }
    gpuFrames.draw(() => scene.render(state, previous, alpha, jump, camera.view, frameSeconds, now, moments.stride));
    if (phase === 'playing') sound.follow({ ...scene.seen, time: state.tick * DT });
  }

  // Only an explicitly authorized loopback review build exposes this camera-only
  // command. No arbitrary transform, pose mutation, simulation step or GPU bypass.
  const selectDiagnosticView = (view: DiagnosticView, expectedTick?: number) => {
    const tick = expectedTick ?? (presentation.cameraSequence ? -1 : 0);
    if ((!presentation.cameraBatch && !presentation.previewBatch) || (!presentation.cameraSequence && (!batchFrozen || tick !== 0)) ||
        !isDiagnosticView(view) || !Number.isSafeInteger(tick) || tick < 0 || state.tick !== tick ||
        scene.cameraReport()?.latest?.tick !== tick || isStopped() ||
        scene.graphics.lifecyclePhase !== 'ready' || gpuFailure || lastDeviceLoss ||
        gpuFrames.diagnostics().pending !== 0)
      throw Error('Camera batch is not ready for an exclusive checkpoint redraw');
    if (presentation.previewBatch && (!redrawPreview || !['left', 'face'].includes(view)))
      throw Error('Unsupported ordinary preview redraw');
    if (!gpuFrames.draw(() => presentation.previewBatch ? redrawPreview!(view) : scene.redrawDiagnosticCamera(view, tick)))
      throw Error('Camera batch submission rejected');
  };
  options.onDebug?.({ ...(startupTiming ? { startupTiming: () => startupTiming.report() } : {}), ...(presentation.cameraBatch || presentation.previewBatch ? { selectDiagnosticView } : {}), graphics: () => ({ ...scene.graphics.diagnostics, probe, startup: { ...startup }, gpuFramesCompleted: gpuFrames.completed, gpuFailure, gpuStage: gpuFrames.completed ? 'ready' as const : 'initial-frame' as const, nodeFrameStage: scene.nodeFrameStage, nodePresentedFrames: scene.nodePresentedFrames, gtao: scene.gtaoDiagnostics, recovery: recovery.diagnostics(), lastDeviceLoss, recoveryCleanupFailure }), course, state: () => state, preview, aim: () => ({ yaw: input.aimYaw, pitch: input.aimPitch }), drawn: () => scene.stats!.report(), sound: () => sound.report(), desiredCamera: () => ({ profile: camera.profile, position: camera.view.position.toArray(), quaternion: camera.view.quaternion.toArray(), fov: camera.view.fov }), renderedCamera: () => scene.cameraReport(), bearLighting: () => scene.bearLightingReport(), bearAnimation: () => scene.animationReport(), bearProvenance: () => scene.bearProvenanceReport() });
  input.activate();
  sound.resume();
  // The player may have switched away while the game was loading.
  if (!document.hasFocus() || document.hidden) pause();
  frame = requestAnimationFrame(draw);
  // Loss may have occurred after first-frame qualification but before binding.
  if (nodes?.lifecyclePhase === 'lost') void recoverNative(nodes, recovery.diagnostics().generation);
  return { stop };
}
