import { expect, test } from '@playwright/test';

// Keep the original voice regression independent of the new default family screen.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!location.hash) history.replaceState(null, '', '#voice-demo'); }); });

for (const width of [320, 390, 540, 768, 1440, 1920]) {
  test(`${width}px: centered app frame on desktop, edge-to-edge on phones`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Rajesh Sharma/ })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => {
      const app = document.querySelector('.app')!.getBoundingClientRect();
      const shell = document.querySelector('.page-shell')!.getBoundingClientRect();
      const chips = [...document.querySelectorAll('.chip')].map((chip) => chip.getBoundingClientRect());
      const shellElement = document.querySelector('.page-shell')!;
      return {
        appWidth: app.width, left: shell.left, right: window.innerWidth - shell.right,
        width: shell.width, top: shell.top, bottom: window.innerHeight - shell.bottom,
        singleColumn: chips.every((chip) => Math.abs(chip.left - chips[0]!.left) < 1),
        overflow: shellElement.scrollWidth > shellElement.clientWidth,
      };
    });
    expect(layout.appWidth).toBe(width);
    expect(Math.abs(layout.left - layout.right)).toBeLessThan(1);
    expect(layout.width).toBe(width >= 600 ? 440 : width);
    expect(layout.top).toBe(width >= 600 ? 24 : 0);
    expect(layout.bottom).toBe(width >= 600 ? 24 : 0);
    expect(layout.singleColumn).toBe(true);
    expect(layout.overflow).toBe(false);
    // All four questions remain reachable in the app's own scroll surface.
    await page.locator('.chip').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.chip').last()).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeInViewport();
    const header = await page.locator('.header-bar').boundingBox();
    expect(Math.abs(header!.y - layout.top - (width >= 600 ? 1 : 0))).toBeLessThan(1);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    const bounds = (await modal.boundingBox())!;
    expect(bounds.width).toBeLessThanOrEqual(layout.width);
    expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThan(1);
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await page.locator('.page-shell').evaluate((element) => { element.scrollTop = 0; });
    if ([390, 1440].includes(width)) await page.screenshot({ path: testInfo.outputPath(`app-${width}.png`) });
  });
}

test('desktop answer scrolls below the sticky header and keeps biomarkers in one column', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByLabel('Language', { exact: true }).selectOption('english');
  await page.locator('.chip').first().click();
  await expect(page.getByRole('heading', { name: 'Live captions', exact: true })).toBeInViewport();
  const layout = await page.evaluate(() => {
    const header = document.querySelector('.header-bar')!.getBoundingClientRect();
    const panel = document.querySelector('.answer-panel')!.getBoundingClientRect();
    const markers = [...document.querySelectorAll('.marker-card')].map((marker) => marker.getBoundingClientRect());
    return { gap: panel.top - header.bottom, singleColumn: markers.every((marker) => Math.abs(marker.left - markers[0]!.left) < 1) };
  });
  expect(layout.gap).toBeCloseTo(16, 0);
  expect(layout.singleColumn).toBe(true);
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeInViewport();
});
