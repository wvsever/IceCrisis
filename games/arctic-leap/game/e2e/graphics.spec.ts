import { expect, test } from '@playwright/test';
import { Bot } from './bot';
import { watchPage } from './browser';
import { expectWithinBudget } from './budget';

watchPage();

for (const quality of ['medium', 'high']) test(`${quality} graphics draw the scene without shader errors, and the choice is kept`, async ({ page }, testInfo) => {
  await page.goto('/?debug');
  await page.selectOption('#quality', quality);
  await page.check('#drag');
  await page.click('#start');
  await new Bot(page).begin();
  await page.waitForFunction(() => (window as any).arcticLeap.state().tick > 10);
  const { passes, frame } = await page.evaluate(() => (window as any).arcticLeap.drawn());
  for (const pass of ['shadow', 'mirror', 'main']) expect(passes[pass].calls, pass).toBeGreaterThan(0);
  await expectWithinBudget(page);
  expect(frame.samples).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('bear-gameplay-' + quality + '.png') });
  console.log('gameplay draw passes:', JSON.stringify(passes));
  await page.reload();
  await expect(page.locator('#quality')).toHaveValue(quality);
});

test('a jump and a splash with every effect stay within the drawing budget', async ({ page }) => {
  // The most detailed picture of the real models, which a machine without a graphics card draws slowly.
  test.setTimeout(720_000);
  await page.goto('/?debug&quality=high');
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page);
  await bot.begin();
  // Aiming, prints, snow and breath together; then a tap on Space from the far edge, into the water.
  await bot.hop(1, false, async () => {});
  await page.keyboard.down('KeyW');
  const { tick } = (await bot.look()).state;
  await bot.until((s) => s.tick >= tick + 210, 6);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Space', { delay: 60 });
  const { tick: wet } = await bot.until((s) => s.bear.mode === 'swim', 6);
  await bot.until((s) => s.tick >= wet + 20, 3);
  const { total } = await expectWithinBudget(page);
  console.log('busiest frame on High:', JSON.stringify(total));
});
