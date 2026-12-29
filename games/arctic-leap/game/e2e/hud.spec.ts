import { expect, test } from '@playwright/test';
import { Bot } from './bot';

test('HUD exposes authoritative score, progress and charge without relying on colour', async ({ page }, testInfo) => {
  // This real-model scenario includes a charged jump, two captures and a restart.
  // Software-rendered CI exhausted the default 90 s at the final reset assertion.
  // Bound this scenario separately; preserve every assertion and the fixed-tick limits.
  test.setTimeout(180_000);
  await page.goto('/?debug&quality=low');
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page);
  await bot.begin();

  // A gap can contain alternate fish models, but only one catch is possible.
  const catchableFish = await page.evaluate(() => new Set((window as any).arcticLeap.course.fish.map((fish: { gap: number }) => fish.gap)).size);
  await expect(page.locator('.hud .score > span:last-child')).toContainText(`0 / ${catchableFish} fish`);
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
  await testInfo.attach('VQ-12 after authoritative landing', { body: await page.screenshot(), contentType: 'image/png' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
  await expect(page.locator('.hud .score strong')).toHaveText('0');
});

for (const light of ['daylight', 'aurora']) {
  test(`VQ-12 compact HUD keeps landing guidance and controls separate in ${light}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`/?debug&quality=low&light=${light}&seed=42`);
    await page.check('#drag');
    await page.click('#start');
    const bot = new Bot(page);
    await bot.begin();

    const assertLayout = async () => {
      const layout = await page.locator('#game').evaluate((game) => {
        const rect = (selector: string) => {
          const e = game.querySelector(selector);
          if (!e) throw new Error(`Missing HUD element: ${selector}`);
          const { left, right, top, bottom } = e.getBoundingClientRect();
          return { left, right, top, bottom };
        };
        return {
          game: rect('canvas'), score: rect('.hud .score'), route: rect('.hud .floe'),
          guidance: rect('.hud .bottom'), mute: rect('.mute'),
        };
      });
      for (const box of [layout.score, layout.route, layout.guidance, layout.mute]) {
        expect(box.left).toBeGreaterThanOrEqual(layout.game.left - 1);
        expect(box.right).toBeLessThanOrEqual(layout.game.right + 1);
        expect(box.top).toBeGreaterThanOrEqual(layout.game.top - 1);
        expect(box.bottom).toBeLessThanOrEqual(layout.game.bottom + 1);
      }
      expect(layout.score.right).toBeLessThan(layout.route.left);
      expect(Math.max(layout.score.bottom, layout.route.bottom)).toBeLessThan(layout.guidance.top);
      expect(layout.guidance.bottom).toBeLessThan(layout.mute.top);
    };

    await expect(page.locator('.hud .bottom')).toBeVisible();
    await assertLayout();
    await expect(page.locator('.hud .bottom')).toHaveCSS('transition-duration', '0s');
    await testInfo.attach(`VQ-12 ${light} portrait initial`, { body: await page.screenshot(), contentType: 'image/png' });

    await page.keyboard.down('Space');
    try {
      await bot.until((state) => state.bear.charge > 0.2, 5);
      await expect(page.locator('.hud .hint')).toContainText(/landing|water/i);
      await expect(page.getByRole('progressbar', { name: 'Jump' })).toBeVisible();
      await assertLayout();
      await testInfo.attach(`VQ-12 ${light} portrait charging`, { body: await page.screenshot(), contentType: 'image/png' });
      await page.setViewportSize({ width: 568, height: 320 });
      await assertLayout();
      await testInfo.attach(`VQ-12 ${light} landscape charging`, { body: await page.screenshot(), contentType: 'image/png' });
    } finally {
      await page.keyboard.press('KeyQ');
      await page.keyboard.up('Space');
    }
  });
}
