import { expect, test } from '@playwright/test';
import { watchPage } from './browser';

watchPage();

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
