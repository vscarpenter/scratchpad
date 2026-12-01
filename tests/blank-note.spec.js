// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes } = require('./helpers');

const storedIds = (page) =>
  page.evaluate(async () => (await window.ScratchpadDB.getAll()).map((note) => note.id).sort());
const rows = (page) => page.locator('.note-row');
const openKept = (page) => page.locator('.note-row[data-id="kept"] .note-row-open').click();

async function newNote(page) {
  await page.locator('#new-note').click();
  await expect(page.locator('#note-editor')).toBeFocused();
  await expect(rows(page)).toHaveCount(2);
}

test.beforeEach(async ({ page }) => {
  await seedRawNotes(page, [{ id: 'kept', title: 'Kept note', body: 'Already here.' }]);
});

test('a blank new note goes away when another note is opened', async ({ page }) => {
  await newNote(page);
  await openKept(page);
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(() => storedIds(page)).toEqual(['kept']);
});

test('a blank new note goes away when the next new note replaces it', async ({ page }) => {
  await newNote(page);
  await page.locator('#new-note').click();
  await expect(page.locator('#note-editor')).toBeFocused();
  await expect(rows(page)).toHaveCount(2);
  await expect.poll(async () => (await storedIds(page)).length).toBe(2);
});

test('a new note goes away when its discarded typing leaves it blank', async ({ page }) => {
  await newNote(page);
  await page.locator('#note-editor').fill('Second thoughts.');
  await openKept(page);
  await page.locator('#confirm-discard').click();
  await expect(rows(page)).toHaveCount(1);
  await expect.poll(() => storedIds(page)).toEqual(['kept']);
});

test('a blank new note stays while it is still open', async ({ page }) => {
  await newNote(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#note-editor')).toBeHidden();
  await expect(rows(page)).toHaveCount(2);
  expect(await storedIds(page)).toHaveLength(2);
});

test('a saved new note stays after it is left', async ({ page }) => {
  await newNote(page);
  await page.locator('#note-editor').fill('Worth keeping.');
  await page.locator('#save-btn').click();
  await expect(page.locator('#save-btn')).toBeHidden();
  await openKept(page);
  await expect(rows(page)).toHaveCount(2);
  expect(await storedIds(page)).toHaveLength(2);
});
