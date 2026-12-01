// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes } = require('./helpers');

const DATABASE_ERROR = 'could not open its local database';

// Makes one ScratchpadDB method reject from the moment db.js defines it, so
// the failure hits startup itself.
async function failOnNextLoad(page, method) {
  await page.addInitScript((name) => {
    let db;
    Object.defineProperty(window, 'ScratchpadDB', {
      configurable: true,
      get: () => db,
      set: (value) => {
        db = { ...value, [name]: () => Promise.reject(new Error('Injected ' + name + ' failure')) };
      },
    });
  }, method);
  await page.reload();
}

const FORTY_DAYS = 40 * 24 * 60 * 60 * 1000;

// Written after seeding, because every load empties Trash of old notes.
const putExpiredTrash = (page) =>
  page.evaluate(async (deletedAt) => {
    const kept = await window.ScratchpadDB.get('kept');
    await window.ScratchpadDB.put({ ...kept, id: 'old-trash', title: 'Old trash', deletedAt });
  }, Date.now() - FORTY_DAYS);

const STEPS = [
  { name: 'emptying expired Trash', method: 'deleteNoteEverywhere' },
  { name: 'pruning expired shares', method: 'pruneExpiredShares' },
  { name: 'reading shared notes', method: 'getAllShares' },
];

test.describe('a failed housekeeping step leaves the notes on screen', () => {
  for (const step of STEPS) {
    test(step.name, async ({ page }) => {
      await seedRawNotes(page, [{ id: 'kept', title: 'Kept note', body: 'Still here.' }]);
      await putExpiredTrash(page);
      await failOnNextLoad(page, step.method);
      await expect(page.locator('.note-row[data-id="kept"]')).toBeVisible();
      await expect(page.locator('#toast-region')).not.toContainText(DATABASE_ERROR);
    });
  }
});

test('expired Trash leaves memory as well as the database', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'kept', title: 'Kept note', body: 'Still here.' }]);
  await putExpiredTrash(page);
  await page.reload();
  await page.locator('#view-menu-btn').click();
  await page.locator('#trash-view').click();
  await expect(page.locator('.note-row')).toHaveCount(0);
  expect(await page.evaluate(() => window.ScratchpadDB.get('old-trash'))).toBeUndefined();
});

test('a connection the browser closes reopens on the next read', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'kept', title: 'Kept note', body: 'Still here.' }]);
  const titles = await page.evaluate(async () => {
    const store = await window.ScratchpadDB.tx('notes', 'readonly');
    const db = store.transaction.db;
    // What the browser does when it drops a connection, such as after a
    // storage failure: the connection closes and a close event fires.
    db.close();
    db.dispatchEvent(new Event('close'));
    return (await window.ScratchpadDB.getAll()).map((note) => note.title);
  });
  expect(titles).toEqual(['Kept note']);
});
