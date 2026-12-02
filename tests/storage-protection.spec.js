const { test, expect } = require('@playwright/test');
const { createAndSaveNote, gotoApp, openSettings } = require('./helpers');

async function stubStorage(page, { persisted, granted }) {
  await page.addInitScript(
    ({ initial, result }) => {
      const storage = {
        estimate: async () => ({ usage: 1024, quota: 1024 * 1024 }),
        persisted: async () => initial,
        persist: async () => result,
      };
      Object.defineProperty(navigator, 'storage', { configurable: true, value: storage });
    },
    { initial: persisted, result: granted },
  );
}

test.describe('persistent storage protection', () => {
  test('requests protection from a user action and reports the granted state', async ({ page }) => {
    await stubStorage(page, { persisted: false, granted: true });
    await gotoApp(page);

    await openSettings(page);
    await expect(page.locator('#diagnostic-storage-protection')).toHaveText('Best effort');
    await page.locator('#protect-storage-btn').click();

    await expect(page.locator('#diagnostic-storage-protection')).toHaveText('Persistent');
    await expect(page.locator('#protect-storage-btn')).toBeHidden();
    await expect(page.locator('#toast-region')).toContainText('Local data protection is on.');
  });

  test('keeps backup guidance visible when the browser declines persistence', async ({ page }) => {
    await stubStorage(page, { persisted: false, granted: false });
    await gotoApp(page);

    await openSettings(page);
    await page.locator('#protect-storage-btn').click();

    await expect(page.locator('#diagnostic-storage-protection')).toHaveText('Best effort');
    await expect(page.locator('#protect-storage-btn')).toBeVisible();
    await expect(page.locator('#toast-region')).toContainText('Keep exporting backups');
  });

  test('reports unavailable without blocking the app', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined });
    });
    await gotoApp(page);

    await openSettings(page);
    await expect(page.locator('#diagnostic-storage-protection')).toHaveText('Unavailable');
    await expect(page.locator('#protect-storage-btn')).toBeHidden();
  });
});

// Counts persist() calls in window.__persistCalls. The count starts over on
// each load; whether to ask again has to survive the reload.
async function stubCountingStorage(page, { persisted }) {
  await page.addInitScript((initial) => {
    const counted = /** @type {any} */ (window);
    counted.__persistCalls = 0;
    const storage = {
      estimate: async () => ({ usage: 1024, quota: 1024 * 1024 }),
      persisted: async () => initial,
      persist: async () => {
        counted.__persistCalls += 1;
        return false;
      },
    };
    Object.defineProperty(navigator, 'storage', { configurable: true, value: storage });
  }, persisted);
}

const persistCalls = (page) => page.evaluate(() => /** @type {any} */ (window).__persistCalls);

test.describe('asking to keep storage after the first save', () => {
  test('the first save asks once, and later saves never ask again', async ({ page }) => {
    await stubCountingStorage(page, { persisted: false });
    await gotoApp(page);
    expect(await persistCalls(page)).toBe(0);
    await createAndSaveNote(page, 'First', 'Worth keeping.');
    await expect.poll(() => persistCalls(page)).toBe(1);
    await createAndSaveNote(page, 'Second', 'Also worth keeping.');
    await page.reload();
    await createAndSaveNote(page, 'Third', 'Still worth keeping.');
    // A request would follow the save at once, so a short wait proves there's none.
    await page.waitForTimeout(300);
    expect(await persistCalls(page)).toBe(0);
  });

  test('storage that is already persistent is never asked about', async ({ page }) => {
    await stubCountingStorage(page, { persisted: true });
    await gotoApp(page);
    await createAndSaveNote(page, 'First', 'Worth keeping.');
    await page.waitForTimeout(300);
    expect(await persistCalls(page)).toBe(0);
  });
});
