import { expect, type Page } from '@playwright/test';

/** What the scene draws, with some room: a sudden rise is a mistake. The triangles are those of the view itself, without its shadows and reflections.
 * WebGL 2 gives the bear layers of hair, nearly 120,000 triangles. WebGPU gives it locks, which take more: on a graphics card the view had
 * 472,000 at low, 522,000 at medium and 597,000 at high (1 January 2027). */
const TRIANGLES = {
  webgl2: { low: 370_000, medium: 380_000, high: 410_000 },
  webgpu: { low: 520_000, medium: 575_000, high: 655_000 },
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
