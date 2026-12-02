// @ts-check
const { test, expect, devices } = require('@playwright/test');
const { seedRawNotes } = require('./helpers');

// 375px is the narrowest common phone width and the one that clipped the pill.
test.use({ ...devices['iPhone 13'], viewport: { width: 375, height: 812 } });

const LONG_BODY = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of a long note.`).join('\n\n');

// One row that scrolls sideways, so the field starts a row higher and a chip
// past the edge is a swipe away rather than clipped out of reach.
/** @param {import('@playwright/test').Locator} toolbar */
function chipTops(toolbar) {
  return toolbar
    .locator('.fmt-chip')
    .evaluateAll((chips) => chips.map((chip) => Math.round(chip.getBoundingClientRect().top)));
}

/** @param {import('@playwright/test').Locator} toolbar @param {number} width */
async function expectEveryChipReachable(toolbar, width) {
  for (const chip of await toolbar.locator('.fmt-chip').all()) {
    await chip.scrollIntoViewIfNeeded();
    const box = await chip.boundingBox();
    const row = await toolbar.boundingBox();
    if (!box || !row) throw new Error('chip or toolbar has no box');
    expect(box.x, 'chip starts inside the row').toBeGreaterThanOrEqual(Math.max(0, row.x) - 0.5);
    expect(box.x + box.width, 'chip ends inside the row').toBeLessThanOrEqual(Math.min(width, row.x + row.width) + 0.5);
  }
}

test.describe('formatting toolbar on a phone', () => {
  test('is one scrolling row that sits above the field', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'long-a', title: 'Long note', body: LONG_BODY }]);
    await page.locator('[data-id="long-a"]').click();
    await page.locator('#edit-btn').click();

    const toolbar = page.locator('#editor-format');
    await expect(toolbar).toBeVisible();
    const width = page.viewportSize()?.width ?? 0;
    expect(new Set(await chipTops(toolbar)).size, 'chips share one row').toBe(1);
    await expectEveryChipReachable(toolbar, width);
    const pageScrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(pageScrolls, 'the page itself never scrolls sideways').toBe(false);

    const pill = await toolbar.boundingBox();
    const field = await page.locator('#note-editor').boundingBox();
    if (!pill || !field) throw new Error('toolbar or field has no box');
    expect(pill.y + pill.height, 'toolbar bottom sits above the field').toBeLessThanOrEqual(field.y + 0.5);
  });
});
