import { expect, test } from '@playwright/test';
import { Bot } from './bot';
import { start, watchPage } from './browser';

watchPage();

test('sound starts only after Start, and M mutes without dropping held keys', async ({ page }) => {
  await page.addInitScript(() => {
    const Original = AudioContext, made: AudioContext[] = (window as any).made = [];
    window.AudioContext = class extends Original { constructor(o?: AudioContextOptions) { super(o); made.push(this); } };
  });
  await page.goto('/?debug&quality=low');
  await page.keyboard.press('KeyB');
  await page.mouse.click(5, 5);
  expect(await page.evaluate(() => (window as any).made.length)).toBe(0);
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page), sound = () => page.evaluate(() => (window as any).arcticLeap.sound());
  await bot.begin();
  await page.keyboard.down('KeyW');
  const { tick } = (await bot.look()).state;
  await bot.until((s) => s.tick > tick + 60, 5);
  expect((await sound()).state).toBe('running');
  expect((await sound()).played).toContain('step');

  await page.keyboard.press('KeyM');
  expect((await sound()).muted).toBe(true);
  await expect(page.locator('#game .mute')).toHaveAttribute('aria-pressed', 'true');
  const walking = (await bot.look()).state.bear;
  expect(Math.hypot(walking.velocity.x, walking.velocity.z)).toBeGreaterThan(1);
  await page.keyboard.up('KeyW');

  // The choice is remembered, and leaving closes the sound.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit' }).click();
  await page.waitForFunction(() => (window as any).made[0].state === 'closed');
  await page.reload();
  await expect(page.locator('#title .mute')).toHaveAttribute('aria-pressed', 'true');
});

test('the game plays without sound where the browser has none', async ({ page }) => {
  await page.addInitScript(() => { (window as any).AudioContext = undefined; });
  const bot = await start(page);
  expect((await bot.until((s) => s.tick > 30, 5)).bear.mode).toBe('ice');
});
