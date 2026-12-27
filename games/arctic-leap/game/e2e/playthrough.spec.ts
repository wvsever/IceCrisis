import { expect, test } from '@playwright/test';
import { Bot } from './bot';
import { expectWithinBudget } from './budget';

// A whole crossing with real key and mouse events, including one deliberate miss. The video is the playtest record.
// The window is small because machines without a graphics card draw slowly, and the game then runs slower than real time.
test.use({ video: { mode: 'on', size: { width: 640, height: 360 } }, viewport: { width: 640, height: 360 } });

test('crosses all ten floes, catches fish and falls in once', async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.goto('/?debug&quality=low');
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page), shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await bot.begin();
  await shot('1-start');
  for (let to = 1; to < 10; to++) {
    const { state } = await bot.look();
    if (to === 4) {
      // Tap instead of charging: this falls short.
      await page.keyboard.down('KeyW');
      await bot.until((s) => s.tick >= state.tick + 190, 6);
      await page.keyboard.up('KeyW');
      await page.keyboard.press('Space', { delay: 60 });
      await bot.until((s) => s.bear.mode === 'swim', 6);
      await shot('3-swimming');
      await bot.recover(to);
      continue;
    }
    const after = await bot.hop(to, true, to === 2 ? () => shot('2-aiming') : undefined);
    console.log(`floe ${to}: ${after.bear.mode}, fish ${after.score.fish - state.score.fish}, points ${after.score.points}, t=${(after.tick / 60).toFixed(1)}`);
    if (after.bear.mode !== 'ice') await bot.recover(to);
  }
  await expect(page.getByRole('dialog', { name: 'You crossed the ice' })).toBeVisible();
  await shot('4-finish');
  const { score } = (await bot.look()).state;
  // A low floor: software rendering on a build machine leaves the bot few frames to react in.
  expect(score.fish).toBeGreaterThanOrEqual(1);
  console.log('busiest frame:', JSON.stringify(await expectWithinBudget(page)));
  await page.waitForTimeout(1500);
});
