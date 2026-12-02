// @ts-check
const { test, expect } = require('@playwright/test');
const { gotoApp, seedRawNotes } = require('./helpers');

const storedIds = (page) =>
  page.evaluate(async () => (await window.ScratchpadDB.getAll()).map((note) => note.id).sort());
const rows = (page) => page.locator('.note-row');
const openKept = (page) => page.locator('.note-row[data-id="kept"] .note-row-open').click();
const freshId = (page) => page.locator('.note-row:not([data-id="kept"])').getAttribute('data-id');
const draftBody = (page, id) => page.evaluate(async (noteId) => (await window.ScratchpadDB.getDraft(noteId))?.body, id);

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

// Another tab's unsaved typing lives in the drafts store, so the note in this
// tab's memory still looks blank. Deleting it would take that draft along.
test('a new note another tab is writing in stays, with its draft', async ({ context, page }) => {
  await newNote(page);
  const id = await freshId(page);
  const other = await context.newPage();
  await gotoApp(other);
  await other.locator(`.note-row[data-id="${id}"] .note-row-open`).click();
  await other.locator('#edit-btn').click();
  await other.locator('#note-editor').fill('Words from the other tab.');
  await expect.poll(() => draftBody(other, id)).toBe('Words from the other tab.');

  await openKept(page);
  await expect(rows(page)).toHaveCount(2);
  expect(await draftBody(page, id)).toBe('Words from the other tab.');
  await expect(other.locator('#note-editor')).toHaveValue('Words from the other tab.');
});

// A save can reach storage before this tab hears about it.
test('a new note saved before this tab hears of it stays', async ({ page }) => {
  await newNote(page);
  const id = await freshId(page);
  await page.evaluate(async (noteId) => {
    const note = await window.ScratchpadDB.get(noteId);
    await window.ScratchpadDB.put({ ...note, body: 'Saved elsewhere.', updatedAt: note.updatedAt + 1 });
  }, id);

  await openKept(page);
  await expect(rows(page)).toHaveCount(2);
  const stored = await page.evaluate((noteId) => window.ScratchpadDB.get(noteId), id);
  expect(stored.body).toBe('Saved elsewhere.');
});
