import { expect, test } from '@playwright/test';
import { Bot } from './bot';
import { expectWithinBudget } from './budget';

for (const quality of ['low', 'high']) test(`VP-06 daylight scenery from two gameplay bearings on ${quality}`, async ({ page }, info) => {
  // High-quality captures on CI's software renderer can consume the default 90 s
  // before the final budget check. Bound the harness separately from GPU/draw budgets.
  if (process.env.CI && quality === 'high') test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`/?debug&quality=${quality}`);
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page);
  await bot.begin();
  await bot.until(s => s.tick >= 60, 10);
  const capture = async (label: string) => {
    const report = await page.evaluate(() => (window as any).arcticLeap.drawn());
    expect(report.frame.samples).toBeGreaterThan(0);
    await page.screenshot({ path: info.outputPath(label + '.png') });
    await info.attach(label + '-metrics', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
    console.log(label, JSON.stringify(report));
  };
  await capture('vp06-start');
  await page.mouse.move(320, 180);
  await page.mouse.down();
  await page.mouse.move(440, 180, { steps: 4 });
  await page.mouse.up();
  const tick = (await bot.look()).state.tick;
  await bot.until(s => s.tick >= tick + 60, 10);
  await capture('vp06-turned');
  await expectWithinBudget(page);
  expect(errors).toEqual([]);
});
