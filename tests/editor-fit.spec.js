// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes } = require('./helpers');

// In edit mode the field grows with its text, so the stage scrolls like a
// page and the caret stays where the writer can see it.
const LONG = Array.from(
  { length: 150 },
  (_, i) => `Paragraph ${i + 1} has enough words in it to wrap a little on a narrow screen.`,
).join('\n\n');

/** @param {import('@playwright/test').Page} page @param {string} body */
async function editNote(page, body) {
  await seedRawNotes(page, [{ id: 'fit', title: 'Fit', body }]);
  await page.locator('.note-row[data-id="fit"]').click();
  await page.locator('#edit-btn').click();
  await expect(page.locator('#note-editor')).toBeVisible();
}

// What the test's own mirror of the field copies, so its text wraps the same.
const MIRRORED = ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'tab-size'];

// How far below the field's content top the caret's line starts, measured on
// a mirror the test builds itself rather than the module under test.
/** @param {import('@playwright/test').Page} page */
function caretOffset(page) {
  return page.evaluate((names) => {
    const field = /** @type {HTMLTextAreaElement} */ (document.getElementById('note-editor'));
    const style = getComputedStyle(field);
    const mirror = document.createElement('div');
    for (const name of names) mirror.style.setProperty(name, style.getPropertyValue(name));
    const width = field.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    Object.assign(mirror.style, {
      position: 'absolute',
      top: '0',
      visibility: 'hidden',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'break-word',
      width: width + 'px',
    });
    mirror.textContent = field.value.slice(0, field.selectionEnd);
    const marker = mirror.appendChild(document.createElement('span'));
    marker.textContent = '\u200b';
    document.body.appendChild(mirror);
    const offset = marker.offsetTop;
    mirror.remove();
    return offset;
  }, MIRRORED);
}

// Where the caret's line sits on screen, and the band the card leaves
// visible below whatever floats over its top.
/** @param {import('@playwright/test').Page} page */
async function caretBand(page) {
  const offset = await caretOffset(page);
  return page.evaluate((offset) => {
    const field = /** @type {HTMLTextAreaElement} */ (document.getElementById('note-editor'));
    const style = getComputedStyle(field);
    const top = field.getBoundingClientRect().top + field.clientTop + parseFloat(style.paddingTop) + offset;
    const box = /** @type {HTMLElement} */ (document.querySelector('.editor-card')).getBoundingClientRect();
    const pill = /** @type {HTMLElement} */ (document.getElementById('editor-format'));
    const find = /** @type {HTMLElement} */ (document.getElementById('find-bar'));
    const cover = Math.max(pill.getBoundingClientRect().bottom, find.hidden ? 0 : find.getBoundingClientRect().bottom);
    return { top, bottom: top + parseFloat(style.lineHeight), floor: Math.max(box.top, cover), ceiling: box.bottom };
  }, offset);
}

/** @param {import('@playwright/test').Page} page */
function pillUnderFindBar(page) {
  return page.evaluate(() => {
    const a = /** @type {HTMLElement} */ (document.getElementById('find-bar')).getBoundingClientRect();
    const b = /** @type {HTMLElement} */ (document.getElementById('editor-format')).getBoundingClientRect();
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  });
}

/** @param {import('@playwright/test').Page} page */
function selectedText(page) {
  return page.locator('#note-editor').evaluate((el) => {
    const area = /** @type {HTMLTextAreaElement} */ (el);
    return area.value.slice(area.selectionStart, area.selectionEnd);
  });
}

/** @param {{ top: number, bottom: number, floor: number, ceiling: number }} band */
function expectInView(band) {
  expect(band.top, 'caret line under the pill or above the stage').toBeGreaterThanOrEqual(band.floor - 1);
  expect(band.bottom, 'caret line below the stage').toBeLessThanOrEqual(band.ceiling + 1);
}

test('edit mode scrolls the stage, not the field', async ({ page }) => {
  await editNote(page, LONG);
  const sizes = await page.evaluate(() => {
    const field = /** @type {HTMLElement} */ (document.getElementById('note-editor'));
    const card = /** @type {HTMLElement} */ (document.querySelector('.editor-card'));
    return {
      field: field.scrollHeight - field.clientHeight,
      card: card.scrollHeight - card.clientHeight,
      overflow: getComputedStyle(card).overflowY,
    };
  });
  expect(sizes.field).toBeLessThanOrEqual(1);
  expect(sizes.card).toBeGreaterThan(1000);
  expect(sizes.overflow).toBe('auto');
});

test("a short note's field fills the stage", async ({ page }) => {
  await editNote(page, 'One line.');
  const gap = await page.evaluate(() => {
    const field = /** @type {HTMLElement} */ (document.getElementById('note-editor'));
    const card = /** @type {HTMLElement} */ (document.querySelector('.editor-card'));
    const padding = parseFloat(getComputedStyle(card).paddingBottom);
    return card.getBoundingClientRect().bottom - padding - field.getBoundingClientRect().bottom;
  });
  expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  const field = page.locator('#note-editor');
  const box = await field.boundingBox();
  if (!box) throw new Error('field has no box');
  await page.locator('#note-title-input').focus();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 12);
  await expect(field).toBeFocused();
});

test('typing on the last line of a long note keeps the caret in view', async ({ page }) => {
  await editNote(page, LONG);
  await page.locator('#note-editor').evaluate((el) => {
    const field = /** @type {HTMLTextAreaElement} */ (el);
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  });
  await page.keyboard.press('Enter');
  await page.keyboard.type('A new last line.');
  await expect.poll(async () => (await caretBand(page)).bottom <= (await caretBand(page)).ceiling + 1).toBe(true);
  expectInView(await caretBand(page));
});

test('find reveals a match below the fold and clear of the format pill', async ({ page }) => {
  await editNote(page, LONG.replace('Paragraph 140 has', 'Paragraph 140 hides a needle and has'));
  await page.keyboard.press('Control+F');
  await page.locator('#find-input').fill('needle');
  await expect.poll(() => selectedText(page)).toBe('needle');
  await expect.poll(async () => (await caretBand(page)).top >= (await caretBand(page)).floor - 1).toBe(true);
  expectInView(await caretBand(page));
  // The find bar floats over the stage, so scrolling to the match leaves it in view.
  await expect(page.locator('#find-input')).toBeInViewport();
  expect(await pillUnderFindBar(page), 'the format pill slides under the find bar').toBe(false);
});
