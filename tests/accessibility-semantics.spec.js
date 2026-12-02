// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes, switchView } = require('./helpers');

test.describe('accessibility — interactive semantics', () => {
  test('keeps note selection and tag filtering as sibling controls', async ({ page }) => {
    await seedRawNotes(page, [
      { id: 'row-alpha', title: 'Alpha note', body: 'Alpha body.', tags: ['alpha'] },
      { id: 'row-beta', title: 'Beta note', body: 'Beta body.', tags: ['beta'] },
    ]);

    await expect(page.locator('.note-row button button')).toHaveCount(0);
    const alphaRow = page.locator('.note-row[data-id="row-alpha"]');
    const alphaOpen = alphaRow.getByRole('button', { name: 'Open Alpha note' });
    await expect(alphaOpen).not.toHaveAttribute('aria-current', 'true');

    await alphaOpen.focus();
    await alphaOpen.press('Enter');
    await expect(page.locator('#note-title-display')).toHaveText('Alpha note');
    await expect(alphaOpen).toHaveAttribute('aria-current', 'true');

    // Tag chips stay out of the tab order, so the list is one Tab stop.
    const alphaTag = alphaRow.getByRole('button', { name: 'Filter notes by tag alpha' });
    await expect(alphaTag).toHaveAttribute('tabindex', '-1');
    await alphaTag.focus();
    await alphaTag.press('Enter');
    await expect(page.locator('#active-filter-tag')).toHaveText('#alpha');
    await expect(page.locator('#note-title-display')).toHaveText('Alpha note');
    await expect(page.locator('.note-row')).toHaveCount(1);
  });

  test('renders Trash tags as text instead of misleading controls', async ({ page }) => {
    await seedRawNotes(page, [
      {
        id: 'row-trashed',
        title: 'Trashed note',
        body: 'Trash body.',
        tags: ['archive'],
        deletedAt: Date.now(),
      },
    ]);

    await switchView(page, 'trash');
    const row = page.locator('.note-row[data-id="row-trashed"]');
    await expect(row.getByRole('button', { name: 'Open Trashed note' })).toHaveCount(1);
    await expect(row.getByRole('button', { name: /tag archive/i })).toHaveCount(0);
    await expect(row.locator('.note-row-tag.is-static')).toHaveText('archive');
  });

  test('the title input and body textarea show a visible focus indicator while editing', async ({ page }) => {
    await seedRawNotes(page, [{ id: 'focus-alpha', title: 'Focus alpha', body: 'Focus body.' }]);

    await page.locator('[data-id="focus-alpha"]').click();
    await page.locator('#edit-btn').click();

    const focusStyle = (el) => {
      const s = getComputedStyle(el);
      return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow].join('|');
    };
    const hasIndicator = (el) => {
      const s = getComputedStyle(el);
      const outlined = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
      return outlined || s.boxShadow !== 'none';
    };
    // Fields fade their ring in and out, so a read taken mid-fade can match
    // the next one. Each read waits for the field's transitions to finish.
    /** @param {import('@playwright/test').Locator} field */
    const settled = (field) => field.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)));

    // Edit hands the body focus on a timer; let it land before measuring, or
    // the resting read can happen with focus already back in the field.
    await expect(page.locator('#note-editor')).toBeFocused();

    for (const id of ['#note-editor', '#note-title-input']) {
      const field = page.locator(id);
      await field.blur();
      await expect(field).not.toBeFocused();
      await settled(field);
      const resting = await field.evaluate(focusStyle);
      await field.focus();
      await expect(field).toBeFocused();
      await settled(field);
      expect(await field.evaluate(focusStyle), id + ' focus must change its appearance').not.toBe(resting);
      expect(await field.evaluate(hasIndicator), id + ' needs an outline or ring').toBe(true);
    }
  });
});

// The edit ring sits 10px outside the field, so reading and editing share one
// text column, and the card's side padding keeps the ring unclipped.
test('the focus ring clears the text by 8px', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'ring', title: 'Ring', body: 'A line of text.' }]);
  for (const width of [1440, 820, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await page.locator('.note-row[data-id="ring"] .note-row-open').click();
    await page.locator('#edit-btn').click();
    await expect(page.locator('#note-editor')).toBeFocused();
    const ring = await page.locator('#note-editor').evaluate((el) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const card = /** @type {HTMLElement} */ (document.querySelector('.editor-card')).getBoundingClientRect();
      const offset = parseFloat(style.outlineOffset);
      const reach = offset + parseFloat(style.outlineWidth);
      return {
        style: style.outlineStyle,
        left: parseFloat(style.paddingLeft) + offset,
        right: parseFloat(style.paddingRight) + offset,
        unclipped: box.left - reach >= card.left && box.right + reach <= card.right,
      };
    });
    expect(ring.style, `${width}px ring`).toBe('solid');
    expect(ring.left, `${width}px left gap`).toBeGreaterThanOrEqual(8);
    expect(ring.right, `${width}px right gap`).toBeGreaterThanOrEqual(8);
    expect(ring.unclipped, `${width}px ring inside the card`).toBe(true);
  }
});
