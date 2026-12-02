const { test, expect } = require('@playwright/test');
const {
  enterBulkMode,
  gotoApp,
  openOverflowMenu,
  openTagManagerViaMenu,
  seedFolders,
  seedRawNotes,
  switchView,
} = require('./helpers');

const NEWER_BODY = 'Newer body saved in another tab';

const storedNote = (page, id) => page.evaluate((noteId) => window.ScratchpadDB.get(noteId), id);

// Writes straight to IndexedDB with no broadcast, so this tab's copy is stale
// the way a tab with unsaved edits is after another tab saves.
const changeBehindThisTab = (page, id, fields) =>
  page.evaluate(
    async ({ noteId, changes }) => {
      const stored = await window.ScratchpadDB.get(noteId);
      await window.ScratchpadDB.put({ ...stored, ...changes, updatedAt: stored.updatedAt + 10 });
    },
    { noteId: id, changes: fields },
  );

const saveBehindThisTab = (page, id) => changeBehindThisTab(page, id, { body: NEWER_BODY });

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

async function bulkThen(page, selector) {
  await enterBulkMode(page);
  await page.locator('#bulk-select-all').click();
  await page.locator(selector).click();
}

async function bulkTag(page) {
  await bulkThen(page, '#bulk-add-tag');
  await page.locator('#bulk-tag-input').fill('review');
  await page.locator('#bulk-apply-tag').click();
}

async function bulkMove(page) {
  await bulkThen(page, '#bulk-move-folder');
  await page.locator('#move-folder-list button', { hasText: 'Work' }).click();
}

async function renameTag(page) {
  await openTagManagerViaMenu(page);
  await page.locator('#tag-manager-list .tag-rename-input').fill('new-tag');
  await page.locator('#tag-manager-list button', { hasText: 'Rename' }).click();
}

async function deleteTag(page) {
  await openTagManagerViaMenu(page);
  await page.locator('#tag-manager-list button', { hasText: 'Delete' }).click();
  await page.locator('#confirm-tag-delete').click();
}

async function deleteWorkFolder(page, choice) {
  await page.locator('#folder-switcher-btn').click();
  await page.locator('#folder-switcher-list [data-folder-id="f-work"] .folder-switcher-menu-btn').click();
  await page.locator('#folder-menu [data-action="delete"]').click();
  await page.locator(choice).click();
}

const BULK_ACTIONS = [
  { name: 'trash', run: (page) => bulkThen(page, '#bulk-move-trash'), done: (n) => n.deletedAt !== null },
  {
    name: 'restore',
    seed: { deletedAt: Date.now() - 60_000 },
    view: 'trash',
    run: (page) => bulkThen(page, '#bulk-restore'),
    done: (n) => n.deletedAt === null,
  },
  { name: 'archive', run: (page) => bulkThen(page, '#bulk-archive'), done: (n) => n.archivedAt !== null },
  {
    name: 'unarchive',
    seed: { archivedAt: 1_000 },
    view: 'archive',
    run: (page) => bulkThen(page, '#bulk-unarchive'),
    done: (n) => n.archivedAt === null,
  },
  { name: 'tag', run: bulkTag, done: (n) => n.tags.includes('review') },
  { name: 'move', run: bulkMove, done: (n) => n.folderId === 'f-work' },
  { name: 'tag rename', seed: { tags: ['old-tag'] }, run: renameTag, done: (n) => n.tags.includes('new-tag') },
  { name: 'tag delete', seed: { tags: ['doomed'] }, run: deleteTag, done: (n) => n.tags.length === 0 },
  {
    name: 'folder delete that keeps the notes',
    seed: { folderId: 'f-work' },
    run: (page) => deleteWorkFolder(page, '#folder-delete-keep'),
    done: (n) => n.folderId === null,
  },
  {
    name: 'folder delete that trashes the notes',
    seed: { folderId: 'f-work' },
    run: (page) => deleteWorkFolder(page, '#folder-delete-trash'),
    done: (n) => n.deletedAt !== null,
  },
];

const BULK_IDS = ['one', 'two'];

async function runBulkAction(page, action) {
  await seedFolders(page, [{ id: 'f-work', name: 'Work', sortOrder: 1 }]);
  await seedRawNotes(
    page,
    BULK_IDS.map((id) => ({ id, title: `Note ${id}`, body: 'Original body', ...action.seed })),
  );
  if (action.view) await switchView(page, action.view);
  for (const id of BULK_IDS) await saveBehindThisTab(page, id);
  await action.run(page);
  for (const id of BULK_IDS) {
    await expect.poll(async () => action.done(await storedNote(page, id))).toBe(true);
    expect((await storedNote(page, id)).body).toBe(NEWER_BODY);
  }
}

test.describe('each single-note action keeps a newer stored body', () => {
  for (const action of SINGLE_ACTIONS) {
    test(action.name, async ({ page }) => runSingleAction(page, action));
  }
});

test.describe('each bulk action keeps every newer stored body', () => {
  for (const action of BULK_ACTIONS) {
    test(action.name, async ({ page }) => runBulkAction(page, action));
  }
});

async function saveEdit(page, body) {
  await page.locator('#edit-btn').click();
  await page.locator('#note-editor').fill(body);
  await page.locator('#save-btn').click();
  await expect(page.locator('#save-btn')).toBeHidden();
}

async function restoreOldestRevision(page) {
  await openOverflowMenu(page);
  await page.locator('#history-btn').click();
  await page.locator('#history-list .history-row button', { hasText: 'Restore' }).last().click();
}

const revisionBodies = (page, id) =>
  page.evaluate(async (noteId) => (await window.ScratchpadDB.getRevisions(noteId)).map((r) => r.body), id);

// Another tab saves while the restore is writing its History snapshot.
const raceSaveAfterSnapshot = (page) =>
  page.evaluate(() => {
    const db = window.ScratchpadDB;
    const putRevision = db.putRevision;
    db.putRevision = async (revision) => {
      await putRevision(revision);
      const stored = await db.get('target');
      await db.put({ ...stored, body: 'Racing save', updatedAt: stored.updatedAt + 5 });
    };
  });

test.describe('restoring a revision', () => {
  test.beforeEach(async ({ page }) => {
    await seedRawNotes(page, [{ id: 'target', title: 'Target', body: 'Original body' }]);
    await saveEdit(page, 'Edited body');
  });

  test('snapshots the stored body, not the stale copy', async ({ page }) => {
    await saveBehindThisTab(page, 'target');
    await restoreOldestRevision(page);
    await expect(page.locator('#note-rendered')).toContainText('Original body');
    expect(await revisionBodies(page, 'target')).toContain(NEWER_BODY);
  });

  test('writes nothing when another save lands first', async ({ page }) => {
    await raceSaveAfterSnapshot(page);
    await restoreOldestRevision(page);
    await expect(page.locator('#toast-region')).toContainText('changed');
    expect((await storedNote(page, 'target')).body).toBe('Racing save');
  });
});

test.describe('patches keep what each tab meant', () => {
  test.beforeEach(({ page }) => seedRawNotes(page, [{ id: 'target', title: 'Target', body: 'Original body' }]));

  test('pin sets what the button showed, even if another tab pinned first', async ({ page }) => {
    await changeBehindThisTab(page, 'target', { pinned: true });
    await fromOverflow(page, '#pin-toggle');
    await expect(page.locator('#toast-region')).toContainText('Pinned.');
    expect((await storedNote(page, 'target')).pinned).toBe(true);
  });

  test('tags added in two tabs both survive', async ({ page }) => {
    await changeBehindThisTab(page, 'target', { tags: ['from-other-tab'] });
    await addTag(page);
    await expect.poll(async () => (await storedNote(page, 'target')).tags.sort()).toEqual(['from-other-tab', 'later']);
  });
});

test.describe('patches and notes this tab is behind on', () => {
  test.beforeEach(({ page }) => seedRawNotes(page, [{ id: 'target', title: 'Target', body: 'Original body' }]));

  test('an action on a note deleted elsewhere does not recreate it', async ({ page }) => {
    await page.evaluate(() => window.ScratchpadDB.remove('target'));
    await fromOverflow(page, '#pin-toggle');
    await expect(page.locator('#toast-region')).toContainText('deleted in another tab');
    expect(await storedNote(page, 'target')).toBeUndefined();
    await expect(page.locator('.note-row[data-id="target"]')).toHaveCount(0);
  });

  test('unsaved edits stay open, and Save asks after this tab pins', async ({ page }) => {
    await page.locator('#edit-btn').click();
    await page.locator('#note-editor').fill('Unsaved edit in this tab');
    await saveBehindThisTab(page, 'target');
    await fromOverflow(page, '#pin-toggle');
    await expect.poll(async () => (await storedNote(page, 'target')).pinned).toBe(true);
    await expect(page.locator('#note-editor')).toHaveValue('Unsaved edit in this tab');
    await page.locator('#save-btn').click();
    await expect(page.locator('#save-conflict-dialog')).toBeVisible();
  });
});
