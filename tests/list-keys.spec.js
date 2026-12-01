// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes, enterBulkMode } = require('./helpers');

// Seeded oldest first, so the list shows Note 1 through Note 5 from the top.
const NOTES = [5, 4, 3, 2, 1].map((n) => ({
  id: 'n' + n,
  title: 'Note ' + n,
  body: 'Body of note ' + n + '.',
  tags: n === 2 ? ['alpha'] : [],
}));

/** @param {import('@playwright/test').Page} page @param {string} id */
const openButton = (page, id) => page.locator(`.note-row[data-id="${id}"] .note-row-open`);

test.beforeEach(async ({ page }) => {
  await seedRawNotes(page, NOTES);
  await expect(page.locator('.note-row')).toHaveCount(5);
});

test('the list is one Tab stop', async ({ page }) => {
  await expect(page.locator('.note-row-open[tabindex="0"]')).toHaveCount(1);
  await expect(page.locator('.note-row-open[tabindex="-1"]')).toHaveCount(4);
  await expect(page.locator('.note-row-tag')).toHaveAttribute('tabindex', '-1');

  await page.locator('.note-row-open[tabindex="0"]').focus();
  await page.keyboard.press('Tab');
  const leftTheList = await page.evaluate(() => !document.activeElement?.closest('.note-row'));
  expect(leftTheList).toBe(true);
});

test('arrows and j/k move focus without opening a note', async ({ page }) => {
  const shown = await page.locator('#note-title-display').textContent();
  await openButton(page, 'n1').focus();

  await page.keyboard.press('ArrowDown');
  await expect(openButton(page, 'n2')).toBeFocused();
  await page.keyboard.press('j');
  await expect(openButton(page, 'n3')).toBeFocused();
  await page.keyboard.press('k');
  await expect(openButton(page, 'n2')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(openButton(page, 'n1')).toBeFocused();
  await page.keyboard.press('End');
  await expect(openButton(page, 'n5')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(openButton(page, 'n1')).toBeFocused();

  // The Tab stop follows the keys, so Tab returns to the last row you were on.
  await page.keyboard.press('j');
  await expect(openButton(page, 'n2')).toHaveAttribute('tabindex', '0');
  await expect(page.locator('#note-title-display')).toHaveText(shown || '');
});

test('focus stays on its row when opening the note re-renders the list', async ({ page }) => {
  await openButton(page, 'n3').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#note-title-display')).toHaveText('Note 3');
  await expect(openButton(page, 'n3')).toBeFocused();
  await page.keyboard.press('j');
  await expect(openButton(page, 'n4')).toBeFocused();
});

test('keys with a modifier are left alone', async ({ page }) => {
  await openButton(page, 'n1').focus();
  await page.keyboard.press('Alt+j');
  await expect(openButton(page, 'n1')).toBeFocused();
});

test('j and k type normally in the search box', async ({ page }) => {
  await page.locator('#search').fill('');
  await page.locator('#search').pressSequentially('jk');
  await expect(page.locator('#search')).toHaveValue('jk');
});

test('bulk mode moves between checkboxes', async ({ page }) => {
  await enterBulkMode(page);
  const boxes = page.locator('.note-row.is-bulk input[type="checkbox"]');
  await boxes.nth(0).focus();
  await page.keyboard.press('ArrowDown');
  await expect(boxes.nth(1)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(boxes.nth(1)).toBeChecked();
});
