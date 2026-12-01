// @ts-check
const { test, expect } = require('@playwright/test');
const { createAndSaveNote, gotoApp } = require('./helpers');

const NOTICE = "Safari can clear this site's data after 7 days without a visit.";

const SAFARI = {
  Mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  iPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
};

const OTHER_BROWSERS = {
  'Chrome on a Mac':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
  'Chrome on an iPhone':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.0.0 Mobile/15E148 Safari/604.1',
  Firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0',
};

// playwright.config.js marks the notice as shown for every other spec.
test.use({ storageState: { cookies: [], origins: [] } });

const notices = (page) => page.locator('#toast-region .toast', { hasText: NOTICE });

for (const [device, userAgent] of Object.entries(SAFARI)) {
  test.describe(`Safari on ${device}`, () => {
    test.use({ userAgent });

    test('the first save says what Safari can clear, once', async ({ page }) => {
      await gotoApp(page);
      await createAndSaveNote(page, 'First', 'Worth keeping.');
      await expect(notices(page)).toHaveCount(1);
      await expect(notices(page)).toContainText('export first, then import the backup in the installed app.');
      await notices(page).getByRole('button', { name: 'Dismiss' }).click();
      await expect(notices(page)).toHaveCount(0);
      await page.reload();
      await createAndSaveNote(page, 'Second', 'Also worth keeping.');
      await expect(notices(page)).toHaveCount(0);
    });
  });
}

test.describe('Safari as an installed app', () => {
  test.use({ userAgent: SAFARI.Mac });

  test('shows no notice, since its storage has no 7-day cap', async ({ page }) => {
    await page.addInitScript(() => {
      const real = window.matchMedia.bind(window);
      const standalone = { matches: true, media: '(display-mode: standalone)', addEventListener() {} };
      window.matchMedia = (query) => (query === standalone.media ? /** @type {any} */ (standalone) : real(query));
    });
    await gotoApp(page);
    await createAndSaveNote(page, 'First', 'Worth keeping.');
    await expect(notices(page)).toHaveCount(0);
  });
});

for (const [browser, userAgent] of Object.entries(OTHER_BROWSERS)) {
  test.describe(browser, () => {
    test.use({ userAgent });

    test('shows no Safari notice', async ({ page }) => {
      await gotoApp(page);
      await createAndSaveNote(page, 'First', 'Worth keeping.');
      await expect(page.locator('#note-rendered')).toContainText('Worth keeping.');
      await expect(notices(page)).toHaveCount(0);
    });
  });
}
