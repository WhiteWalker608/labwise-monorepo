import { expect, test } from '@playwright/test';

const backend = `http://localhost:${process.env.LABWISE_TEST_API_PORT ?? '8787'}`;
test.beforeEach(async ({ request }) => {
  const household = await (await request.get(`${backend}/api/household`)).json();
  await request.post(`${backend}/api/household/active-member`, { data: { memberId: 'm-rajesh', revision: household.revision } });
});

test('zero-key startup opens Overview; family selection persists, scopes records, and handles empty history', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "Rajesh's health record" })).toBeVisible();
  await expect(page.getByText('Fictional demo data', { exact: false })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.getByRole('button', { name: /Sunita Mother/ }).click();
  await expect(page.getByRole('heading', { name: "Sunita's health record" })).toBeVisible();
  await expect(page.locator('.latest-card')).toContainText('14 Oct 2026');
  await expect(page.getByText('Readings to Review', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: "Sunita's health record" })).toBeVisible();
  await page.getByRole('button', { name: /Aarav Self/ }).click();
  await expect(page.getByText('A clearer picture starts with a report')).toBeVisible();
  await page.getByRole('button', { name: 'Reports', exact: true }).click();
  await expect(page.getByText('No reports yet', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ask Labwise' }).click();
  await expect(page.getByText('No reviewed readings to discuss yet')).toBeVisible();
  await expect(page.locator('.mic')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('floating Ask uses the selected member, never auto-activates the mic, and retains warm Rajesh demo', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { micStarts: 0 });
    class Recognition { constructor() { (window as any).micStarts++; } }
    Object.assign(window, { SpeechRecognition: Recognition, webkitSpeechRecognition: Recognition });
  });
  const remoteAI: string[] = [];
  page.on('request', (request) => { if (/voice\/(stt|tts)$/.test(request.url())) remoteAI.push(request.url()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Ask Labwise' }).click();
  await expect(page.getByRole('heading', { name: /Rajesh Sharma/ })).toBeVisible();
  expect(await page.evaluate(() => (window as any).micStarts)).toBe(0);
  await page.locator('.chip').first().click();
  await expect(page.locator('.spoken-text')).toContainText('7.4');
  await expect(page.getByText('Bol rahe hain', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to family record' }).click();
  await page.getByRole('button', { name: /Sunita Mother/ }).click();
  await expect(page.getByRole('heading', { name: "Sunita's health record" })).toBeVisible();
  await page.getByRole('button', { name: 'Ask Labwise' }).click();
  await expect(page.getByRole('heading', { name: /Sunita Sharma/ })).toBeVisible();
  await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').nth(2).click();
  await expect(page.locator('.spoken-text')).toContainText('12.6');
  await expect(page.locator('.spoken-text')).toContainText('0.8');
  await expect(page.locator('.spoken-text')).not.toContainText('13.8');
  expect(remoteAI).toEqual([]);
});

test('report history/details and doctor PDF work with no key; upload stays explicitly gated', async ({ page }) => {
  const extraction: string[] = []; page.on('request', (request) => { if (request.url().includes('/api/reports/extract')) extraction.push(request.url()); });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Add report', exact: true }).click();
  await expect(page.getByText('API key not set', { exact: true })).toBeVisible();
  expect(extraction).toEqual([]);
  await page.getByRole('button', { name: 'Reports', exact: true }).click();
  await expect(page.locator('.report-row')).toHaveCount(5);
  await page.locator('.report-row').first().click();
  await expect(page.locator('.reading-row')).toHaveCount(7);
  await expect(page.getByText('Original source document not yet supplied', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Doctor', exact: true }).click();
  await page.getByRole('button', { name: 'View doctor summary' }).click();
  await expect(page.getByRole('dialog')).toContainText('Rajesh Sharma');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download 1-Page Doctor PDF/ }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
});

for (const width of [320, 390, 1440]) {
  test(`${width}px family layout keeps floating Ask and bottom nav inside the mobile frame`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: "Rajesh's health record" })).toBeVisible();
    const layout = await page.evaluate(() => {
      const shell = document.querySelector('.page-shell')!.getBoundingClientRect();
      const ask = document.querySelector('.ask-launcher')!.getBoundingClientRect();
      const nav = document.querySelector('.bottom-nav')!.getBoundingClientRect();
      const body = document.querySelector('.household-content')!;
      return { width: shell.width, left: shell.left, right: innerWidth - shell.right,
        askInside: ask.left >= shell.left && ask.right <= shell.right && ask.bottom < nav.top,
        navInside: nav.left >= shell.left && nav.right <= shell.right && nav.bottom <= shell.bottom,
        overflow: body.scrollWidth > body.clientWidth,
        small: [...document.querySelectorAll('button,select')].filter((element) => element.getBoundingClientRect().height < 48).length,
      };
    });
    expect(layout.width).toBe(width >= 600 ? 440 : width); expect(Math.abs(layout.left - layout.right)).toBeLessThan(1);
    expect(layout.askInside).toBe(true); expect(layout.navInside).toBe(true); expect(layout.overflow).toBe(false); expect(layout.small).toBe(0);
    await page.screenshot({ path: testInfo.outputPath(`overview-${width}.png`) });
  });
}

test('late prior-member responses cannot appear under the next member and network errors are retryable', async ({ page }) => {
  await page.route('**/api/members/m-sunita/overview', async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({ response });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: "Rajesh's health record" })).toBeVisible();
  await page.getByRole('button', { name: /Sunita Mother/ }).click();
  await expect(page.getByRole('button', { name: /Aarav Self/ })).toBeEnabled();
  await page.getByRole('button', { name: /Aarav Self/ }).click();
  await expect(page.getByRole('heading', { name: "Aarav's health record" })).toBeVisible();
  await expect(page.getByText('A clearer picture starts with a report')).toBeVisible();
  await page.route('**/api/household', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask Labwise' })).toBeDisabled();
  await page.unroute('**/api/household');
  await page.getByRole('button', { name: 'Retry loading' }).click();
  await expect(page.getByRole('heading', { name: "Aarav's health record" })).toBeVisible();
});
