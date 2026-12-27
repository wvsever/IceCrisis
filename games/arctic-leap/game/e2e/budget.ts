import { expect, type Page } from '@playwright/test';

/** From docs/architecture.md; the triangles are those of the view itself, without its shadows and reflections. */
const BUDGET = { triangles: { low: 250_000, medium: 250_000, high: 300_000 }, calls: 200 };

/** Checks the busiest frame since the start. The page must have been opened with `?debug`. */
export async function expectWithinBudget(page: Page) {
  const { peak, quality } = await page.evaluate(() => (window as any).arcticLeap.drawn());
  expect(peak.main.triangles, `triangles in the view on ${quality}`).toBeLessThanOrEqual(BUDGET.triangles[quality as keyof typeof BUDGET.triangles]);
  expect(peak.total.calls, 'draw calls in all pictures').toBeLessThanOrEqual(BUDGET.calls);
  return peak;
}
