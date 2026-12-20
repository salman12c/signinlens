import { expect, test } from './helpers';

const synthetic = (name: string) => `fixtures/synthetic/${name}`;

test('loads the synthetic exports through the worker with zero egress', async ({
  page,
  openApp,
  trust,
}) => {
  await openApp();
  await page
    .getByTestId('file-interactive')
    .setInputFiles([synthetic('interactive.csv'), synthetic('interactive-authdetails.csv')]);
  await page
    .getByTestId('file-noninteractive')
    .setInputFiles([synthetic('noninteractive.csv'), synthetic('noninteractive-authdetails.csv')]);
  await page.getByTestId('analyse').click();
  await expect(page.getByTestId('outcome')).toHaveAttribute('data-status', 'done', {
    timeout: 20_000,
  });
  await expect(page.getByTestId('interactive-rows')).toHaveText('334');
  await expect(page.getByTestId('noninteractive-rows')).toHaveText('396');
  await expect(page.getByTestId('coverage')).toContainText('57 of 57 known columns found');
  // Datasets decoded in the browser (both editions classify from the ASN column).
  await expect(page.getByTestId('network-classes')).toContainText('vpn-provider 215');
  await expect(page.getByTestId('network-classes')).toContainText('privacy-relay 5');
  await expect(page.getByTestId('correlation')).toContainText(
    '334 sessions; 81 of 81 non-interactive',
  );
  await expect(page.getByTestId('correlation')).toContainText('1 on a different network');
  // Rules ran in the worker; same results in both editions (fixtures carry the ASN column).
  await expect(page.getByTestId('finding-counts')).toHaveText(
    'Findings: 15 high, 8 medium, 6 low, 36 info.',
  );
  const top = page.getByTestId('top-findings').locator('li').first();
  await expect(top).toHaveAttribute('data-rule', 'SIL-016');
  await expect(top).toHaveAttribute('data-severity', 'high');
  await expect(page.getByTestId('disabled-rules')).toHaveCount(0);
  expect(trust.egress).toEqual([]);
  expect(await trust.storage()).toEqual([]);
  expect(trust.violations).toEqual([]);
});

test('cancel stops a large load and keeps nothing', async ({ page, openApp }) => {
  await openApp();
  await page
    .getByTestId('file-interactive')
    .setInputFiles('.cache/stress/noninteractive-60000.csv');
  await page.getByTestId('analyse').click();
  await expect(page.getByTestId('progress')).toBeVisible();
  await page.getByTestId('cancel').click();
  await expect(page.getByTestId('outcome')).toHaveAttribute('data-status', 'cancelled', {
    timeout: 10_000,
  });
  // The worker is still usable afterwards.
  await page.getByTestId('file-interactive').setInputFiles(synthetic('interactive.csv'));
  await page.getByTestId('analyse').click();
  await expect(page.getByTestId('outcome')).toHaveAttribute('data-status', 'done', {
    timeout: 20_000,
  });
});

test('refuses service principal exports with an explanation', async ({ page, openApp }) => {
  await openApp();
  await page.getByTestId('file-interactive').setInputFiles('fixtures/headers/serviceprincipal.csv');
  await page.getByTestId('analyse').click();
  await expect(page.getByTestId('coverage')).toContainText('service principal or managed identity');
});

test('redaction switches the view and exports to pseudonyms, offline', async ({
  page,
  openApp,
  trust,
}) => {
  await openApp();
  await page.getByTestId('file-interactive').setInputFiles(synthetic('interactive.csv'));
  await page.getByTestId('analyse').click();
  await expect(page.getByTestId('outcome')).toHaveAttribute('data-status', 'done', {
    timeout: 20_000,
  });
  const top = page.getByTestId('top-findings');
  await expect(top).toContainText('demo-corp.example');
  await page.getByTestId('redact').check();
  await expect(page.getByTestId('redaction-on')).toBeVisible();
  await expect(top).toContainText(/user-\d\d/);
  await expect(top).not.toContainText('demo-corp.example');

  for (const format of ['markdown', 'csv'] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId(`export-${format}`).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      format === 'csv'
        ? /^signinlens-findings-\d{8}-redacted\.csv$/
        : /^signinlens-report-\d{8}-redacted\.md$/,
    );
    const text = await (
      await download.createReadStream()
    )
      .toArray()
      .then((c) => Buffer.concat(c).toString('utf8'));
    expect(text).toMatch(/user-\d\d/);
    expect(text).not.toContain('demo-corp.example');
    expect(text).not.toMatch(/\b(?:203\.0\.113|198\.51\.100|192\.0\.2)\.\d+\b/);
  }
  expect(trust.egress).toEqual([]);
  expect(await trust.storage()).toEqual([]);
  expect(trust.violations).toEqual([]);
});
