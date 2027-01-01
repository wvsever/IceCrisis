import { expect, test, type Page } from '@playwright/test';
import { Bot } from './bot';

/** Requests to other places and errors of the page, in the test that is running. */
export const foreign: string[] = [], errors: string[] = [];

/** Every test of the file that calls this fails when the page asks for something from outside or reports an error. */
export function watchPage() {
  test.beforeEach(async ({ page, baseURL }) => {
    foreign.length = errors.length = 0;
    page.on('request', (r) => { if (!r.url().startsWith(baseURL!) && !/^(data|blob):/.test(r.url())) foreign.push(r.url()); });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
  });
  test.afterEach(() => {
    expect(foreign, 'external requests').toEqual([]);
    expect(errors, 'page errors').toEqual([]);
  });
}

export async function start(page: Page) {
  await page.goto('/?debug&quality=low');
  await page.check('#drag');
  await page.click('#start');
  const bot = new Bot(page);
  await bot.begin();
  return bot;
}
