// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes } = require('./helpers');

const COLLAPSED_KEY = 'scratchpad:calendarCollapsed';

/** @param {import('@playwright/test').Page} page @param {string} id */
const excerpt = (page, id) => page.locator(`.note-row[data-id="${id}"] .note-row-excerpt`);

test('previews read as plain text', async ({ page }) => {
  await seedRawNotes(page, [
    { id: 'tasks', title: 'Tasks', body: '- [ ] Draft the agenda\n- [x] Book the room' },
    { id: 'table', title: 'Table', body: '| Feature | Owner |\n| --- | --- |\n| Search | Ana |' },
    { id: 'fence', title: 'Fence', body: '```js\nconst x = 1;\n```\nAfter the code.' },
    { id: 'links', title: 'Links', body: 'See [[Runbook|the runbook]] ![shot](a.png) now.' },
  ]);
  await expect(excerpt(page, 'tasks')).toHaveText('Draft the agenda');
  await expect(excerpt(page, 'table')).toHaveText('Feature · Owner');
  await expect(excerpt(page, 'fence')).toHaveText('After the code.');
  await expect(excerpt(page, 'links')).toHaveText('See the runbook now.');
});

test('pinned rows keep the time on the title line', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'pin', title: 'Pinned plan', body: 'A short body.', pinned: true }]);
  const row = page.locator('.note-row[data-id="pin"]');
  const title = await row.locator('.note-row-title').boundingBox();
  const when = await row.locator('.note-row-when').boundingBox();
  const pin = await row.locator('.note-row-pin-corner').boundingBox();
  if (!title || !when || !pin) throw new Error('row parts must render');
  expect(Math.abs(when.y + when.height / 2 - (title.y + title.height / 2))).toBeLessThan(6);
  expect(pin.x + pin.width).toBeLessThanOrEqual(when.x);
});

test('the calendar remembers being collapsed', async ({ page }) => {
  await seedRawNotes(page, [{ id: 'one', title: 'One', body: 'Body.' }]);
  const toggle = page.locator('#calendar-toggle');
  await expect(page.locator('#calendar-body')).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(page.locator('#calendar-body')).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await page.reload();
  await expect(page.locator('#calendar-body')).toBeVisible();
});

test('phones start collapsed, and a toggle there stores nothing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedRawNotes(page, [{ id: 'one', title: 'One', body: 'Body.' }]);
  await page.evaluate((key) => localStorage.setItem(key, '0'), COLLAPSED_KEY);
  await page.reload();
  const toggle = page.locator('#calendar-toggle');
  await expect(page.locator('#calendar-body')).toBeHidden();
  await toggle.click();
  await toggle.click();
  expect(await page.evaluate((key) => localStorage.getItem(key), COLLAPSED_KEY)).toBe('0');
});

test('the calendar stays compact on tablets', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await seedRawNotes(page, [{ id: 'one', title: 'One', body: 'Body.' }]);
  const body = await page.locator('#calendar-body').boundingBox();
  const toolbar = await page.locator('.calendar-toolbar').boundingBox();
  if (!body || !toolbar) throw new Error('calendar must render');
  expect(body.width).toBeLessThanOrEqual(380);
  expect(toolbar.width).toBeLessThanOrEqual(380);
});
