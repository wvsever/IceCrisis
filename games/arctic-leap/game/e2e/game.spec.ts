import { expect, test, type Page } from '@playwright/test';
import type { DebugView } from '../src/game';
import { Bot } from './bot';
import { expectWithinBudget } from './budget';

const foreign: string[] = [], errors: string[] = [];

test.beforeEach(async ({ page, baseURL }) => {
  foreign.length = errors.length = 0;
  page.on('request', (r) => { if (!r.url().startsWith(baseURL!) && !/^(data|blob):/.test(r.url())) foreign.push(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => {
  expect(foreign, 'external requests').toEqual([]);
  expect(errors, 'page errors').toEqual([]);
});

async function start(page: Page) {
  await page.goto('/?debug&quality=low');
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page);
  await bot.begin();
  return bot;
}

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
  // Activate Start with the keyboard while the emulated mouse is already at
  // the viewport centre. Chromium can report a synthetic recentering delta
  // when acquiring pointer lock from a different screen position.
  await page.bringToFront();
  const viewport = page.viewportSize();
  if (!viewport) throw Error('Pointer-lock test requires a fixed viewport');
  await page.mouse.move(Math.floor(viewport.width / 2), Math.floor(viewport.height / 2));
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

for (const quality of ['medium', 'high']) test(`${quality} graphics draw the scene without shader errors, and the choice is kept`, async ({ page }, testInfo) => {
  await page.goto('/?debug');
  await page.selectOption('#quality', quality);
  await page.check('#drag');
  await page.click('#start');
  await new Bot(page).begin();
  await page.waitForFunction(() => (window as any).arcticLeap.state().tick > 10);
  const { backend, passes, frame } = await page.evaluate(() => ({ backend: (window as any).arcticLeap.graphics().backend, ...(window as any).arcticLeap.drawn() }));
  for (const pass of ['shadow', 'mirror', 'main']) expect(passes[pass].calls, pass).toBeGreaterThan(0);
  await expectWithinBudget(page);
  // Only WebGL shows its measurements on the page. WebGPU, which browsers with a graphics card get, only reports them.
  if (backend === 'webgl2') await expect(page.locator('#stats')).toContainText('p95');
  else expect(frame.samples).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('bear-gameplay-' + quality + '.png') });
  console.log('gameplay draw passes:', JSON.stringify(passes));
  await page.reload();
  await expect(page.locator('#quality')).toHaveValue(quality);
});

test('a jump and a splash with every effect stay within the drawing budget', async ({ page }) => {
  // The most detailed picture of the real models, which a machine without a graphics card draws slowly.
  test.setTimeout(360_000);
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

test('without ?debug nothing is measured or exposed', async ({ page }) => {
  await page.goto('/?quality=low');
  await page.check('#drag');
  await page.click('#start');
  await expect(page.locator('.hud .hint')).not.toBeEmpty();
  await expect(page.locator('#stats')).toHaveCount(0);
  expect(await page.evaluate(() => 'arcticLeap' in window)).toBe(false);
});

test('the built page carries the content policy and uses relative paths', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.goto('/?quality=low');
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
  // Unreviewed factory drafts never reach a build, even when the folder is there.
  await expect(page.locator('#models')).not.toContainText(/draft|temporary/);
  for (const url of await page.locator('script[src], link[rel=stylesheet]').evaluateAll((all) => all.map((e) => e.getAttribute('src') ?? e.getAttribute('href'))))
    expect(url).toMatch(/^\.\//);
  await page.click('#start');
  await expect(page.locator('.hud .hint')).not.toBeEmpty({ timeout: 60_000 });
  // The models that the owner approved come with the page, each with its simpler versions.
  for (const id of ['polar-bear-cub', 'arctic-fish', 'ice-floe-a', 'ice-floe-b', 'ice-floe-c', 'ice-floe-d', 'ice-floe-e', 'iceberg']) for (const kind of ['glb', 'levels']) expect(asked).toContain(`/models/${id}.${kind}`);
  expect(asked.filter((path) => path.startsWith('/drafts/'))).toEqual([]);
});

test('the content policy lets textures inside a model through, and nothing from outside', async ({ page }) => {
  await page.goto('/');
  // The model loader reads each packed texture from a blob address; a refusal leaves the model without its surface.
  const read = await page.evaluate(async () => (await fetch(URL.createObjectURL(new Blob(['texture'])))).text());
  expect(read).toBe('texture');
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy!.split('; ')).toContain("connect-src 'self' blob:");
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
