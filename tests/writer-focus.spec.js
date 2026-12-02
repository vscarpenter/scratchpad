// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes } = require('./helpers');

// Decision 3: Cmd+S saves and keeps you in the editor, and Esc or Cmd+E
// finishes. Opening a note or leaving edit never strands focus on the page.
const LONG = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} with a few words in it.`).join('\n\n');

/** @param {import('@playwright/test').Page} page @param {string} id */
async function openNote(page, id) {
  await page.locator(`.note-row[data-id="${id}"] .note-row-open`).click();
  await expect(page.locator('#note-rendered')).toBeVisible();
}

/** @param {import('@playwright/test').Page} page */
async function editAndType(page) {
  await page.locator('#edit-btn').click();
  await expect(page.locator('#note-editor')).toBeFocused();
  await page.keyboard.type('more');
}

/** @param {import('@playwright/test').Page} page */
function fieldState(page) {
  return page.evaluate(() => {
    const field = /** @type {HTMLTextAreaElement} */ (document.getElementById('note-editor'));
    const card = /** @type {HTMLElement} */ (document.querySelector('.editor-card'));
    return { caret: field.selectionStart, stage: card.scrollTop };
  });
}

test('Cmd+S saves in place and keeps the caret and the stage', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'long', title: 'Long', body: LONG }]);
  await openNote(page, 'long');
  await page.locator('#edit-btn').click();
  const offset = LONG.indexOf('Paragraph 40 ');
  await page.locator('#note-editor').evaluate((el, at) => {
    const field = /** @type {HTMLTextAreaElement} */ (el);
    field.setSelectionRange(at, at);
    window.ScratchpadEditorFit.revealCaret({ block: 'start' });
  }, offset);
  await page.keyboard.type('X');
  const before = await fieldState(page);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('#dirty-indicator')).toBeHidden();
  await expect(page.locator('#note-editor')).toBeVisible();
  await expect(page.locator('#note-editor')).toBeFocused();
  const after = await fieldState(page);
  expect(after.caret).toBe(before.caret);
  expect(Math.abs(after.stage - before.stage)).toBeLessThanOrEqual(1);
  const stored = await page.evaluate(() => window.ScratchpadDB.get('long'));
  expect(stored.body.slice(offset, offset + 14)).toBe('XParagraph 40 ');
});

test('Esc finishes after a save and hands focus to the note', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'esc', title: 'Esc note', body: 'Some text.' }]);
  await openNote(page, 'esc');
  await editAndType(page);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('#dirty-indicator')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#note-rendered')).toContainText('more');
  await expect(page.locator('#note-title-display')).toBeFocused();
});

test('Cmd+E finishes like Esc, asking first about unsaved edits', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'cmde', title: 'Cmd E note', body: 'Some text.' }]);
  await openNote(page, 'cmde');
  await editAndType(page);
  await page.keyboard.press('ControlOrMeta+e');
  await expect(page.locator('#discard-dialog')).toBeVisible();
  await page
    .locator('#discard-dialog')
    .getByRole('button', { name: /keep editing/i })
    .click();
  await expect(page.locator('#note-editor')).toBeVisible();

  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('#dirty-indicator')).toBeHidden();
  await page.keyboard.press('ControlOrMeta+e');
  await expect(page.locator('#note-rendered')).toContainText('more');
  await expect(page.locator('#note-title-display')).toBeFocused();
});

test('the Save button finishes and hands focus to the note', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'btn', title: 'Button note', body: 'Some text.' }]);
  await openNote(page, 'btn');
  await editAndType(page);
  await page.locator('#save-btn').click();
  await expect(page.locator('#note-rendered')).toContainText('more');
  await expect(page.locator('#note-title-display')).toBeFocused();
});

test("today's note opens ready to type at the end", async ({ page }) => {
  await seedRawNotes(page, [{ id: 'other', title: 'Other', body: 'Not today.' }]);
  await page.keyboard.press('ControlOrMeta+Shift+d');
  const field = page.locator('#note-editor');
  await expect(field).toBeFocused();
  const caret = await field.evaluate((el) => {
    const area = /** @type {HTMLTextAreaElement} */ (el);
    return { at: area.selectionStart, end: area.value.length };
  });
  expect(caret.at).toBe(caret.end);
  await page.keyboard.type('Typed today.');
  await expect(field).toHaveValue(/Typed today\.$/);
});

test("today's note stays in view while its draft waits for a decision", async ({ page }) => {
  const now = new Date();
  const key = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  await seedRawNotes(page, [
    { id: 'other', title: 'Other', body: 'Not today.', updatedAt: Date.now() },
    { id: 'today', title: 'Today', body: 'Saved line.', dailyDate: key, updatedAt: Date.now() - 60_000 },
  ]);
  const draft = { noteId: 'today', title: 'Today', body: 'Unsaved line.', updatedAt: Date.now() };
  await page.evaluate((row) => window.ScratchpadDB.putDraft(row), draft);
  await page.reload();
  await expect(page.locator('#app-shell')).toBeVisible();

  await page.keyboard.press('ControlOrMeta+Shift+d');
  await expect(page.locator('#draft-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#draft-dialog')).toBeHidden();
  // Set aside, not chosen: editing now would let the next keystroke replace the draft.
  await expect(page.locator('#note-editor')).toBeHidden();
  await page.keyboard.type('x');
  const kept = await page.evaluate(() => window.ScratchpadDB.getDraft('today'));
  expect(kept.body).toBe('Unsaved line.');
});

test('a note opened from a link in another note takes focus', async ({ page }) => {
  await seedRawNotes(page, [
    { id: 'from', title: 'From', body: 'See [[Destination]] for more.' },
    { id: 'dest', title: 'Destination', body: 'You made it.' },
  ]);
  await openNote(page, 'from');
  await page.locator('#note-rendered a', { hasText: 'Destination' }).click();
  await expect(page.locator('#note-title-display')).toHaveText('Destination');
  await expect(page.locator('#note-title-display')).toBeFocused();
});
