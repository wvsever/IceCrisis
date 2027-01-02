import { expect, test } from '@playwright/test';
import { writeRuntimeEvidence } from './runtime-evidence.mjs';
import { Bot } from './bot';
import { expectWithinBudget } from './budget';

// A whole crossing with real key and mouse events, including one deliberate miss. The video is the playtest record.
// The window is small because machines without a graphics card draw slowly, and the game then runs slower than real time.
test.use({ video: { mode: 'on', size: { width: 640, height: 360 } }, viewport: { width: 640, height: 360 } });

for (const { look, option, assetStatus } of [
  { look: 'the models of the game', option: '', assetStatus: 'static build with the five models approved by the owner (public/models); no accepted Factory dependency closure attested' },
  { look: 'temporary shapes', option: '&shapes', assetStatus: 'static build, runtime proxies; no accepted Factory dependency closure attested' },
]) test(`crosses all ten floes, catches fish and falls in once, with ${look}`, async ({ page, browser }, info) => {
  // Without a graphics card a frame takes more than a second, and the crossing needs about 750 of them.
  test.setTimeout(1_500_000);
  const seed = 20261227;
  // Observe successful context creation on the actual game canvas, without creating a test context.
  // This is a test-only observation, not an adapter/device or pipeline qualification.
  await page.addInitScript(() => {
    const contexts = new WeakMap<HTMLCanvasElement, string>();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, ...args: [string, ...unknown[]]) {
      const context = Reflect.apply(original, this, args);
      if (context && ['webgpu', 'webgl2', 'webgl', 'experimental-webgl'].includes(args[0])) {
        contexts.set(this, args[0]);
      }
      return context;
    } as typeof original;
    Object.defineProperty(window, '__gpu10CanvasContext', {
      value: () => {
        const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
        return canvas ? contexts.get(canvas) ?? 'unknown' : 'no-canvas';
      },
    });
  });
  await page.goto(`/?debug&quality=low&seed=${seed}${option}`);
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page);
  const checkpoints: unknown[] = [];
  const snapshot = async (name: string) => {
    const sample = await page.evaluate(() => {
      const view = (window as any).arcticLeap;
      const state = view.state();
      return { tick: state.tick, mode: state.bear.mode, score: state.score, aim: view.aim(), report: view.drawn(), canvasContext: (window as any).__gpu10CanvasContext() };
    });
    checkpoints.push({ name, ...sample });
  };
  const shot = async (name: string) => {
    await snapshot(name);
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
  };
  await bot.begin();
  await shot('1-start');
  for (let to = 1; to < 10; to++) {
    const { state } = await bot.look();
    if (to === 4) {
      // Tap instead of charging: this falls short.
      await page.keyboard.down('KeyW');
      await bot.until((s) => s.tick >= state.tick + 190, 6);
      await page.keyboard.up('KeyW');
      // Held until the game has seen it: a short tap can fall between two slow frames.
      await page.keyboard.down('Space');
      await bot.until((s) => s.bear.charge >= 0, 6);
      await page.keyboard.up('Space');
      await bot.until((s) => s.bear.mode === 'swim', 6);
      await shot('3-swimming');
      await bot.recover(to);
      continue;
    }
    const after = await bot.hop(to, true, to === 2 ? () => shot('2-aiming') : undefined);
    console.log(`floe ${to}: ${after.bear.mode}, fish ${after.score.fish - state.score.fish}, points ${after.score.points}, t=${(after.tick / 60).toFixed(1)}`);
    if (after.bear.mode !== 'ice') await bot.recover(to);
  }
  await expect(page.getByRole('dialog', { name: 'You crossed the ice' })).toBeVisible();
  await shot('4-finish');
  const { score } = (await bot.look()).state;
  // A low floor: software rendering on a build machine leaves the bot few frames to react in.
  expect(score.fish).toBeGreaterThanOrEqual(1);
  console.log('busiest frame:', JSON.stringify(await expectWithinBudget(page)));
  const environment = await page.evaluate(() => ({ userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency, devicePixelRatio, viewport: { width: innerWidth, height: innerHeight } }));
  await writeRuntimeEvidence(info.outputPath('runtime-measurements.json'), {
    schema: 2, seed, quality: 'low', browser: browser.version(),
    environment,
    browserContext: 'Successful context creation on the game canvas, sampled at checkpoints; not proof of GPU device, compute or hardware acceleration.',
    assetStatus,
    replay: { type: 'adaptive-live-input', exactTickInputEquivalence: false },
    qualification: { physicalHardware: 'not-attested', webgpuDeviceAndPipelines: 'not-attested', artisticAcceptance: 'not-attested' },
    methodology: 'Live browser, adaptive Bot input; trailing active-play windows up to 600 samples, no warm-up exclusion; screenshots and bot polling may affect timing. Render CPU is elapsed rendering-call time, not total CPU or GPU execution. Do not compare across environments or infer hardware performance from CI.',
    checkpoints,
  });
  await page.waitForTimeout(1500);
});
