import { expect, test } from '@playwright/test';
import type { DebugView } from '../src/game';
import { Bot } from './bot';
import { start, watchPage } from './browser';

watchPage();

test('pause, focus loss, restart and exit', async ({ page }) => {
  const bot = await start(page);
  await page.keyboard.down('Space');
  await bot.until((s) => s.bear.charge > 0.2, 5);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const frozen = (await bot.look()).state.tick;
  await page.waitForTimeout(500);
  expect((await bot.look()).state.tick).toBe(frozen);

  // Resuming drops the charge instead of jumping.
  await page.keyboard.up('Space');
  await page.getByRole('button', { name: 'Resume' }).click();
  const resumed = await bot.until((s) => s.tick > frozen + 5, 5);
  expect(resumed.bear.mode).toBe('ice');
  expect(resumed.bear.charge).toBe(-1);

  // Dragging aims without a captured mouse.
  const before = (await bot.look()).aim.yaw;
  await page.mouse.move(500, 300);
  await page.mouse.down();
  await page.mouse.move(600, 300, { steps: 4 });
  await page.mouse.up();
  expect((await bot.look()).aim.yaw).toBeLessThan(before - 0.1);
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  expect((await bot.until((s) => s.tick > 0, 3)).tick).toBeLessThan(60);

  // Leaving releases the page, and a new game can start.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(page.locator('#title')).toBeVisible();
  await expect(page.locator('#game > *')).toHaveCount(0);
  await page.click('#start');
  await expect(page.locator('#game canvas')).toHaveCount(1);
});

test('the mouse is captured, aims, and is released by pausing', async ({ page }) => {
  await page.goto('/?debug&quality=low');
  // Headless Chromium can reset its emulated pointer to the viewport origin
  // during lock acquisition. Starting at the centre produced spurious
  // (-width/2, -height/2) movement (sometimes twice) in hosted CI.
  // Align the emulated pointer with that origin before keyboard activation;
  // the game canvas fills the viewport, including the recovery click point.
  await page.bringToFront();
  await page.mouse.move(0, 0);
  await page.locator('#start').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => 'arcticLeap' in window);
  // Software rendering may outlast the transient activation from Start.
  // Exercise the real supported canvas-click recovery without moving the mouse
  // or mocking pointer lock; still require actual capture below.
  if (!await page.evaluate(() => document.pointerLockElement === document.querySelector('#game canvas'))) {
    await page.mouse.down();
    await page.mouse.up();
  }
  await page.waitForFunction(() => document.pointerLockElement === document.querySelector('#game canvas'));
  const aim = () => page.evaluate(() => (window as any).arcticLeap.aim());
  // Capturing must not swing the view by itself.
  expect(await aim()).toEqual({ yaw: 0, pitch: Math.PI / 4 });
  // Sent directly, because the emulated mouse reports every captured move twice, there and back.
  await page.evaluate(() => window.dispatchEvent(new MouseEvent('mousemove', { movementX: 40, movementY: -20 })));
  const { yaw, pitch } = await aim();
  expect(yaw).toBeLessThan(0);
  expect(pitch).toBeGreaterThan(Math.PI / 4);
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
});

test('awkward input: held keys, mixed mouse buttons and a refused capture', async ({ page }) => {
  const bot = await start(page);
  // Space held into the pause panel does not press its button, not even on release.
  await page.keyboard.down('Space');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const panel = page.getByRole('dialog', { name: 'Paused' });
  await expect(panel).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await page.waitForTimeout(300);
  await expect(panel).toBeVisible();
  // A fresh press does.
  await page.keyboard.press('Space');
  await expect(panel).toBeHidden();

  // Snapping with the left button keeps a right-button drag going.
  await page.mouse.move(400, 200);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(430, 200);
  await page.mouse.down();
  await page.mouse.up();
  const before = (await bot.look()).aim.yaw;
  await page.mouse.move(480, 200);
  await page.mouse.up({ button: 'right' });
  expect((await bot.look()).aim.yaw).toBeLessThan(before - 0.05);

  await page.goto('/?debug&quality=low');
  await page.evaluate(() => { HTMLCanvasElement.prototype.requestPointerLock = () => Promise.reject(new Error('refused')); });
  await page.click('#start');
  const notice = page.getByText('drag to aim');
  await expect(notice).toBeVisible();
  await page.mouse.move(400, 200);
  await page.mouse.down();
  await page.mouse.move(440, 200);
  await page.mouse.up();
  await expect(notice).toBeHidden();
});

test('camera comfort preference persists, supports URL override and reaches the live follow controller', async ({ page }) => {
  await page.goto('/?debug&quality=low');
  await page.selectOption('#camera', 'steady');
  await page.reload();
  await expect(page.locator('#camera')).toHaveValue('steady');
  await page.goto('/?debug&quality=low&camera=wide');
  await expect(page.locator('#camera')).toHaveValue('wide');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page);
  await bot.begin();
  const camera = () => page.evaluate(() => (window as unknown as { arcticLeap: DebugView }).arcticLeap.desiredCamera());
  await expect.poll(async () => (await camera()).position.some(value => value !== 0)).toBe(true);
  const desired = await camera();
  expect(desired.profile).toBe('wide');
  expect(desired.fov).toBe(58);
  expect([...desired.position, ...desired.quaternion].every(Number.isFinite)).toBe(true);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit' }).click();
  await page.goto('/?camera=invalid');
  await expect(page.locator('#camera')).toHaveValue('auto');
  await page.goto('/');
  await expect(page.locator('#camera')).toHaveValue('steady');
});
