import { expect, test } from '@playwright/test';
const backend = `http://localhost:${process.env.LABWISE_TEST_API_PORT ?? '8787'}`;
test.beforeEach(async ({ request }) => {
  const household = await (await request.get(`${backend}/api/household`)).json();
  await request.post(`${backend}/api/household/active-member`, { data: { memberId: 'm-rajesh', revision: household.revision } });
});

test('reviewed trends have exact dated values, accessible charts and links to the underlying source', async ({ page }, testInfo) => {
  await page.goto('/#trends');
  await expect(page.getByRole('heading', { name: 'See the longer view' })).toBeVisible();
  await expect(page.getByRole('img', { name: /HbA1c reviewed history/ })).toBeVisible();
  await expect(page.locator('.trend-point')).toHaveCount(3);
  expect(await page.locator('.trend-point strong').allTextContents()).toEqual(['8 %', '7.7 %', '7.4 %']);
  await expect(page.getByText('Relative scale, not zero-based.', { exact: false })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('trends-mobile.png') });
  await page.getByRole('combobox', { name: 'Biomarker and unit', exact: true }).selectOption({ label: 'LDL Cholesterol (mg/dL)' });
  await expect(page.locator('.trend-point').last()).toContainText('142');
  await page.locator('.trend-point').last().click();
  await expect(page.locator('.reading-row')).toHaveCount(7);
  await expect(page.getByRole('button', { name: 'View demo source · 1 page' })).toBeVisible();
});

test('single-reading and empty histories never invent a trend or leak an unverified reading', async ({ page }) => {
  await page.goto('/#trends');
  await expect(page.locator('.trend-point')).toHaveCount(3);
  await page.getByRole('button', { name: /Sunita Mother/ }).click();
  await expect(page.getByText('One reading only; no change or trend is inferred.')).toBeVisible();
  await expect(page.locator('.excluded-readings')).toContainText('1 reading(s) excluded');
  const options = await page.getByRole('combobox', { name: 'Biomarker and unit', exact: true }).locator('option').allTextContents();
  expect(options.some((option) => /potassium/i.test(option))).toBe(false);
  await expect(page.locator('.trend-point')).toContainText('Issue date only');
  await page.getByRole('button', { name: /Aarav Self/ }).click();
  await expect(page.getByText('No comparable reviewed readings yet')).toBeVisible();
  await expect(page.locator('.trend-chart')).toHaveCount(0);
});

test('trend failures are recoverable and switching members drops delayed prior-member results', async ({ page }) => {
  await page.route('**/api/members/m-rajesh/trends', (route) => route.fulfill({ status: 503, json: { error: 'UNAVAILABLE', message: 'Demo history temporarily unavailable' } }));
  await page.goto('/#trends');
  await expect(page.getByRole('alert')).toContainText('Demo history temporarily unavailable');
  await page.unroute('**/api/members/m-rajesh/trends');
  await page.getByRole('button', { name: 'Retry trends' }).click();
  await expect(page.locator('.trend-point')).toHaveCount(3);
  await page.route('**/api/members/m-sunita/trends', async (route) => {
    const response = await route.fetch(); await new Promise((resolve) => setTimeout(resolve, 350)); await route.fulfill({ response });
  });
  await page.getByRole('button', { name: /Sunita Mother/ }).click();
  await expect(page.getByRole('button', { name: /Aarav Self/ })).toBeEnabled();
  await page.getByRole('button', { name: /Aarav Self/ }).click();
  await expect(page.getByText('No comparable reviewed readings yet')).toBeVisible();
  await expect(page.locator('.trend-chart')).toHaveCount(0);
});
