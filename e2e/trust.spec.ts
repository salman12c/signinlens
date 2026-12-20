import { expect, test, workerReady } from './helpers';

test('ships a strict CSP meta tag', async ({ page, openApp }) => {
  await openApp();
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toBeTruthy();
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain('worker-src blob:');
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
});

test('makes zero network requests, touches no storage, triggers no CSP violations', async ({
  page,
  openApp,
  trust,
}) => {
  await openApp();
  await workerReady(page);
  expect(trust.egress).toEqual([]);
  expect(await trust.storage()).toEqual([]);
  expect(trust.violations).toEqual([]);
});

test('the browser blocks a fetch attempted from the page', async ({ page, openApp }) => {
  await openApp();
  const blocked = await page.evaluate(async () => {
    try {
      await window.fetch('https://example.com/exfil');
      return false;
    } catch {
      return true;
    }
  });
  expect(blocked).toBe(true);
});
