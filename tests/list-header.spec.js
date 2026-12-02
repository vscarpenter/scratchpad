// @ts-check
const { test, expect } = require('@playwright/test');
const { seedRawNotes, seedFolders } = require('./helpers');

// At 768px and wider the navigation offers the views, Home, and Settings, so
// the list's header keeps one row: where you are, the list menu, About, and
// compose. Phones keep the full header, because their navigation is a dialog.
test.beforeEach(async ({ page }) => {
  await seedRawNotes(page, [
    { id: 'loose', title: 'Loose note', body: 'Body.' },
    { id: 'filed', title: 'Filed note', body: 'Body.', folderId: 'work' },
  ]);
  await seedFolders(page, [{ id: 'work', name: 'Work' }]);
});

test('wide screens drop the controls the navigation provides', async ({ page }) => {
  for (const id of ['#view-menu-btn', '#open-settings', '#home-view', '#list-header']) {
    await expect(page.locator(id)).toBeHidden();
  }
  const head = page.locator('.sidebar-head');
  for (const id of ['#folder-switcher-btn', '#list-menu-btn', '#open-about', '#new-note']) {
    await expect(head.locator(id)).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(1);
  await expect(page.locator('.sidebar-kicker')).not.toContainText('stored locally', { useInnerText: true });
});

test('the title names where you are', async ({ page }) => {
  const label = page.locator('#folder-switcher-label');
  await expect(label).toHaveText('Notes');
  await page.locator('#folder-switcher-btn').click();
  await page
    .locator('#folder-switcher-list .folder-switcher-row[data-folder-id="work"] .folder-switcher-option')
    .click();
  await expect(label).toHaveText('Work');
  await page.locator('#nav-archive').click();
  await expect(label).toHaveText('Archive');
  await page.locator('#nav-pinned').click();
  await expect(label).toHaveText('Pinned');
  await page.locator('#nav-trash').click();
  await expect(page.locator('#folder-switcher-btn')).toBeHidden();
  await expect(page.locator('.list-title-trash')).toBeVisible();
  await expect(page.locator('.list-title-trash')).toHaveText('Trash');
});

test('phones keep the full list header', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  for (const id of ['#view-menu-btn', '#home-view', '#open-settings']) await expect(page.locator(id)).toBeVisible();
  await expect(page.locator('#list-header #folder-switcher-btn')).toBeVisible();
  await expect(page.locator('#list-header #list-menu-btn')).toBeVisible();
  await expect(page.locator('#folder-switcher-label')).toHaveText('Folders');
  await expect(page.locator('.sidebar-kicker')).toContainText('stored locally', { useInnerText: true });
});

test('crossing 768px moves the controls back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#list-header #folder-switcher-btn')).toBeVisible();
  await expect(page.locator('#folder-switcher-label')).toHaveText('Folders');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator('.sidebar-head #folder-switcher-btn')).toBeVisible();
  await expect(page.locator('#folder-switcher-label')).toHaveText('Notes');
});

test('a long folder name shortens instead of crowding the buttons', async ({ page }) => {
  const fits = () => page.locator('#folder-switcher-label').evaluate((el) => el.scrollWidth <= el.clientWidth);
  expect(await fits(), 'a short title shows in full').toBe(true);
  await seedFolders(page, [{ id: 'long', name: 'Quarterly planning notes for the whole platform team' }]);
  await page.locator('#folder-switcher-btn').click();
  await page
    .locator('#folder-switcher-list .folder-switcher-row[data-folder-id="long"] .folder-switcher-option')
    .click();
  const title = await page.locator('#folder-switcher-btn').boundingBox();
  const menu = await page.locator('#list-menu-btn').boundingBox();
  const head = await page.locator('.sidebar-head').boundingBox();
  if (!title || !menu || !head) throw new Error('header controls have no box');
  expect(title.x + title.width).toBeLessThanOrEqual(menu.x);
  expect(menu.x + menu.width).toBeLessThanOrEqual(head.x + head.width);
});

test('crossing 768px closes an open list menu', async ({ page }) => {
  await page.locator('#list-menu-btn').click();
  await expect(page.locator('#list-menu')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#list-menu')).toBeHidden();
  await expect(page.locator('#list-menu-btn')).toHaveAttribute('aria-expanded', 'false');
});
