import { expect, test, type Page } from '@playwright/test';
import { Bot } from './bot';

async function play(page: Page, light: string) {
  const warnings: string[] = [], pictures: string[] = [];
  page.on('console', (m) => { if (m.type() === 'warning' && m.text().includes('painted')) warnings.push(m.text()); });
  page.on('response', (r) => { if (r.ok() && r.url().includes('/backdrops/')) pictures.push(new URL(r.url()).pathname); });
  await page.goto(`/?debug&quality=low&light=${light}`);
  await page.click('#start');
  await new Bot(page).begin();
  await page.waitForFunction(() => (window as any).arcticLeap.state().tick > 5);
  return { warnings, pictures: pictures.sort() };
}

test('the land is the picture that belongs to the light', async ({ page }) => {
  expect(await play(page, 'golden-hour')).toEqual({ warnings: [], pictures: ['/backdrops/fjord-golden-hour.webp', '/backdrops/fjord-land.png'] });
});

test('without the pictures the game still starts, with painted land', async ({ page }) => {
  await page.route('**/backdrops/**', (route) => route.abort());
  const { warnings, pictures } = await play(page, 'daylight');
  expect(pictures).toEqual([]);
  expect(warnings).toHaveLength(1);
});
