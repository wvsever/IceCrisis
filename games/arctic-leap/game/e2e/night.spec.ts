import { expect, test } from '@playwright/test';
import { Bot } from './bot';
import { expectWithinBudget } from './budget';

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => { expect(errors, 'page errors').toEqual([]); });

for (const quality of ['low', 'medium', 'high']) test(`the northern lights draw without shader errors on ${quality} graphics, within the budget`, async ({ page }, testInfo) => {
  await page.goto(`/?debug&quality=${quality}&light=aurora`);
  await expect(page.locator('#light')).toHaveValue('aurora');
  await page.check('#drag');
  await page.click('#start');
  await new Bot(page).begin();
  await page.waitForFunction(() => (window as any).arcticLeap.state().tick > 10);
  await expectWithinBudget(page);
  await page.screenshot({ path: testInfo.outputPath(`night-${quality}.png`) });
});

test('the light is daylight until the player chooses, and the choice is kept', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#light')).toHaveValue('daylight');
  await page.selectOption('#light', 'aurora');
  await page.reload();
  await expect(page.locator('#light')).toHaveValue('aurora');
  // The address goes first, and what is not a light is ignored.
  await page.goto('/?light=daylight');
  await expect(page.locator('#light')).toHaveValue('daylight');
  await page.goto('/?light=disco');
  await expect(page.locator('#light')).toHaveValue('daylight');
});
