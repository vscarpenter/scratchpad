// @ts-check
const { test, expect } = require('@playwright/test');
const { gotoApp, seedRawNotes, createAndSaveNote } = require('./helpers');

/** @typedef {{ noteId: string, title: string, body: string, updatedAt: number, baseUpdatedAt?: number }} Draft */

/**
 * Seeds one saved note and a draft for it, then reloads. The app reopens
 * its only note on load, the way a returning visitor sees it.
 * @param {import('@playwright/test').Page} page
 * @param {{ id: string, title: string, body: string, updatedAt: number }} note
 * @param {Draft} draft
 */
async function openNoteWithDraft(page, note, draft) {
  await seedRawNotes(page, [note]);
  await page.evaluate((row) => /** @type {any} */ (window).ScratchpadDB.putDraft(row), draft);
  await page.reload();
}

/** @param {import('@playwright/test').Page} page */
async function startEditing(page) {
  await gotoApp(page);
  await createAndSaveNote(page, 'Draft safety', 'Saved body.');
  await page.locator('#edit-btn').click();
  await page.locator('#note-editor').fill('');
}

/** @param {import('@playwright/test').Page} page @returns {Promise<Draft | undefined>} */
function currentDraft(page) {
  return page.evaluate(async () => {
    const db = /** @type {any} */ (window).ScratchpadDB;
    const notes = await db.getAll();
    return db.getDraft(notes[0].id);
  });
}

test.describe('drafts keep up with typing', () => {
  test('steady typing still reaches the draft store every couple of seconds', async ({ page }) => {
    await startEditing(page);
    // 140 ms between keys never leaves the 350 ms pause a plain debounce needs.
    await page.locator('#note-editor').pressSequentially('steady typing never pauses', { delay: 140 });
    const draft = await currentDraft(page);
    expect(draft?.body.length ?? 0).toBeGreaterThanOrEqual(10);
  });

  for (const signal of ['pagehide', 'visibilitychange']) {
    test(`${signal} writes the pending draft at once`, async ({ page }) => {
      await startEditing(page);
      // Type and hide in one task, so the 350 ms pause can't write it first.
      const written = await page.evaluate((kind) => {
        const db = /** @type {any} */ (window).ScratchpadDB;
        /** @type {string[]} */
        const bodies = [];
        const original = db.putDraft;
        db.putDraft = (/** @type {Draft} */ row) => {
          bodies.push(row.body);
          return original(row);
        };
        const editor = /** @type {HTMLTextAreaElement} */ (document.getElementById('note-editor'));
        editor.value = 'abc';
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        if (kind === 'pagehide') window.dispatchEvent(new PageTransitionEvent('pagehide'));
        else {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
          document.dispatchEvent(new Event('visibilitychange'));
        }
        db.putDraft = original;
        return bodies;
      }, signal);
      expect(written).toEqual(['abc']);
    });
  }
});

test.describe('leaving the page', () => {
  test('leaving with unsaved edits asks first, and a saved note does not', async ({ page }) => {
    await startEditing(page);
    await page.locator('#note-editor').fill('Unsaved words.');
    const leave = () =>
      page.evaluate(() => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });
    expect(await leave()).toBe(true);
    await page.locator('#save-btn').click();
    await expect(page.locator('#edit-btn')).toBeVisible();
    expect(await leave()).toBe(false);
  });
});

const KEPT_NOTE = { id: 'kept', title: 'Kept note', body: 'Saved body.', updatedAt: 2_000 };
// Written at 1,500 from the version saved at 1,000, then a pin moved the note to 2,000.
const DRAFT_BEHIND_A_PIN = {
  noteId: 'kept',
  title: 'Kept note',
  body: 'Long unsaved draft.',
  updatedAt: 1_500,
  baseUpdatedAt: 1_000,
};
const LEGACY_DRAFT = { noteId: 'kept', title: 'Kept note', body: 'Older draft.', updatedAt: 1_500 };

test.describe('drafts come back whenever they differ', () => {
  test('a draft is offered even after a pin moved the note past it', async ({ page }) => {
    await openNoteWithDraft(page, KEPT_NOTE, DRAFT_BEHIND_A_PIN);
    await expect(page.locator('#draft-dialog')).toBeVisible();
    await expect(page.locator('#draft-dialog-copy')).toContainText('changed since then');
  });

  test('a draft from before base versions is offered when it differs', async ({ page }) => {
    await openNoteWithDraft(page, KEPT_NOTE, LEGACY_DRAFT);
    await expect(page.locator('#draft-dialog')).toBeVisible();
  });

  test('a draft that matches the saved note is not offered', async ({ page }) => {
    const unchanged = {
      noteId: 'kept',
      title: 'Kept note',
      body: 'Saved body.',
      updatedAt: 3_000,
      baseUpdatedAt: 2_000,
    };
    await openNoteWithDraft(page, KEPT_NOTE, unchanged);
    await expect(page.locator('#note-title-display')).toHaveText('Kept note');
    // An open draft prompt is modal, so it would block this click.
    await page.locator('#edit-btn').click({ timeout: 3_000 });
    await expect(page.locator('#note-editor')).toHaveValue('Saved body.');
    await expect(page.locator('#draft-dialog')).not.toHaveAttribute('open', '');
  });

  test('saving a restored draft over a changed note asks before replacing it', async ({ page }) => {
    await openNoteWithDraft(page, KEPT_NOTE, DRAFT_BEHIND_A_PIN);
    await page.locator('#restore-draft').click();
    await expect(page.locator('#note-editor')).toHaveValue('Long unsaved draft.');
    await page.locator('#save-btn').click();
    await expect(page.locator('#save-conflict-dialog')).toBeVisible();
  });
});

// Typing into a restored draft writes it again. It must keep the version it
// was written from, or a reload would offer it as current and Save would
// replace the newer note without asking.
test('a restored stale draft stays in conflict after more typing and a reload', async ({ page }) => {
  await openNoteWithDraft(page, KEPT_NOTE, DRAFT_BEHIND_A_PIN);
  await page.locator('#restore-draft').click();
  await expect(page.locator('#draft-dialog')).not.toHaveAttribute('open', '');
  await expect(page.locator('#note-editor')).toHaveValue('Long unsaved draft.');
  await page.locator('#note-editor').pressSequentially('More. ');
  await expect.poll(async () => (await currentDraft(page))?.body).toContain('More.');
  page.on('dialog', (dialog) => dialog.accept());
  await page.reload();
  await expect(page.locator('#draft-dialog-copy')).toContainText('changed since then');
  await page.locator('#restore-draft').click();
  await page.locator('#save-btn').click();
  await expect(page.locator('#save-conflict-dialog')).toBeVisible();
});

test.describe('failed writes say so', () => {
  /** @param {import('@playwright/test').Page} page @param {string} method @param {string} errorName */
  function failWrites(page, method, errorName) {
    return page.evaluate(
      ([name, kind]) => {
        /** @type {any} */ (window).ScratchpadDB[name] = () => Promise.reject(new DOMException('No room', kind));
      },
      [method, errorName],
    );
  }

  test('a draft that cannot be kept marks the edit at risk', async ({ page }) => {
    await startEditing(page);
    await failWrites(page, 'putDraft', 'UnknownError');
    await page.locator('#note-editor').fill('Words with nowhere to go.');
    await expect(page.locator('#dirty-indicator')).toContainText('Unsaved, at risk');
    await expect(page.locator('#dirty-indicator')).toHaveAttribute('title', /closing this tab would lose them/);
    await expect(page.locator('.toast.is-error')).toContainText("couldn't keep a draft");
  });

  test('a full browser storage gets its own message', async ({ page }) => {
    await startEditing(page);
    await failWrites(page, 'putDraft', 'QuotaExceededError');
    await page.locator('#note-editor').fill('Words with nowhere to go.');
    await expect(page.locator('#dirty-indicator')).toHaveAttribute('title', /storage is full/);
  });

  test('a save that hits full storage says what to do', async ({ page }) => {
    await startEditing(page);
    await page.locator('#note-editor').fill('Changed body.');
    await failWrites(page, 'putIfUnchanged', 'QuotaExceededError');
    await page.locator('#save-btn').click();
    await expect(page.locator('.toast.is-error')).toContainText('storage is full');
  });
});
