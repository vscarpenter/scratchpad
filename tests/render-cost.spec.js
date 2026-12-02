// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes } = require('./helpers');

// Searching every note costs the most in a render at scale (roadmap 3.1 and
// 3.2), so these count how often a render does it. Timings live in
// scripts/bench-scale.mjs; a count can't flake.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let search;
    // app.js keeps its own reference to the module, so wrap it as it's defined.
    Object.defineProperty(window, 'ScratchpadSearch', {
      configurable: true,
      get: () => search,
      set(api) {
        window.__searches = 0;
        search = {
          ...api,
          searchNotes: (...args) => {
            window.__searches += 1;
            return api.searchNotes(...args);
          },
        };
      },
    });
  });
  await seedRawNotes(page, [
    { id: 'alpha', title: 'Alpha', body: 'Meeting notes.' },
    { id: 'beta', title: 'Beta', body: 'Budget review.' },
  ]);
  await page.evaluate(() => {
    window.__searches = 0;
  });
});

const searches = (page) => page.evaluate(() => window.__searches);

test('a render with an empty search box runs no search', async ({ page }) => {
  // Beta, the newest, opened on load, so opening Alpha renders again.
  await page.locator('.note-row[data-id="alpha"] .note-row-open').click();
  await expect(page.locator('#note-title-display')).toHaveText('Alpha');
  expect(await searches(page)).toBe(0);
});

test('a search keystroke searches the notes once', async ({ page }) => {
  await page.locator('#search').fill('budget');
  await expect(page.locator('.note-row.is-search-result')).toHaveCount(1);
  expect(await searches(page)).toBe(1);
});
