// @ts-check
const { test, expect } = require('@playwright/test');

// Deferred scripts run in order once the page has parsed, in the same queue
// as module scripts, so files can become modules one at a time (roadmap 3.6).
// A script tag without defer would run before the scripts it depends on.
for (const path of ['/', '/share.html', '/about.html', '/guide.html', '/privacy.html', '/terms.html']) {
  test(`every script file on ${path} loads deferred`, async ({ page }) => {
    await page.goto(path);
    const blocking = await page.$$eval('script[src]', (scripts) =>
      scripts
        .filter((script) => !(/** @type {HTMLScriptElement} */ (script).defer))
        .map((script) => script.getAttribute('src')),
    );
    expect(blocking).toEqual([]);
  });
}
