import { expect, type Page } from '@playwright/test';

/** What the scene draws, with some room: a sudden rise is a mistake. The triangles are those of the view itself, without its shadows and reflections.
 * Nearly 120,000 are the bear's layers of hair on WebGL 2; its locks on WebGPU take more, and are not counted here. */
const BUDGET = { triangles: { low: 370_000, medium: 380_000, high: 410_000 }, calls: 200 };

/** Checks the busiest frame since the start. The page must have been opened with `?debug`. */
export async function expectWithinBudget(page: Page) {
  const { peak, quality } = await page.evaluate(() => (window as any).arcticLeap.drawn());
  expect(peak.main.triangles, `triangles in the view on ${quality}`).toBeLessThanOrEqual(BUDGET.triangles[quality as keyof typeof BUDGET.triangles]);
  expect(peak.total.calls, 'draw calls in all pictures').toBeLessThanOrEqual(BUDGET.calls);
  return peak;
}
