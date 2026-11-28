import { expect, test } from '@playwright/test';
const backend = `http://localhost:${process.env.LABWISE_TEST_API_PORT ?? '8787'}`;

test.beforeEach(async ({ request }) => {
  const household = await (await request.get(`${backend}/api/household`)).json();
  await request.post(`${backend}/api/household/active-member`, { data: { memberId: 'm-rajesh', revision: household.revision } });
});

test('source viewer labels generated demo provenance, previews and downloads real PDF bytes with URL cleanup', async ({ page }) => {
  await page.addInitScript(() => {
    const original = URL.revokeObjectURL.bind(URL);
    Object.assign(window, { revokedSources: [] });
    URL.revokeObjectURL = (url) => { (window as any).revokedSources.push(url); original(url); };
  });
  await page.goto('/#reports/rajesh-sharma-demo');
  await page.getByRole('button', { name: 'View demo source · 1 page' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('not a lab-issued report');
  await expect(dialog.getByTitle('Fictional demo source PDF')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Open full PDF', exact: true })).toHaveAttribute('rel', 'noopener noreferrer');
  const download = page.waitForEvent('download');
  await dialog.getByRole('link', { name: 'Download demo source', exact: true }).click();
  const stream = await (await download).createReadStream();
  const chunks: Buffer[] = []; for await (const chunk of stream!) chunks.push(chunk);
  expect(Buffer.concat(chunks).subarray(0,5).toString()).toBe('%PDF-');
  await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).revokedSources.length)).toBe(1);
});

test('missing/failed source shows a recoverable error, while processing examples never claim a source', async ({ page }) => {
  await page.route('**/api/members/m-rajesh/reports/rajesh-sharma-demo/source', (route) => route.fulfill({ status: 404, json: { error: 'SOURCE_NOT_AVAILABLE', message: 'Demo source unavailable' } }));
  await page.goto('/#reports/rajesh-sharma-demo');
  await page.getByRole('button', { name: 'View demo source · 1 page' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Demo source unavailable');
  await page.unroute('**/api/members/m-rajesh/reports/rajesh-sharma-demo/source');
  await page.getByRole('button', { name: 'Retry source', exact: true }).click();
  await expect(page.getByTitle('Fictional demo source PDF')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.goto('/#reports/rajesh-processing-demo');
  await expect(page.getByText('No source document supplied', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View demo source · 1 page' })).toHaveCount(0);
});
