import { test, expect } from '@playwright/test';
import { mkdir, writeFile, join, environment } from './visual-capture-io.mjs';
import { runVisualCapture } from './visual-capture';
import type { CaptureSettings } from './visual-capture-contract';
import { ANIMATION_SCENARIOS, animationSeed, buildAnimationPlan } from './visual-capture-animation-plan';
import { sha256 } from './runtime-evidence.mjs';
import { generateCourse } from '../src/world/generate';
import { divergence } from './replay-contract';
import { requireAnimationFrame, summarizeAnimationFrames } from './visual-capture-animation-observations';
import { movementIntervals } from './visual-capture-animation-metrics';
import { selectAnimationProfile } from './visual-capture-animation-profile';

for (const scenario of ANIMATION_SCENARIOS) {
  test('VPT-01D animation: ' + scenario, async ({ browser, baseURL }, info) => {
    const backend = environment.GPU_CI_BACKEND;
    if (backend !== 'webgpu' && backend !== 'webgl2') throw Error('Explicit backend required');
    const stage = environment.VPT_MODEL_STAGE ?? 'legacy';
    if (!['legacy', 'legacy-approved', 'DEV', 'TST'].includes(stage)) throw Error('Unsupported capture stage');
    const staged = stage === 'DEV' || stage === 'TST';
    const model: CaptureSettings['model'] = staged ? {
      stage, selectionCommit: environment.VPT_MODEL_SELECTION_COMMIT,
      revision: environment.VPT_MODEL_REVISION ?? '', sha256: environment.VPT_MODEL_SHA256 ?? '',
    } : { stage: 'legacy-approved', revision: 'a37faa2157e864e803c5b20ed649608fce01a02c0e9d9117cca39d4fda204bfc',
      sha256: '742c254bd1bfdb8fb9ce1d015fff60b639aed3cff960023cd464738bc242ccac' };
    if (!staged && environment.VPT_MODEL_REVISION && environment.VPT_MODEL_REVISION !== model.sha256)
      throw Error('Requested legacy workflow digest does not match engine model');
    const seed = animationSeed(scenario), course = generateCourse(seed), fullPlan = buildAnimationPlan(course, scenario);
    const plan = selectAnimationProfile(fullPlan, scenario, environment.VPT_ANIMATION_PROFILE ?? 'full');
    const profile = plan.profile;
    const diagnosticView = 'diagnosticView' in plan ? plan.diagnosticView : undefined;
    const settings: CaptureSettings = { seed, backend, model, quality: 'low', light: 'daylight',
      camera: 'steady', ...(diagnosticView ? { diagnosticView, diagnosticPose: 'metrics' as const } : {}), viewport: environment.VPT_SMOKE === '1' ? { width: 640, height: 360 } : { width: 1920, height: 1080 }, dpr: 1 };
    const out = info.outputPath('animation');
    await mkdir(out, { recursive: true });
    const run = await runVisualCapture(browser, { settings, baseURL: baseURL!, outputDir: join(out, 'frames'),
      cases: plan.cases, tape: actual => {
        const mismatch = divergence(actual, course, 'course');
        if (mismatch) throw Error('Unexpected browser course: ' + mismatch);
        return plan.tape;
      } });
    expect(run.captures.map(c => ({ id: c.id, tick: c.tick, mode: c.frame.state.bear.mode,
      events: c.frame.state.events.map(e => e.type), scoreFish: c.frame.state.score.fish })))
      .toEqual(plan.checkpoints.map(({ catchCooldown: _, ...checkpoint }) => checkpoint));
    for (const [i, capture] of run.captures.entries())
      expect(capture.frame.state.bear.catchCooldown).toBeCloseTo(plan.checkpoints[i]!.catchCooldown, 8);
    const observations = run.captures.map(c => requireAnimationFrame(c.frame.animation,c.tick,c.frame.state.bear.mode));
    const coverage = summarizeAnimationFrames(observations);
    if (diagnosticView) {
      expect(run.captures.every(c => c.frame.camera?.diagnostic?.view === diagnosticView &&
        c.frame.camera.diagnostic.pose?.mode === 'metrics')).toBe(true);
      expect(run.motionAnalysis?.status, 'side-on consecutive motion diagnostics').toBe('screened-for-review');
    }
    const planSha256 = sha256(JSON.stringify(plan));
    const metrics = { schema: 1, checkout: run.checkout, planSha256, model: settings.model, backend,
      groups: movementIntervals(run.captures.map((c,i)=>({id:c.id,frame:observations[i]!})),plan.groups),
      limitations: ['Joint origins are not paw soles or contact sensors.', 'No defect thresholds or artistic acceptance.', 'Rates only for consecutive simulation ticks; sampled gaps are displacements only.'] };
    await writeFile(join(out, 'animation-metrics.json'), JSON.stringify(metrics, null, 2), { flag: 'wx' });
    const report = { protocol: plan.protocol, scenario, profile, planSha256, checkout: run.checkout,
      courseSha256: run.courseSha256, tapeSha256: run.tapeSha256, model: settings.model, backend,
      ...(diagnosticView ? { diagnosticView, motionAnalysis: run.motionAnalysis } : {}),
      groups: plan.groups, checkpoints: plan.checkpoints, animationObservationSchema: 1, coverage,
      metrics: { file: 'animation-metrics.json', sha256: sha256(JSON.stringify(metrics, null, 2)) },
      limitations: [...(profile === 'full' ? [] : ['Bounded orchestration qualification: idle and walk transition only; not full locomotion coverage.']), 'Observed clip weights and posed rig joint origins are CPU presentation telemetry, not proof of visible pixels, actual paw sole contact or continuous motion.',
        'Acceleration/deceleration labels describe input transitions, not measured physical acceleration.',
        'Shake controller spray phase is observed; independent image inspection must confirm visible shake.',
        diagnosticView ? 'Fixed side-on diagnostic camera with gameplay environment and low quality; contact screening is not sole-contact or artistic acceptance.' : 'Steady gameplay camera and low quality; not an anatomical or artistic acceptance.'] };
    await writeFile(join(out, 'animation-plan.json'), JSON.stringify(plan, null, 2), { flag: 'wx' });
    await writeFile(join(out, 'animation-index.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
    // Local HTML contact sheet references immutable originals instead of
    // modifying, recompressing or duplicating them. All strings are fixed IDs or numbers.
    const groups = plan.groups.map(group => '<section><h2>' + group.id + '</h2><div class="grid">' +
      group.frames.map(id => {
        const frame = run.captures.find(c => c.id === id);
        if (!frame) throw Error('Missing contact sheet frame: ' + id);
        return '<figure><a href="frames/' + frame.file + '"><img loading="lazy" src="frames/' + frame.file +
          '" alt="' + id + '"></a><figcaption>Tick ' + frame.tick + ' · ' + frame.frame.state.bear.mode + '</figcaption></figure>';
      }).join('') + '</div></section>').join('');
    await writeFile(join(out, 'contact-sheet.html'), '<!doctype html><meta charset="utf-8"><title>Animation evidence</title>' +
      '<style>body{font:16px system-ui;margin:24px;background:#171b20;color:white} .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}figure{margin:0}img{width:100%;height:auto}a{color:lightblue}</style>' +
      '<h1>' + scenario + ' · ' + profile + ' · ' + backend + '</h1><p>Plan SHA-256: ' + planSha256 + '</p><p><a href="frames/capture-run.json">Original capture manifest</a> · <a href="animation-metrics.json">Movement diagnostics</a></p>' +
      groups, { flag: 'wx' });
    await info.attach('animation-index.json', { path: join(out, 'animation-index.json'), contentType: 'application/json' });
    // Preserve originals and diagnostic report even if the required phase is absent.
    if (scenario === 'recovery') {
      expect(coverage.maxObservedWetness,'observed wet recovery').toBeGreaterThan(0);
      expect(coverage.shakeTicks.length,'observed shake phase').toBeGreaterThan(0);
    }
  });
}
