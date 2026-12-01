// @ts-check
const { test, expect } = require('@playwright/test');
const { gotoApp, createAndSaveNote, seedRawNotes } = require('./helpers');

test.describe('markdown rendering — XSS guard', () => {
  test('strips <script> tags and inline event handlers', async ({ page }) => {
    const dialogs = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      d.dismiss();
    });

    await gotoApp(page);

    const hostile = [
      '# Heading',
      '',
      '<script>window.__PWNED = "via-script"</script>',
      '',
      '<img src=x onerror="window.__PWNED = \'via-onerror\'">',
      '',
      '[click me](javascript:window.__PWNED = "via-href")',
    ].join('\n');

    await createAndSaveNote(page, 'XSS attempt', hostile);

    const rendered = page.locator('#note-rendered');
    await expect(rendered.locator('script')).toHaveCount(0);
    await expect(rendered.locator('[onerror]')).toHaveCount(0);

    const hrefs = await rendered.locator('a').evaluateAll((els) => els.map((a) => a.getAttribute('href') || ''));
    for (const href of hrefs) {
      expect(href.toLowerCase().startsWith('javascript:')).toBe(false);
    }

    const pwned = await page.evaluate(() => /** @type {any} */ (window).__PWNED);
    expect(pwned).toBeUndefined();
    expect(dialogs).toEqual([]);
  });

  test('external links open in new tabs with rel="noopener noreferrer"', async ({ page }) => {
    await gotoApp(page);
    await createAndSaveNote(page, 'Links', 'See [example](https://example.com).');

    const link = page.locator('#note-rendered a');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
    await expect(link).toHaveAttribute('rel', /noreferrer/);
  });

  test('strips inline styles, SVG, and data URLs from rendered markdown', async ({ page }) => {
    await gotoApp(page);
    await createAndSaveNote(
      page,
      'Strict policy',
      [
        '<p style="color:red">Styled text</p>',
        '<svg><script>window.__SVG_PWNED = true</script></svg>',
        '<img src="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==" alt="bad data">',
        '',
        '[safe mail](mailto:hello@example.com)',
        '',
        '[data link](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
      ].join('\n'),
    );

    const rendered = page.locator('#note-rendered');
    await expect(rendered.locator('[style]')).toHaveCount(0);
    await expect(rendered.locator('svg')).toHaveCount(0);

    const urls = await rendered
      .locator('[href], [src]')
      .evaluateAll((els) => els.map((node) => node.getAttribute('href') || node.getAttribute('src') || ''));
    for (const url of urls) {
      expect(url.toLowerCase().startsWith('data:')).toBe(false);
    }
    await expect(rendered.locator('a[href^="mailto:"]')).toHaveCount(1);
    await expect(page.evaluate(() => /** @type {any} */ (window).__SVG_PWNED)).resolves.toBeUndefined();
  });
});

// Every line here made the browser send a request just by rendering, to
// another site or to Scratchpad's own origin.
const HOSTILE_BODY = [
  'Rendered safely.',
  '',
  '<table background="https://evil.example/table.png"><tr><td>cell</td></tr></table>',
  '',
  '<video poster="https://evil.example/poster.png" src="https://evil.example/clip.mp4"></video>',
  '',
  '<audio src="https://evil.example/sound.mp3"></audio>',
  '',
  '<picture><source srcset="https://evil.example/source.png"><img alt="picture"></picture>',
  '',
  '![share probe](/api/share/AbCdEf123456)',
  '',
  '![public asset](/public/og-image.png)',
  '',
  '<img src="relative.png" alt="relative">',
  '',
  '<span id="clobber" name="clobber">named</span>',
].join('\n');

/** Records requests from the moment the page settles. @param {import('@playwright/test').Page} page */
async function requestsFromNowOn(page) {
  await page.waitForLoadState('networkidle');
  /** @type {string[]} */
  const urls = [];
  page.on('request', (req) => {
    if (!req.url().startsWith('data:')) urls.push(req.method() + ' ' + req.url());
  });
  return urls;
}

test.describe('markdown rendering sends no requests', () => {
  test.beforeEach(({ page }) =>
    seedRawNotes(page, [
      { id: 'hostile', title: 'Hostile', body: HOSTILE_BODY, updatedAt: Date.now() - 60_000 },
      { id: 'plain', title: 'Plain', body: 'Nothing here.', updatedAt: Date.now() },
    ]),
  );

  test('hostile markup renders with zero requests', async ({ page }) => {
    const urls = await requestsFromNowOn(page);
    await page.locator('.note-row[data-id="hostile"]').getByRole('button', { name: 'Open Hostile' }).click();
    await expect(page.locator('#note-rendered')).toContainText('Rendered safely.');
    await page.waitForLoadState('networkidle');
    expect(urls).toEqual([]);
  });

  test('media elements and request-making attributes are gone', async ({ page }) => {
    await page.locator('.note-row[data-id="hostile"]').getByRole('button', { name: 'Open Hostile' }).click();
    const rendered = page.locator('#note-rendered');
    await expect(rendered).toContainText('cell');
    await expect(rendered.locator('video, audio, picture, source, [background], [poster]')).toHaveCount(0);
    await expect(rendered.locator('img[src]')).toHaveCount(0);
  });

  test('user ids and names get a prefix so they cannot shadow the app', async ({ page }) => {
    await page.locator('.note-row[data-id="hostile"]').getByRole('button', { name: 'Open Hostile' }).click();
    const named = page.locator('#note-rendered span', { hasText: 'named' });
    await expect(named).toHaveAttribute('id', 'user-content-clobber');
  });
});
