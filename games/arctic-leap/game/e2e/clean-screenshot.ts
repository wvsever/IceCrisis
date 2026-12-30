import type { Page } from '@playwright/test';

/** A picture without the debug timing panel, and without whatever else `css` hides. The content policy of the built game refuses
 * the inline style that Playwright's own `style` option adds, so that option silently hides nothing. A constructed sheet is allowed. */
export async function cleanScreenshot(page: Page, scale: 'css' | 'device', css = '') {
  const sheet = await page.evaluateHandle(css => {
    const added = new CSSStyleSheet();
    added.replaceSync('#stats { visibility: hidden !important; }' + css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, added];
    const panel = document.querySelector('#stats');
    if (panel && getComputedStyle(panel).visibility !== 'hidden') throw new Error('The timing panel would cover the picture');
    return added;
  }, css);
  try {
    return await page.screenshot({ type: 'png', scale, timeout: 30_000 });
  } finally {
    await sheet.evaluate(added => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(other => other !== added);
    });
    await sheet.dispose();
  }
}
