import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import {
  add,
  ALL_FILES,
  expect,
  load,
  nothingLeft,
  onePerson,
  outcome,
  synthetic,
  test,
} from './helpers';

const DOC_IPS = /\b(?:203\.0\.113|198\.51\.100|192\.0\.2)\.\d+\b/;

async function exported(page: Page, kind: 'markdown' | 'csv' | 'share') {
  await page.getByTestId('export').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId(`export-${kind}`).click(),
  ]);
  const chunks = await (await download.createReadStream()).toArray();
  return { name: download.suggestedFilename(), text: Buffer.concat(chunks).toString('utf8') };
}

test('reads the synthetic exports in the worker as soon as they are added', async ({
  page,
  openApp,
  trust,
}) => {
  await openApp();
  await load(page, ALL_FILES);
  await expect(page.getByTestId('file-summary')).toHaveText(
    '4 files · 1,488 rows · 2–6 Nov 2026 · 60 people',
  );
  await expect(page.getByTestId('file-tag')).toHaveText([
    'Interactive',
    'AuthDetails',
    'Non-interactive',
    'AuthDetails',
  ]);
  await expect(page.getByTestId('file-rows').first()).toHaveText('334 rows');
  await expect(page.getByTestId('file-rows').nth(2)).toHaveText('396 rows');
  // Same results in both editions: the fixtures carry the ASN column.
  for (const [s, n] of [
    ['high', 15],
    ['medium', 8],
    ['low', 6],
    ['info', 36],
  ] as const)
    await expect(page.getByTestId(`count-${s}`)).toHaveText(String(n));
  const top = page.getByTestId('findings-list').locator('li').first();
  await expect(top).toHaveAttribute('data-rule', 'SIL-016');
  await expect(top).toHaveAttribute('data-severity', 'high');
  await expect(page.getByTestId('rules-on')).toHaveText('19 of 19');
  await expect(page.getByTestId('rule-off')).toHaveCount(0);
  await nothingLeft(trust);
});

test('adding a file keeps the earlier ones, and files can be removed', async ({
  page,
  openApp,
}) => {
  await openApp();
  await load(page, synthetic('interactive.csv'));
  const rows = page.getByTestId('files').locator('li');
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('rule-off').first()).toContainText('SIL-016');

  await add(page, synthetic('noninteractive.csv'));
  await expect(rows).toHaveCount(2);
  await expect(page.getByTestId('rule-off')).toHaveCount(0);
  // The same file again changes nothing.
  await add(page, synthetic('interactive.csv'));
  await expect(rows).toHaveCount(2);

  await page.getByRole('button', { name: 'Remove noninteractive.csv' }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('rule-off').first()).toContainText('SIL-016');
  await page.getByRole('button', { name: 'Remove interactive.csv' }).click();
  await outcome(page, 'idle');
  await expect(page.getByTestId('findings-list')).toHaveCount(0);
  await expect(page.getByTestId('user-tabs')).toHaveCount(0);
});

test('a file with a neutral name can be switched to the other type', async ({ page, openApp }) => {
  await openApp();
  await load(page, synthetic('interactive.csv'));
  await add(page, {
    name: 'monday.csv',
    mimeType: 'text/csv',
    buffer: readFileSync(synthetic('noninteractive.csv')),
  });
  await expect(page.getByTestId('file-unnamed')).toBeVisible();
  await page.getByTestId('file-slot').selectOption('noninteractive');
  await outcome(page, 'done');
  await expect(page.getByTestId('rules-on')).toHaveText('19 of 19');
});

test('says at once when a file is not a sign-in export', async ({ page, openApp }) => {
  await openApp();
  await expect(page.getByTestId('drop-hint')).toContainText(
    'Interactive, non-interactive, AuthDetails.',
  );
  await add(page, 'fixtures/headers/serviceprincipal.csv');
  await add(page, {
    name: 'people.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Name,Age\nSam,40\n'),
  });
  const errors = page.getByTestId('file-error');
  await expect(errors).toHaveCount(2);
  await expect(errors.first()).toContainText('Not a sign-in export.');
  await expect(errors.first()).toContainText('service principal or managed identity');
  await expect(errors.nth(1)).toContainText('Columns found: Name, Age.');
  await outcome(page, 'idle');
});

test('cancel stops a large load and keeps nothing', async ({ page, openApp }) => {
  await openApp();
  await add(page, [synthetic('interactive.csv'), '.cache/stress/noninteractive-60000.csv']);
  await expect(page.getByTestId('progress')).toBeVisible();
  await page.getByTestId('cancel').click();
  await outcome(page, 'cancelled');
  // The worker is still usable afterwards.
  await page.getByRole('button', { name: 'Remove noninteractive-60000.csv' }).click();
  await outcome(page, 'done');
});

test('tabs show one person at a time, and the list reaches everyone', async ({
  page,
  openApp,
  trust,
}) => {
  await openApp();
  await load(page, ALL_FILES);
  const all = page.getByTestId('tab-all');
  const list = page.getByTestId('findings-list');
  await expect(all).toHaveAttribute('aria-selected', 'true');
  await expect(all).toContainText('65');
  await expect(page.getByTestId('open-map')).toHaveCount(0);

  // A tab filters everything to that person; its count matches the list.
  const first = page.getByTestId('tab').first();
  const count = Number(await first.locator('.n').textContent());
  await first.click();
  await expect(list.locator('li')).toHaveCount(count);
  await expect(page.getByTestId('open-map')).toBeVisible();

  // Arrow keys move along the tabs.
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(all).toHaveAttribute('aria-selected', 'true');

  // Someone from the list gets the tab right after "All users".
  await page.getByTestId('tabs-more').click();
  await expect(page.getByTestId('people')).toContainText('60 people');
  await page.getByTestId('people-search').fill('hannah');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('people')).toHaveCount(0);
  await expect(page.getByTestId('tab').first()).toContainText('Hannah Clarke');
  await expect(page.getByTestId('tab').first()).toHaveAttribute('aria-selected', 'true');

  // Exports follow the tab.
  const { text } = await exported(page, 'csv');
  expect(text).toContain('hannah.clarke@');
  expect(text).not.toContain('device code flow');
  await nothingLeft(trust);
});

test('one person: no tabs, name and UPN above the findings', async ({ page, openApp }) => {
  await openApp();
  await load(page, onePerson('hannah.clarke@demo-corp.example'));
  await expect(page.getByTestId('user-tabs')).toHaveCount(0);
  const person = page.getByTestId('person');
  await expect(person).toContainText('Hannah Clarke');
  await expect(person).toContainText('hannah.clarke@demo-corp.example');
  await person.getByTestId('open-map').click();
  await expect(page.getByTestId('map-location').first()).toBeVisible();
});

test('the travel map shows places, order and details, and closes three ways', async ({
  page,
  openApp,
  trust,
}) => {
  await openApp();
  await load(page, ALL_FILES);
  await page.getByTestId('findings-list').locator('li[data-rule="SIL-008"] button').first().click();
  await expect(page.getByTestId('route')).toContainText('Both locations come from IP addresses.');
  const map = page.getByTestId('travel-map');
  const open = () => page.getByTestId('route-map').click();

  await open();
  await expect(map).toContainText('Location comes from the IP address and may be wrong.');
  expect(await page.getByTestId('map-location').count()).toBeGreaterThan(1);
  expect(await page.getByTestId('map-stops').locator('li').count()).toBeGreaterThan(1);
  await expect(page.getByTestId('map-highlight')).toHaveAttribute('d', /^M/);
  await expect(map).not.toContainText(/\bhome\b/i);
  // Focus alone brings up the details.
  await page.getByTestId('map-location').first().focus();
  await expect(page.getByTestId('map-tip')).toContainText(/AS\d+/);
  await expect(page.getByTestId('map-tip')).toContainText('sign-in');
  await page.keyboard.press('Escape');
  await expect(map).toHaveCount(0);

  await open();
  await page.getByTestId('map-close').click();
  await expect(map).toHaveCount(0);

  await open();
  await page.mouse.click(5, 5);
  await expect(map).toHaveCount(0);
  await nothingLeft(trust);
});

test('redaction covers tabs, the people list, the map, queries and exports', async ({
  page,
  openApp,
  trust,
}) => {
  await openApp();
  await load(page, ALL_FILES);
  await expect(page.getByTestId('findings-list')).toContainText('demo-corp.example');
  await page.getByTestId('redact').click();
  await expect(page.getByTestId('redaction-on')).toBeVisible();
  await expect(page.getByTestId('tab').first()).toContainText(/user-\d\d/);
  await page.getByTestId('kql-toggle').click();
  await expect(page.getByTestId('kql')).toContainText('<user-');
  await page.getByTestId('tabs-more').click();
  await expect(page.getByTestId('people')).toContainText(/user-\d\d/);

  const names = ['demo-corp.example', 'James Smith', 'Hannah Clarke', 'interactive.csv'];
  const clean = async () => {
    // Titles and labels count too, not only the visible text.
    const html = await page.locator('body').evaluate((b) => {
      const copy = b.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('script, style').forEach((e) => e.remove());
      return copy.outerHTML;
    });
    for (const n of names) expect(html).not.toContain(n);
    expect(html).not.toMatch(DOC_IPS);
    expect(html).not.toMatch(/2001:db8:/);
  };
  await clean();
  await page.keyboard.press('Escape');
  await page.getByTestId('tab').first().click();
  await page.getByTestId('open-map').click();
  await page.getByTestId('map-location').first().focus();
  await expect(page.getByTestId('map-tip')).toContainText(/ip-\d+/);
  await clean();
  await page.keyboard.press('Escape');
  await page.getByTestId('tab-all').click();

  for (const kind of ['markdown', 'csv'] as const) {
    const { name, text } = await exported(page, kind);
    expect(name).toMatch(
      kind === 'csv'
        ? /^signinlens-findings-\d{8}-redacted\.csv$/
        : /^signinlens-report-\d{8}-redacted\.md$/,
    );
    expect(text).toMatch(/user-\d\d/);
    for (const n of names) expect(text).not.toContain(n);
    expect(text).not.toMatch(DOC_IPS);
  }
  await nothingLeft(trust);
});

test('the share-safe report is redacted while the view is not', async ({ page, openApp }) => {
  await openApp();
  await load(page, synthetic('interactive.csv'));
  const share = await exported(page, 'share');
  expect(share.name).toMatch(/-redacted\.md$/);
  expect(share.text).not.toContain('demo-corp.example');
  expect((await exported(page, 'markdown')).text).toContain('demo-corp.example');
});

test('a finding shows its parts in order, its sign-ins and its queries', async ({
  page,
  openApp,
  trust,
}) => {
  await openApp();
  await load(page, ALL_FILES);
  // The most severe finding is selected on load: token replay, with its lanes.
  const detail = page.getByTestId('finding-detail');
  await expect(detail).toHaveAttribute('data-rule', 'SIL-016');
  await expect(page.getByTestId('lanes')).toContainText('first request from');
  await expect(page.getByTestId('timeline').locator('tr.flagged').first()).toBeVisible();
  await expect(detail.locator('h4')).toHaveText([
    'What the logs show',
    'Same session, by network',
    'Why this score',
    'Other explanations that fit',
    /^Rows behind this finding/,
  ]);
  await expect(detail).not.toContainText(/references|https?:/i);

  // Severity switches and search.
  const list = page.getByTestId('findings-list');
  await expect(list.locator('li[data-severity="info"]')).toHaveCount(36);
  await page.getByTestId('show-info').click();
  await expect(list.locator('li[data-severity="info"]')).toHaveCount(0);
  await page.getByTestId('show-info').click();
  await page.getByTestId('filter').fill('SIL-016');
  await expect(list.locator('li:not([data-rule="SIL-016"])')).toHaveCount(0);
  await page.getByTestId('filter').fill('');

  // A finding that rests on interactive sign-ins explains each one.
  await list.locator('li[data-rule="SIL-001"] button').first().click();
  await expect(detail).toHaveAttribute('data-rule', 'SIL-001');
  await page.getByTestId('timeline-open').first().click();
  const card = page.getByTestId('narrative');
  await expect(card).toBeVisible();
  await expect(card).not.toContainText(/compromised|malicious/i);

  await page.getByTestId('kql-toggle').click();
  await expect(page.getByTestId('kql')).toContainText('SigninLogs');
  await page.getByTestId('kql-defender').check();
  await expect(page.getByTestId('kql')).toContainText('EntraIdSignInEvents');
  await nothingLeft(trust);
});

test('the theme button switches between light and dark', async ({ page, openApp }) => {
  await openApp();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('theme').click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test('trusted networks and a range pack are read into memory and counted', async ({
  page,
  openApp,
  trust,
}, testInfo) => {
  const full = testInfo.project.metadata.edition === 'full';
  await openApp();
  await load(page, synthetic('interactive.csv'));
  await page.getByTestId('trusted-toggle').click();
  await page.getByTestId('trusted').fill('198.51.100.0/28  # office\nAS62044\nnot a network');
  await page.getByTestId('trusted-apply').click();
  await expect(page.getByTestId('trusted-count')).toContainText('2 entries, 1 unreadable');
  await add(page, {
    name: 'pack.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      '# signinlens-range-pack v1 2026-12-01\n198.51.100.0/24\tcloud\tTest cloud\nnot a range\n',
    ),
  });
  if (full) await expect(page.getByTestId('rangepack')).toHaveText('1 range, 1 unreadable');
  else await expect(page.getByTestId('file-error')).toContainText('full edition only');
  await nothingLeft(trust);
});
