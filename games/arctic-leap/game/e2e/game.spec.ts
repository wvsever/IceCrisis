import { expect, test } from '@playwright/test';
import { start, watchPage } from './browser';

watchPage();

test('jump, miss, swim, climb out and jump again', async ({ page }) => {
  // Build machines draw the real models slowly, and some are slower than others.
  test.setTimeout(240_000);
  const bot = await start(page);
  expect((await bot.hop(1, false)).bear.floe).toBe(1);
  // A tap on Space from the edge falls short.
  await page.keyboard.down('KeyW');
  const { tick } = (await bot.look()).state;
  await bot.until((s) => s.tick >= tick + 210, 6);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Space', { delay: 60 });
  expect((await bot.until((s) => s.bear.mode === 'swim', 6)).score.streak).toBe(0);
  const out = await bot.recover(2);
  expect(out.bear.mode).toBe('ice');
  expect(out.outcome).toBeNull();
});
