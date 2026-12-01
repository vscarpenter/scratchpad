// @ts-check
const { test, expect } = require('@playwright/test');
const { gotoApp, seedRawNotes, openSettings, openBackupMenu } = require('./helpers');

test.describe('local diagnostics', () => {
  test('reports active, archived, trash, revision, draft, and storage health', async ({ page }) => {
    const deletedAt = Date.now() - 1000;
    await seedRawNotes(page, [
      { id: 'diag-active-a', title: 'Active A', body: 'Body A.' },
      { id: 'diag-active-b', title: 'Active B', body: 'Body B.' },
      { id: 'diag-archive', title: 'Archived', body: 'Archive body.', archivedAt: Date.now() },
      { id: 'diag-trash', title: 'Trashed', body: 'Trash body.', deletedAt },
    ]);
    await page.evaluate(async () => {
      await window.ScratchpadDB.putRevision({
        id: 'diag-rev',
        noteId: 'diag-active-a',
        title: 'Active A old',
        body: 'Old body.',
        tags: [],
        pinned: false,
        createdAt: Date.now() - 10000,
        updatedAt: Date.now() - 9000,
        savedAt: Date.now() - 8000,
        deletedAt: null,
      });
      await window.ScratchpadDB.putDraft({
        noteId: 'diag-active-b',
        title: 'Active B draft',
        body: 'Draft body.',
        updatedAt: Date.now(),
      });
    });

    await openSettings(page);
    await expect(page.locator('#diagnostic-active-notes')).toHaveText('2');
    await expect(page.locator('#diagnostic-archived-notes')).toHaveText('1');
    await expect(page.locator('#diagnostic-trashed-notes')).toHaveText('1');
    await expect(page.locator('#diagnostic-revisions')).toHaveText('1');
    await expect(page.locator('#diagnostic-drafts')).toHaveText('1');
    await expect(page.locator('#diagnostic-storage')).not.toHaveText('Checking...');
    await expect(page.locator('#diagnostic-last-backup')).not.toHaveText('Checking...');
  });
});

test('the backup menu counts notes the way Settings does', async ({ page }) => {
  await seedRawNotes(page, [
    { id: 'count-a', title: 'A', body: 'A.' },
    { id: 'count-b', title: 'B', body: 'B.' },
    { id: 'count-archived', title: 'Archived', body: 'C.', archivedAt: Date.now() },
  ]);
  await openBackupMenu(page);
  await expect(page.locator('#backup-menu-meta')).toContainText('2 notes · 1 archived');
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(page.locator('#diagnostic-active-notes')).toHaveText('2');
  await expect(page.locator('#diagnostic-archived-notes')).toHaveText('1');
});

test.describe('Your data panel', () => {
  test('shows stat cards and dotted status rows', async ({ page }) => {
    await gotoApp(page);
    await openSettings(page);
    await expect(page.locator('#diagnostics-title')).toHaveText('Your data');
    await expect(page.locator('.data-stats > div')).toHaveCount(3);
    const rows = page.locator('.data-status-row');
    await expect(rows).toHaveCount(4);
    for (let i = 0; i < 4; i += 1) {
      // The exact state varies by browser capability; every row must still
      // resolve to a known dot state once diagnostics settle.
      await expect(rows.nth(i)).toHaveAttribute('data-state', /^(ok|warn|muted)$/);
    }
  });
});
