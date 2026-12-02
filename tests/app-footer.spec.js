// @ts-check
const { test, expect } = require('@playwright/test');
const { gotoApp } = require('./helpers');

// The site links and version used to sit in a 40px strip under the shell on
// every screen, phone edit mode included. They live in the About dialog now.
test.describe('site links', () => {
  for (const width of [1280, 390]) {
    test(`the shell fills the window at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoApp(page);
      await expect(page.locator('.shell-foot')).toHaveCount(0);
      const gap = await page.evaluate(() => {
        const shell = /** @type {HTMLElement} */ (document.getElementById('app-shell'));
        return window.innerHeight - shell.getBoundingClientRect().bottom;
      });
      expect(Math.abs(gap)).toBeLessThanOrEqual(1);
      const scrolls = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);
      expect(scrolls, 'window must not scroll').toBe(false);
    });
  }

  test('About carries the site links, version, deploy date, and vinny.dev', async ({ page }) => {
    await gotoApp(page);
    await page.locator('#open-about').click();
    const meta = page.locator('#about-dialog .about-dialog-meta');
    for (const target of ['guide.html', 'about.html', 'privacy.html', 'terms.html']) {
      await expect(meta.locator(`a[href="${target}"]`)).toBeVisible();
    }
    await expect(meta.locator('#app-version')).toHaveText(/^\d+\.\d+\.\d+$/);
    await expect(meta.locator('#app-build-date')).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
    const site = meta.locator('a[href="https://vinny.dev"]');
    await expect(site).toHaveAttribute('target', '_blank');
    await expect(site).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
