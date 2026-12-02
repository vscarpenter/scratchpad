#!/usr/bin/env node
// @ts-check
// Scale benchmark. It seeds 2,000 and then 10,000 notes, and in headless
// Chromium it times a cold load, opening notes, searching, a full list
// re-render, and a save. The budgets come from the roadmap's scorecard.
// It's slow, so it runs on demand rather than in CI:
//
//   npm run bench:scale                  both sizes
//   npm run bench:scale -- 2000          one size
//   npm run bench:scale -- --profile     add CPU profiles of the slow steps
//
// Results land in .verify/bench/. The exit code is 1 when a measure is over budget.

import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { folders, noteBatches } from './bench-scale/corpus.mjs';
import { profileStep } from './bench-scale/profile.mjs';

const root = resolve(import.meta.dirname, '..');
const port = Number(process.env.SCRATCHPAD_BENCH_PORT || 8110);
const baseUrl = `http://127.0.0.1:${port}/`;
const outDir = join(root, '.verify/bench');

// Milliseconds to paint, except cold load, which runs to the first note row.
// The scorecard sets open-note targets at both sizes. Its search and cold-load
// targets are for 10,000 notes, and 2,000 notes must meet them too.
/** @type {Record<number, Record<string, number>>} */
const BUDGETS = {
  2000: { coldLoad: 400, openNote: 50, search: 200 },
  10000: { coldLoad: 400, openNote: 100, search: 200 },
};
const QUERIES = [
  'meeting',
  'quarterly roadmap',
  'tag:project',
  'tag:project budget',
  'folder:work design',
  'protcol',
  'zzqxv',
];

/** @typedef {{ label: string, toDom: number, toPaint: number, longestTask: number }} Timing */
/** @typedef {{ firstRow: number, longestTask: number, totalBlocking: number, rows: number }} Load */
/** @typedef {import('playwright').Page} Page */
/** @typedef {import('playwright').BrowserContext} Context */

async function waitForServer() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      if ((await fetch(baseUrl)).ok) return;
    } catch {
      // The bounded retry covers only the local server's startup.
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error('The benchmark server did not start within 5 seconds.');
}

/** A persistent profile keeps IndexedDB and the service worker between launches. @param {string} userDir */
async function launch(userDir) {
  const context = await chromium.launchPersistentContext(userDir, {
    headless: true,
    viewport: { width: 1440, height: 900 },
  });
  await context.addInitScript({ path: join(root, 'scripts/bench-scale/probe.js') });
  const page = context.pages()[0] || (await context.newPage());
  return { context, page };
}

/** Writes the corpus through the app's own database layer. @param {string} userDir @param {number} count */
async function seed(userDir, count) {
  const { context, page } = await launch(userDir);
  await page.goto(baseUrl);
  await page.waitForFunction(() => !!(/** @type {any} */ (window).ScratchpadDB));
  const now = Date.now();
  await page.evaluate((rows) => /** @type {any} */ (window).ScratchpadDB.bulkPutFolders(rows), folders(now));
  let chars = 0;
  for (const batch of noteBatches(count, now)) {
    chars += batch.reduce((sum, note) => sum + note.body.length, 0);
    await page.evaluate((rows) => /** @type {any} */ (window).ScratchpadDB.bulkPut(rows), batch);
  }
  // Let the service worker install, so each cold load is a repeat visit.
  await page.evaluate(() =>
    Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((done) => setTimeout(done, 10_000))]),
  );
  await context.close();
  return { notes: count, averageChars: Math.round(chars / count) };
}

/** A fresh browser process, measured until 1.5 s pass with no long task. @param {string} userDir */
async function coldLoad(userDir) {
  const { context, page } = await launch(userDir);
  await page.goto(baseUrl);
  await page.waitForFunction(() => /** @type {any} */ (window).__bench.quiet(1500), null, {
    timeout: 300_000,
    polling: 100,
  });
  /** @type {Load} */
  const summary = await page.evaluate(() => /** @type {any} */ (window).__bench.loadSummary());
  return { context, page, summary };
}

/** @param {Page} page @returns {Promise<Timing[]>} */
async function interact(page) {
  /** @param {string} name @param {string} [arg] @returns {Promise<Timing>} */
  const run = (name, arg = '') =>
    page.evaluate(([step, value]) => /** @type {any} */ (window).__bench.run(step, value), [name, arg]);
  const ids = await page.$$eval('#note-list .note-row', (rows) =>
    rows.slice(20, 23).map((row) => row.getAttribute('data-id') || ''),
  );
  const timings = [];
  for (let i = 0; i < 3; i += 1) timings.push(await run('crossTab', ids[0]));
  // bench-3 collects the most backlinks.
  for (const id of ['bench-3', ids[1], ids[2]]) timings.push(await run('open', id));
  for (const query of QUERIES) {
    await run('clearSearch');
    await page.waitForTimeout(250);
    timings.push(await run('search', query));
  }
  timings.push(await run('clearSearch'));
  timings.push(await run('open', 'bench-5'));
  timings.push(await run('edit'));
  timings.push(await run('save'));
  timings.push(await run('home'));
  return timings;
}

/** @param {Context} context @param {Page} page */
async function memory(context, page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('Performance.enable');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const value = (/** @type {string} */ name) => metrics.find((metric) => metric.name === name)?.value ?? 0;
  return {
    heapMB: Math.round(value('JSHeapUsedSize') / 104857.6) / 10,
    domNodes: value('Nodes'),
    listeners: value('JSEventListeners'),
  };
}

/** @param {Context} context @param {Page} page */
async function profiles(context, page) {
  const cdp = await context.newCDPSession(page);
  const open = await profileStep(cdp, page, 'open', 'bench-3');
  const search = await profileStep(cdp, page, 'search', 'meeting');
  await page.evaluate(() => /** @type {any} */ (window).__bench.run('clearSearch'));
  return [open, search, await profileStep(cdp, page, 'crossTab', 'bench-40')];
}

/** @param {number[]} values */
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** The slowest run of a step counts, since that's the one someone waits through. @param {number} count @param {Load[]} loads @param {Timing[]} timings */
function score(count, loads, timings) {
  const worst = (/** @type {string} */ step) =>
    Math.max(...timings.filter((t) => t.label.startsWith(`${step} `)).map((t) => t.toPaint));
  /** @type {Record<string, number>} */
  const measured = {
    coldLoad: median(loads.map((load) => load.firstRow)),
    openNote: worst('open'),
    search: worst('search'),
  };
  return Object.entries(BUDGETS[count] || {}).map(([name, budget]) => ({
    name,
    measured: measured[name],
    budget,
    ok: measured[name] <= budget,
  }));
}

/** @param {Context} context @param {Page} page @param {boolean} withProfiles */
async function measureSession(context, page, withProfiles) {
  const timings = await interact(page);
  const heap = await memory(context, page);
  const cpu = withProfiles ? await profiles(context, page) : [];
  return { timings, heap, cpu };
}

/** @param {number} count @param {boolean} withProfiles */
async function runSize(count, withProfiles) {
  const userDir = join(tmpdir(), `scratchpad-bench-${count}`);
  rmSync(userDir, { recursive: true, force: true });
  try {
    const corpus = await seed(userDir, count);
    const loads = [];
    let session = await coldLoad(userDir);
    loads.push(session.summary);
    for (let i = 1; i < 3; i += 1) {
      await session.context.close();
      session = await coldLoad(userDir);
      loads.push(session.summary);
    }
    const measured = await measureSession(session.context, session.page, withProfiles);
    await session.context.close();
    return { count, corpus, loads, ...measured, scores: score(count, loads, measured.timings) };
  } finally {
    rmSync(userDir, { recursive: true, force: true });
  }
}

/** @param {Awaited<ReturnType<typeof runSize>>} result */
function print(result) {
  console.log(`\n${result.count.toLocaleString('en-US')} notes, ${result.corpus.averageChars} characters on average`);
  for (const s of result.scores) {
    console.log(
      `  ${s.ok ? 'ok  ' : 'OVER'}  ${s.name.padEnd(9)} ${String(s.measured).padStart(8)} ms   budget ${s.budget} ms`,
    );
  }
  console.log(`  cold loads to the first row: ${result.loads.map((load) => load.firstRow).join(', ')} ms`);
  for (const t of result.timings) {
    console.log(
      `  ${t.label.padEnd(26)} ${String(t.toPaint).padStart(8)} ms to paint, longest task ${t.longestTask} ms`,
    );
  }
  const { heapMB, domNodes, listeners } = result.heap;
  console.log(`  memory: ${heapMB} MB heap, ${domNodes} DOM nodes, ${listeners} event listeners`);
  for (const p of result.cpu) console.log(`  profile: ${p.label}, ${p.toPaint} ms\n    ${p.top.join('\n    ')}`);
}

const args = process.argv.slice(2);
const sizes = args.filter((arg) => /^\d+$/.test(arg)).map(Number);
const server = spawn(process.execPath, [join(root, 'scripts/dev-server.mjs'), String(port)], {
  cwd: root,
  stdio: 'ignore',
});
try {
  await waitForServer();
  mkdirSync(outDir, { recursive: true });
  let over = 0;
  for (const count of sizes.length ? sizes : [2000, 10000]) {
    const result = await runSize(count, args.includes('--profile'));
    writeFileSync(join(outDir, `result-${count}.json`), `${JSON.stringify(result, null, 2)}\n`);
    print(result);
    over += result.scores.filter((s) => !s.ok).length;
  }
  console.log(over ? `\n${over} measure(s) over budget.` : '\nEvery measure is within budget.');
  process.exitCode = over ? 1 : 0;
} finally {
  server.kill();
}
