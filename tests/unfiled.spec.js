// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes, seedFolders, openListMenu } = require('./helpers');

// Notes outside any folder are "Unfiled"; "Notes" names the list of all notes.
test.beforeEach(async ({ page }) => {
  await seedRawNotes(page, [
    { id: 'loose', title: 'Loose note', body: 'Not in a folder.' },
    { id: 'filed', title: 'Filed note', body: 'In Work.', folderId: 'work' },
  ]);
  await seedFolders(page, [{ id: 'work', name: 'Work' }]);
});

test('unfiled notes say Unfiled wherever their folder is named', async ({ page }) => {
  await page.locator('.note-row[data-id="loose"] .note-row-open').click();
  await expect(page.locator('#note-breadcrumb').getByRole('button', { name: 'Unfiled', exact: true })).toBeVisible();

  await page.locator('#overflow-btn').click();
  await page.locator('#move-note-overflow').click();
  await expect(page.locator('#move-folder-list button', { hasText: 'Unfiled' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.locator('#folder-switcher-btn').click();
  const bucket = page.locator('#folder-switcher-list .folder-switcher-row[data-folder-id="__notes__"]');
  await expect(bucket).toContainText('Unfiled');
  await bucket.locator('.folder-switcher-option').click();
  await expect(page.locator('#folder-switcher-label')).toHaveText('Unfiled');
  await expect(page.locator('.folder-scope-meta')).toHaveText('1 unfiled note');
});

test('folder:notes and folder:unfiled both find unfiled notes', async ({ page }) => {
  for (const query of ['folder:notes', 'folder:unfiled']) {
    await page.locator('#search').fill(query);
    await expect(page.locator('.note-row[data-id="loose"]')).toBeVisible();
    await expect(page.locator('.note-row[data-id="filed"]')).toHaveCount(0);
  }
});

test('a new folder cannot be named Unfiled', async ({ page }) => {
  await openListMenu(page);
  await page.locator('#new-folder-menu-btn').click();
  await page.locator('#folder-name-input').fill('unfiled');
  await page.locator('#folder-dialog-save').click();
  await expect(page.locator('#folder-name-error')).toHaveText('"Unfiled" is reserved for notes outside any folder.');
});

test('a folder someone already named Unfiled keeps its notes', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'kept', title: 'Kept note', body: 'Mine.', folderId: 'mine' }]);
  await seedFolders(page, [{ id: 'mine', name: 'Unfiled' }]);
  await page.locator('#folder-switcher-btn').click();
  await expect(page.locator('#folder-switcher-list .folder-switcher-row[data-folder-id="mine"]')).toContainText(
    'Unfiled',
  );
  const stored = await page.evaluate(async () => (await window.ScratchpadDB.get('kept')).folderId);
  expect(stored).toBe('mine');
});
