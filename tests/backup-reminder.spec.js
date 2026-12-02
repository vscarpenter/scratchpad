// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes, seedNotes, openBackupMenu, openSettings } = require('./helpers');

const DAY_MS = 24 * 60 * 60 * 1000;
// A save moves a note's updatedAt past its createdAt; seeded notes arrive untouched.
const WRITTEN = { createdAt: Date.now() - 60_000, updatedAt: Date.now() - 1_000 };

async function setLastBackup(page, msAgo) {
  await page.evaluate((ago) => {
    if (ago == null) localStorage.removeItem('scratchpad:lastBackupAt');
    else localStorage.setItem('scratchpad:lastBackupAt', String(Date.now() - ago));
  }, msAgo);
  await page.reload();
  await expect(page.locator('#app-shell')).toBeVisible();
}

test.describe('backup status chip', () => {
  test('shows the missing state when no backup was ever recorded', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'backup-note', title: 'Important local note', body: 'Needs backup.', ...WRITTEN }]);
    await setLastBackup(page, null);

    const chip = page.locator('#backup-chip');
    await expect(chip).toHaveAttribute('data-backup-state', 'missing');
    await expect(page.locator('#backup-chip-label')).toHaveText('Never backed up');
  });

  test('stays neutral until a note has been written in', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'tour', title: 'Welcome', body: 'Seeded and untouched.' }]);
    await setLastBackup(page, null);
    const chip = page.locator('#backup-chip');
    await expect(chip).toHaveAttribute('data-backup-state', 'fresh');
    await expect(page.locator('#backup-chip-label')).toHaveText('No backup yet');
    await expect(page.locator('#backup-export-now')).toBeHidden();

    await page.locator('.note-row[data-id="tour"] .note-row-open').click();
    await page.locator('#edit-btn').click();
    await page.locator('#note-editor').fill('Now with my own words.');
    await page.locator('#save-btn').click();
    await expect(chip).toHaveAttribute('data-backup-state', 'missing');
  });

  test('Export now downloads a backup and leaves focus on the chip', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'mine', title: 'Mine', body: 'My words.', ...WRITTEN }]);
    await setLastBackup(page, null);
    const button = page.locator('#backup-export-now');
    await expect(button).toHaveText('Export now');
    await button.focus();
    const download = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    expect((await download).suggestedFilename()).toMatch(/^scratchpad-.+\.json$/);
    await expect(page.locator('#backup-chip')).toHaveAttribute('data-backup-state', 'healthy');
    await expect(button).toBeHidden();
    await expect(page.locator('#backup-chip')).toBeFocused();
  });

  test('Settings exports a backup from the Last backup row', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'mine', title: 'Mine', body: 'My words.', ...WRITTEN }]);
    await setLastBackup(page, null);
    await openSettings(page);
    const status = page.locator('#diagnostic-last-backup');
    await expect(status).toHaveText('No backup recorded');
    const download = page.waitForEvent('download');
    await page.locator('.data-status-row', { has: status }).getByRole('button', { name: 'Export backup' }).click();
    await download;
    await expect(status).toContainText('Last backup');
  });

  test('on a phone the chip sits below the last note, not over it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await seedNotes(page, 12);
    const edges = await page.evaluate(() => {
      const list = /** @type {HTMLElement} */ (document.querySelector('.note-list'));
      list.scrollTop = list.scrollHeight;
      const rows = list.querySelectorAll('.note-row');
      const foot = /** @type {HTMLElement} */ (document.querySelector('.sidebar-foot'));
      return { row: rows[rows.length - 1].getBoundingClientRect().bottom, foot: foot.getBoundingClientRect().top };
    });
    expect(edges.row).toBeLessThanOrEqual(edges.foot);
  });

  test('shows healthy and aging states from the stored backup time', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'aging-note', title: 'Aging note', body: 'Body.' }]);

    await setLastBackup(page, 3 * DAY_MS);
    const chip = page.locator('#backup-chip');
    await expect(chip).toHaveAttribute('data-backup-state', 'healthy');
    await expect(chip).toContainText('Backed up 3 days ago');

    await setLastBackup(page, 12 * DAY_MS);
    await expect(chip).toHaveAttribute('data-backup-state', 'aging');
    await expect(chip).toContainText('Last backup 12 days ago');
  });

  test('exporting from the chip menu records the backup and updates the chip immediately', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'backup-export-note', title: 'Export me', body: 'Backup body.', ...WRITTEN }]);
    await setLastBackup(page, null);
    await expect(page.locator('#backup-chip')).toHaveAttribute('data-backup-state', 'missing');

    await openBackupMenu(page);
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#export-btn').click();
    await downloadPromise;

    const lastBackupAt = await page.evaluate(() => Number(localStorage.getItem('scratchpad:lastBackupAt')));
    expect(lastBackupAt).toBeGreaterThan(Date.now() - 60_000);

    // No reload: the chip re-renders right after the export succeeds.
    await expect(page.locator('#backup-chip')).toHaveAttribute('data-backup-state', 'healthy');
    await expect(page.locator('#backup-chip')).toContainText('Backed up today');
  });

  // A Markdown ZIP holds only active and archived notes, with no Trash or
  // History, so it doesn't reset the backup reminder.
  test('a Markdown ZIP export does not count as a backup', async ({ page }) => {
    await seedRawNotes(page, [
      { id: 'md-export-note', title: 'Export me as Markdown', body: 'Backup body.', ...WRITTEN },
    ]);
    await setLastBackup(page, null);
    await expect(page.locator('#backup-chip')).toHaveAttribute('data-backup-state', 'missing');

    await openBackupMenu(page);
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#export-markdown-btn').click();
    await downloadPromise;

    await expect(page.locator('#toast-region')).toContainText('Markdown ZIP downloaded.');
    await expect(page.locator('#backup-chip')).toHaveAttribute('data-backup-state', 'missing');
    expect(await page.evaluate(() => localStorage.getItem('scratchpad:lastBackupAt'))).toBeNull();
  });

  test('the chip menu opens with the keyboard and returns focus on Escape', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'kbd-note', title: 'Keyboard note', body: 'Body.' }]);

    await page.locator('#backup-chip').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#backup-menu')).toBeVisible();
    await expect(page.locator('#export-btn')).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#export-encrypted-btn')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.locator('#backup-menu')).toBeHidden();
    await expect(page.locator('#backup-chip')).toBeFocused();
  });
});
