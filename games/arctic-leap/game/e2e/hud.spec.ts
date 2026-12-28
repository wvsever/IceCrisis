import { expect, test } from '@playwright/test';
import { Bot } from './bot';

test('HUD exposes authoritative score, progress and charge without relying on colour', async ({ page }, testInfo) => {
  await page.goto('/?debug&quality=low');
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page);
  await bot.begin();

  const progress = page.getByRole('progressbar', { name: 'Route progress' });
  const charge = page.locator('.hud .charge [role=progressbar]');
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
  await expect(progress).toHaveAttribute('aria-valuetext', /^Floe 1 of /);
  await expect(page.locator('.hud .score strong')).toHaveText('0');
  await expect(charge).toBeHidden();

  await page.keyboard.down('Space');
  try {
    await bot.until((state) => state.bear.charge > 0.2, 5);
    await expect(charge).toBeVisible();
    await expect.poll(async () => Number(await charge.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    await expect(page.locator('.hud .hint')).toContainText(/landing|water/i);
    await testInfo.attach('VP-09 charging HUD', { body: await page.screenshot(), contentType: 'image/png' });
    await page.keyboard.press('KeyQ');
    await bot.until((state) => state.bear.charge < 0, 5);
  } finally {
    await page.keyboard.up('Space');
  }
  await bot.until((state) => state.bear.charge < 0 && !state.bear.chargeLocked, 3);
  await expect(charge).toBeHidden();
  const landed = await bot.hop(1, false);
  expect(landed.bear.floe).toBe(1);
  await expect(progress).toHaveAttribute('aria-valuetext', /^Floe 2 of /);
  await expect.poll(async () => Number(await progress.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
  await expect(page.locator('.hud .score strong')).toHaveText(String(landed.score.points));
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
  await expect(page.locator('.hud .score strong')).toHaveText('0');
});
