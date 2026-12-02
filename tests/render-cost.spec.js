// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes } = require('./helpers');

// The costly parts of a render at scale (roadmap Phase 3), counted rather
// than timed, so they can't flake. Timings live in scripts/bench-scale.mjs.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__counts = { searches: 0, dates: 0, noteReads: 0 };
    let search;
    // app.js keeps its own reference to the module, so wrap it as it's defined.
    Object.defineProperty(window, 'ScratchpadSearch', {
      configurable: true,
      get: () => search,
      set(api) {
        search = {
          ...api,
          searchNotes: (...args) => {
            window.__counts.searches += 1;
            return api.searchNotes(...args);
          },
        };
      },
    });
    let db;
    Object.defineProperty(window, 'ScratchpadDB', {
      configurable: true,
      get: () => db,
      set(api) {
        db = {
          ...api,
          getAll: (...args) => {
            window.__counts.noteReads += 1;
            return api.getAll(...args);
          },
        };
      },
    });
    const toLocaleDateString = Date.prototype.toLocaleDateString;
    Date.prototype.toLocaleDateString = function (...args) {
      window.__counts.dates += 1;
      return toLocaleDateString.apply(this, args);
    };
  });
});

async function seed(page, notes) {
  await seedRawNotes(page, notes);
  await page.evaluate(() => {
    window.__counts = { searches: 0, dates: 0, noteReads: 0 };
  });
}

const counts = (page) => page.evaluate(() => window.__counts);
const PAIR = [
  { id: 'alpha', title: 'Alpha', body: 'Meeting notes.' },
  { id: 'beta', title: 'Beta', body: 'Budget review.' },
];

test('a render with an empty search box runs no search', async ({ page }) => {
  await seed(page, PAIR);
  // Beta, the newest, opened on load, so opening Alpha renders again.
  await page.locator('.note-row[data-id="alpha"] .note-row-open').click();
  await expect(page.locator('#note-title-display')).toHaveText('Alpha');
  expect((await counts(page)).searches).toBe(0);
});

test('a search keystroke searches the notes once', async ({ page }) => {
  await seed(page, PAIR);
  await page.locator('#search').fill('budget');
  await expect(page.locator('.note-row.is-search-result')).toHaveCount(1);
  expect((await counts(page)).searches).toBe(1);
});

// Each toLocaleDateString call builds a formatter, and older rows show a date.
test('a list render builds no date formatter per row', async ({ page }) => {
  const lastYear = Date.now() - 400 * 24 * 60 * 60 * 1000;
  const old = Array.from({ length: 40 }, (_, i) => {
    const at = lastYear - i * 60_000;
    return { id: `old-${i}`, title: `Old ${i}`, body: 'From last year.', createdAt: at, updatedAt: at };
  });
  await seed(page, [...old, { id: 'fresh', title: 'Fresh', body: 'Today.' }]);
  await page.locator('.note-row[data-id="old-0"] .note-row-open').click();
  await expect(page.locator('#note-title-display')).toHaveText('Old 0');
  expect((await counts(page)).dates).toBeLessThan(10);
});

// Startup read every note twice: once to empty expired Trash, once to load.
test('startup reads every note once', async ({ page }) => {
  await seed(page, PAIR);
  await page.reload();
  await expect(page.locator('.note-row')).toHaveCount(2);
  expect((await counts(page)).noteReads).toBe(1);
});
