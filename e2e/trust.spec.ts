import { readFileSync } from 'node:fs';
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

test('shows the limits notice in the footer', async ({ page, openApp }) => {
  await openApp();
  await expect(page.getByTestId('limits-notice')).toContainText('not proof');
  await expect(page.getByTestId('limits-notice')).toContainText('without warranty');
});

test('has an inline tab icon, so the browser never fetches /favicon.ico', async ({
  page,
  openApp,
}) => {
  await openApp();
  const href = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(href).toMatch(/^data:image\/svg\+xml,/);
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

test('warns when the bundled network data is over 30 days old', async ({ page, openApp }) => {
  // The browser clock decides; the data date comes from the build's dataset manifest.
  await page.clock.setFixedTime(new Date('2099-01-01T00:00:00Z'));
  await openApp();
  await expect(page.getByTestId('stale')).toContainText('days ago');
});

test('the Verify view lists the build and its bundled datasets', async ({ page, openApp }) => {
  await openApp();
  await page.getByTestId('verify-open').click();
  const verify = page.getByTestId('verify');
  await expect(verify).toContainText("connect-src 'none'");
  const rows = page.getByTestId('datasets').locator('tbody tr');
  expect(await rows.count()).toBeGreaterThan(0);
  await expect(rows.first()).toContainText(/[0-9a-f]{64}/);
});

test('shows no data warning while the data is fresh', async ({ page, openApp }) => {
  const lock = JSON.parse(readFileSync('data/datasets.lock.json', 'utf8')) as {
    datasets: { retrieved: string }[];
  };
  const oldest = lock.datasets.map((d) => d.retrieved).sort()[0]!;
  await page.clock.setFixedTime(new Date(Date.parse(`${oldest}T00:00:00Z`) + 86_400_000));
  await openApp();
  await workerReady(page);
  await expect(page.getByTestId('stale')).toHaveCount(0);
});

test('has no links out, in the page or in the pop-ups', async ({ page, openApp }) => {
  await openApp();
  await page.getByTestId('verify-open').click();
  await expect(page.getByTestId('verify')).toBeVisible();
  await expect(page.locator('a, iframe, img, form')).toHaveCount(0);
  await expect(page.getByTestId('github')).toHaveText('GitHub');
  await page.getByTestId('verify-close').click();
  await expect(page.getByTestId('verify')).toHaveCount(0);
});
