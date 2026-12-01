const { test, expect } = require('@playwright/test');
const { gotoApp, openOverflowMenu, seedFolders, seedRawNotes, switchView } = require('./helpers');

const NEWER_BODY = 'Newer body saved in another tab';

const storedNote = (page, id) => page.evaluate((noteId) => window.ScratchpadDB.get(noteId), id);

// Writes straight to IndexedDB with no broadcast, so this tab's copy is stale
// the way a tab with unsaved edits is after another tab saves.
const saveBehindThisTab = (page, id) =>
  page.evaluate(
    async ({ noteId, body }) => {
      const stored = await window.ScratchpadDB.get(noteId);
      await window.ScratchpadDB.put({ ...stored, body, updatedAt: stored.updatedAt + 10 });
    },
    { noteId: id, body: NEWER_BODY },
  );

async function fromOverflow(page, selector) {
  await openOverflowMenu(page);
  await page.locator(selector).click();
}

async function addTag(page) {
  await page.locator('#tag-add-empty').click();
  await page.locator('#tag-input').fill('later');
  await page.locator('#tag-input').press('Enter');
}

async function moveToWork(page) {
  await fromOverflow(page, '#move-note-overflow');
  await page.locator('#move-folder-list button', { hasText: 'Work' }).click();
}

async function moveToTrash(page) {
  await fromOverflow(page, '#delete-btn');
  await page.locator('#confirm-delete').click();
}

const SINGLE_ACTIONS = [
  { name: 'pin', run: (page) => fromOverflow(page, '#pin-toggle'), done: (n) => n.pinned },
  { name: 'archive', run: (page) => fromOverflow(page, '#archive-note-btn'), done: (n) => n.archivedAt !== null },
  {
    name: 'unarchive',
    seed: { archivedAt: 1_000 },
    view: 'archive',
    run: (page) => fromOverflow(page, '#unarchive-note-btn'),
    done: (n) => n.archivedAt === null,
  },
  { name: 'move to Trash', run: moveToTrash, done: (n) => n.deletedAt !== null },
  {
    name: 'restore from Trash',
    // Recent, because loading empties Trash of anything older than 30 days.
    seed: { deletedAt: Date.now() - 60_000 },
    view: 'trash',
    run: (page) => fromOverflow(page, '#restore-btn'),
    done: (n) => n.deletedAt === null,
  },
  { name: 'move to a folder', run: moveToWork, done: (n) => n.folderId === 'f-work' },
  { name: 'add a tag', run: addTag, done: (n) => n.tags.includes('later') },
  {
    name: 'remove a tag',
    seed: { tags: ['old'] },
    run: (page) => page.locator('#tag-pills').getByRole('button', { name: 'Remove tag old' }).click(),
    done: (n) => n.tags.length === 0,
  },
];

async function runSingleAction(page, action) {
  await seedFolders(page, [{ id: 'f-work', name: 'Work', sortOrder: 1 }]);
  await seedRawNotes(page, [{ id: 'target', title: 'Target', body: 'Original body', ...action.seed }]);
  if (action.view) await switchView(page, action.view);
  await page.locator('.note-row[data-id="target"]').getByRole('button', { name: 'Open Target' }).click();
  await saveBehindThisTab(page, 'target');
  await action.run(page);
  await expect.poll(async () => action.done(await storedNote(page, 'target'))).toBe(true);
  expect((await storedNote(page, 'target')).body).toBe(NEWER_BODY);
}

test.describe('metadata writes keep text saved in another tab', () => {
  test('pin keeps a body saved in another tab, and Save then asks', async ({ context, page }) => {
    await seedRawNotes(page, [{ id: 'shared', title: 'Shared', body: 'Original body' }]);
    const other = await context.newPage();
    await gotoApp(other);

    await page.locator('#edit-btn').click();
    await page.locator('#note-editor').fill('Unsaved edit in this tab');

    await other.locator('#edit-btn').click();
    await other.locator('#note-editor').fill('Paragraph saved in the other tab');
    await other.locator('#save-btn').click();
    await expect(other.locator('#save-btn')).toBeHidden();

    await openOverflowMenu(page);
    await page.locator('#pin-toggle').click();
    await expect.poll(async () => (await storedNote(page, 'shared')).pinned).toBe(true);

    expect((await storedNote(page, 'shared')).body).toBe('Paragraph saved in the other tab');
    await expect(page.locator('#note-editor')).toHaveValue('Unsaved edit in this tab');
    await page.locator('#save-btn').click();
    await expect(page.locator('#save-conflict-dialog')).toBeVisible();
  });
});

test.describe('each single-note action keeps a newer stored body', () => {
  for (const action of SINGLE_ACTIONS) {
    test(action.name, async ({ page }) => runSingleAction(page, action));
  }
});
