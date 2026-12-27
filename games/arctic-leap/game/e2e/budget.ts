import { expect, type Page } from '@playwright/test';

/** From docs/architecture.md; the triangles are those of the view itself, without its shadows and reflections. */
const BUDGET = { triangles: 250_000, calls: 200 };

/** Checks the busiest frame since the start. The page must have been opened with `?debug`. */
export async function expectWithinBudget(page: Page) {
  const { peak } = await page.evaluate(() => (window as any).arcticLeap.drawn());
  expect(peak.main.triangles, 'triangles in the view').toBeLessThanOrEqual(BUDGET.triangles);
  expect(peak.total.calls, 'draw calls in all pictures').toBeLessThanOrEqual(BUDGET.calls);
  return peak;
}
