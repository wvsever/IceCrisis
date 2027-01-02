import { expect, type Page } from '@playwright/test';

/** What the scene draws, with some room: a sudden rise is a mistake. The triangles are those of the view itself, without its shadows and reflections.
 * The broken ice of 1 January 2027 takes about 125,000 more than the smooth ice before it. WebGL 2 gives the bear layers of hair and draws up to
 * 472,000 at low and 486,000 at high. WebGPU gives it locks, which take more: 585,000 at low. Its medium and high are the numbers
 * of a graphics card before that ice, 522,000 and 597,000, with the ice added. */
const TRIANGLES = {
  webgl2: { low: 510_000, medium: 520_000, high: 550_000 },
  webgpu: { low: 645_000, medium: 700_000, high: 780_000 },
};
const CALLS = 200;

/** Checks the busiest frame since the start. The page must have been opened with `?debug`. */
export async function expectWithinBudget(page: Page) {
  const { peak, quality, backend } = await page.evaluate(() => {
    const game = (window as any).arcticLeap;
    return { ...game.drawn(), backend: game.graphics().backend };
  });
  const limit = TRIANGLES[backend as keyof typeof TRIANGLES][quality as keyof typeof TRIANGLES.webgl2];
  expect(peak.main.triangles, `triangles in the view on ${quality} with ${backend}`).toBeLessThanOrEqual(limit);
  expect(peak.total.calls, 'draw calls in all pictures').toBeLessThanOrEqual(CALLS);
  return peak;
}
