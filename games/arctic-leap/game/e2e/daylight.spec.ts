import { expect, test } from '@playwright/test';
import { expectWithinBudget } from './budget';

// Repeatable seed, initial aim, viewport and quality. The actual tick is recorded,
// not assumed identical across software and hardware renderers.
test('daylight atmosphere evidence at the starting floe', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/?debug&quality=medium&seed=42');
  await page.check('#drag');
  await page.click('#start');
  await page.waitForFunction(() => {
    const game = (window as any).arcticLeap;
    return game && game.drawn().frame.samples >= 12 && game.drawn().passes.main.calls > 0;
  });
  const evidence = await page.evaluate(() => {
    const game = (window as any).arcticLeap;
    return { tick: game.state().tick, bear: game.state().bear.position, aim: game.aim(), report: game.drawn() };
  });
  expect(evidence.report.passes.mirror.calls).toBeGreaterThan(0);
  expect(evidence.report.passes.shadow.calls).toBeGreaterThan(0);
  const tracking = evidence.report.shadowTracking;
  expect(tracking).toBeDefined();
  expect(tracking.texel[0]).toBeCloseTo(32 / 2048, 12);
  expect(tracking.texel[1]).toBeCloseTo(32 / 2048, 12);
  expect(tracking.residual.every((n: number) => Math.abs(n) < 1e-8)).toBe(true);
  expect(tracking.focusError).toBeLessThanOrEqual(Math.hypot(...tracking.texel) / 2 + 1e-8);
  await expectWithinBudget(page);
  await page.locator('#game canvas').screenshot({ path: info.outputPath('daylight.png') });
  const measurements = JSON.stringify({ seed: 42, ...evidence });
  // The list reporter records stdout in the exact-head Actions logs, even without an HTML report.
  console.log('VP-08 daylight measurements:', measurements);
  await info.attach('daylight-measurements', { body: measurements, contentType: 'application/json' });
  expect(errors).toEqual([]);
});

// Same seed, initial viewpoint and quality as the daylight witness above.
// Actual simulation tick and rendering statistics are recorded, not assumed equal.
test('golden-hour profile is selectable and renders the starting floe', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/?debug&quality=medium&seed=42&light=golden-hour');
  await expect(page.locator('#light')).toHaveValue('golden-hour');
  await page.check('#drag');
  await page.click('#start');
  await page.waitForFunction(() => {
    const game = (window as any).arcticLeap;
    return game && game.drawn().frame.samples >= 12 && game.drawn().passes.main.calls > 0;
  });
  const evidence = await page.evaluate(() => {
    const game = (window as any).arcticLeap;
    return { tick: game.state().tick, bear: game.state().bear.position, aim: game.aim(), report: game.drawn() };
  });
  expect(evidence.report.passes.shadow.calls).toBeGreaterThan(0);
  expect(evidence.report.passes.mirror.calls).toBeGreaterThan(0);
  await expectWithinBudget(page);
  await page.locator('#game canvas').screenshot({ path: info.outputPath('golden-hour.png') });
  const measurements = JSON.stringify({ seed: 42, profile: 'golden-hour', ...evidence });
  console.log('VQ-03 golden-hour measurements:', measurements);
  await info.attach('golden-hour-measurements', { body: measurements, contentType: 'application/json' });
  expect(errors).toEqual([]);
});
