import { chromium, expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { cleanScreenshot } from '../e2e/clean-screenshot';
import { watch } from './runs.mjs';

const backend = process.env.ON ?? 'webgpu';
for (const quality of ['medium', 'high']) test('a session in every light at ' + quality + ' quality', async ({}, info) => {
  test.setTimeout(900_000);
  const { channel, launchOptions, viewport, baseURL } = info.project.use, browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const page = await browser.newPage({ viewport, baseURL }), seen = watch(page, baseURL);
    const until = (check) => page.waitForFunction(check, undefined, { timeout: 120_000, polling: 100 });
    await page.goto('/?debug&seed=20261227&backend=' + backend);
    await page.check('#drag');
    await page.selectOption('#quality', quality);
    // Chosen on the title page, as a player does; the night comes back at the end.
    for (const light of ['aurora', 'overcast', 'golden-hour', 'daylight', 'aurora']) {
      await page.selectOption('#light', light);
      await page.evaluate(() => { delete window.arcticLeap; });
      await page.click('#start');
      await until(() => {
        const problem = document.querySelector('#problem');
        if (!problem.hidden) throw Error(problem.textContent);
        return window.arcticLeap?.state().tick > 3;
      });
      await page.keyboard.down('Space');
      await until(() => window.arcticLeap.state().bear.charge > 0.3);
      await page.keyboard.up('Space');
      await until(() => window.arcticLeap.state().bear.mode === 'air');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Restart' }).click();
      await until(() => { const { tick, bear } = window.arcticLeap.state(); return tick > 2 && bear.mode === 'ice'; });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(1500);
      await writeFile(info.outputPath(backend + '-' + quality + '-' + light + '.png'), await cleanScreenshot(page, 'css', '#game > :not(canvas) { visibility: hidden !important; }'));
      const report = await page.evaluate(() => {
        const { backend, phase, gpuFailure = null, gpuFramesCompleted } = window.arcticLeap.graphics(), { quality, passes } = window.arcticLeap.drawn();
        return { backend, phase, gpuFailure, gpuFramesCompleted, quality, main: passes.main.calls, mirror: passes.mirror.calls };
      });
      console.log(light, JSON.stringify(report));
      expect(report).toMatchObject({ backend, phase: 'ready', gpuFailure: null, quality });
      expect(report.main).toBeGreaterThan(0);
      await page.getByRole('button', { name: 'Exit' }).click();
      await expect(page.locator('#game canvas')).toHaveCount(0);
    }
    expect(seen).toEqual({ errors: [], external: [] });
  } finally { await browser.close(); }
});
