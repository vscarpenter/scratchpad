// @ts-check
const { test, expect } = require('@playwright/test');

const PAGES = [
  { path: '/about.html', heading: /A daily\s+writing habit\s+with nothing\s+in front of it/i },
  { path: '/guide.html', heading: /How to use Scratchpad/i },
  { path: '/privacy.html', heading: /Your notes stay on/i },
  { path: '/terms.html', heading: /Plain-language terms/i },
];

test.describe('shared static-page behavior', () => {
  for (const pageInfo of PAGES) {
    test(`${pageInfo.path} loads metadata, navigation, and persistent theme controls`, async ({ page }) => {
      await page.goto(pageInfo.path);
      await page.evaluate(() => localStorage.setItem('theme-preview', 'auto'));
      await page.reload();

      await expect(page.locator('h1')).toContainText(pageInfo.heading);
      await expect(page.locator('#app-version')).not.toHaveText('—');
      await expect(page.locator('#app-build-date')).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
      await expect(page.locator('.footer-nav a[href="about.html"]')).toBeAttached();
      await expect(page.locator('.footer-nav a[href="guide.html"]')).toBeAttached();
      await expect(page.locator('.footer-nav a[href="privacy.html"]')).toBeAttached();
      await expect(page.locator('.footer-nav a[href="terms.html"]')).toBeAttached();

      await page.locator('#theme-toggle').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await expect(page.locator('#theme-label')).toHaveText('light');
    });
  }

  test('the theme control is a compact icon button on every content page', async ({ page }) => {
    // The pill nav renders the toggle as a small circular icon control; the
    // cycling state text stays for AT via the visually hidden #theme-label.
    for (const pageInfo of PAGES) {
      await page.goto(pageInfo.path);
      const toggle = page.locator('#theme-toggle');
      await expect(toggle).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-label', /theme/i);
      const box = await toggle.boundingBox();
      expect(box.width, `${pageInfo.path} theme toggle width`).toBeLessThan(48);
      expect(Math.abs(box.width - box.height), `${pageInfo.path} toggle squareness`).toBeLessThanOrEqual(2);
    }
  });

  test('the About call to action returns a visited user to the app', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('scratchpad-visited', '1'));
    await page.goto('/about.html');

    await page.locator('a.btn-primary[href="index.html"]').first().click();
    await expect(page).toHaveURL(/\/index\.html$/);
    await expect(page.locator('#app-shell')).toBeVisible();
  });
});

test.describe('site navigation', () => {
  for (const pageInfo of PAGES) {
    test(`${pageInfo.path} marks itself current in the pill nav`, async ({ page }) => {
      await page.goto(pageInfo.path);
      const nav = page.locator('.site-nav');
      await expect(nav).toBeVisible();
      await expect(nav.locator('a[aria-current="page"]')).toHaveAttribute('href', pageInfo.path.slice(1));
      await expect(nav.locator('a.site-nav-cta[href="index.html"]')).toHaveText('Open app');
      await expect(nav.locator('.site-nav-brand')).toBeVisible();
    });
  }

  test('the pill nav does not overflow a narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/guide.html');
    await expect(page.locator('.site-nav')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, 'horizontal page overflow at 390px').toBe(false);
  });
});

// The About mockup is read as a picture of Scratchpad, so its sample note must
// not claim features the app doesn't have.
test('the About mockup claims no sync or pricing', async ({ page }) => {
  await page.goto('/about.html');
  const text = await page.locator('main').evaluate((main) => main.textContent || '');
  expect(text).not.toMatch(/\bsync\b/i);
  expect(text).not.toMatch(/\bpricing\b/i);
});

// Findings from the content-page design audit (2026-11-11).
/** @param {import('@playwright/test').Locator} heading */
const lineCount = (heading) =>
  heading.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    // A block-level phrase reports its box and its text a pixel or two apart,
    // so rectangles within a few pixels count as one line.
    const tops = [...range.getClientRects()]
      .filter((rect) => rect.width > 1)
      .map((rect) => rect.top)
      .sort((first, second) => first - second);
    return tops.filter((top, index) => index === 0 || top - tops[index - 1] > 6).length;
  });

// The platform sans differs by OS, so the headline tests pin Arial. It is
// metric-compatible with Liberation Sans on Linux and wider than Apple's
// system font, which makes the result the same on every machine.
/**
 * @param {import('@playwright/test').Page} page
 * @param {number} width
 */
async function aboutHeadlineAt(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/about.html');
  const heading = page.locator('h1');
  // Set through the CSSOM: the page's CSP blocks an injected style tag.
  await heading.evaluate((el) => {
    el.style.fontFamily = 'Arial, sans-serif';
  });
  const clipped = await heading.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
  expect(clipped, `headline wider than its column at ${width}px`).toBe(false);
  return lineCount(heading);
}

for (const width of [1440, 768, 390, 360]) {
  test(`the About headline fits two lines at ${width}px`, async ({ page }) => {
    expect(await aboutHeadlineAt(page, width)).toBe(2);
  });
}

test('the About headline stacks one phrase per line under 360px', async ({ page }) => {
  expect(await aboutHeadlineAt(page, 320)).toBe(4);
  const size = await page.locator('h1').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(30);
});

test('no headline styles one phrase differently from the rest', async ({ page }) => {
  for (const pageInfo of PAGES) {
    await page.goto(pageInfo.path);
    await expect(page.locator('h1 em, h2 em'), `${pageInfo.path} accent phrase`).toHaveCount(0);
  }
});

test('the document pages open on the headline with no label above it', async ({ page }) => {
  for (const path of ['/guide.html', '/privacy.html', '/terms.html']) {
    await page.goto(path);
    await expect(page.locator('.privacy-card .eyebrow'), `${path} eyebrow`).toHaveCount(0);
  }
});

test('the pill nav and the primary buttons are flat', async ({ page }) => {
  for (const pageInfo of PAGES) {
    await page.goto(pageInfo.path);
    await expect(page.locator('.site-nav'), `${pageInfo.path} nav`).toHaveCSS('box-shadow', 'none');
    for (const button of await page.locator('.btn-primary').all()) {
      await expect(button, `${pageInfo.path} primary button`).toHaveCSS('box-shadow', 'none');
    }
  }
});

test('the About steps carry no index numbers and sit flat on the page', async ({ page }) => {
  await page.goto('/about.html');
  const steps = page.locator('ol.about-steps > li');
  await expect(steps).toHaveCount(3);
  await expect(page.locator('.about-step-num')).toHaveCount(0);
  await expect(steps.first()).toHaveCSS('box-shadow', 'none');
});

test('About running text is 16px or larger and nothing drops under 13px', async ({ page }) => {
  await page.goto('/about.html');
  const bodies = '.about-step-body, .about-feature-body, .about-promise-body, .about-kbd-action';
  const bodySizes = await page
    .locator(bodies)
    .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
  expect(bodySizes.length).toBeGreaterThan(0);
  expect(Math.min(...bodySizes)).toBeGreaterThanOrEqual(16);

  const smallest = await page.locator('main').evaluate((main) => {
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    let min = Infinity;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !(node.textContent || '').trim() || parent.closest('svg')) continue;
      min = Math.min(min, parseFloat(getComputedStyle(parent).fontSize));
    }
    return min;
  });
  expect(smallest).toBeGreaterThanOrEqual(13);
});

// The About mockup draws the v6 app: navigation, a month calendar, and flat
// rows, with no date rail, and no label spills out of its column.
test('the About mockup draws the v6 layout', async ({ page }) => {
  await page.goto('/about.html');
  const svg = page.locator('.app-mockup');
  await expect(svg.locator('.mock-rail, .mock-day-label')).toHaveCount(0);
  await expect(svg.locator('.mock-nav-item')).toHaveCount(8);
  await expect(svg.locator('.mock-cal-day')).toHaveCount(35);
  expect(await svg.locator('.mock-row').count()).toBeGreaterThanOrEqual(4);
  await expect(svg.locator('.mock-list-title')).toHaveText('Notes');
  const spills = await svg.evaluate((root) => {
    const out = [];
    for (const column of root.querySelectorAll('g[data-column]')) {
      const bounds = /** @type {SVGGraphicsElement} */ (column.querySelector('rect')).getBBox();
      for (const text of column.querySelectorAll('text')) {
        const box = text.getBBox();
        if (box.x < bounds.x + 4 || box.x + box.width > bounds.x + bounds.width - 4) out.push(text.textContent);
      }
    }
    return out;
  });
  expect(spills).toEqual([]);
  await expect(page.locator('.about-hero-visual')).toHaveAttribute('aria-hidden', 'true');
});
