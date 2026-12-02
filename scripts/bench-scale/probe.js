// @ts-check
/* Runs in the page before the app does. It records long tasks and the moment
   the first note row appears, and window.__bench runs one named interaction
   and times it to the DOM change that ends it and to the next paint. */
'use strict';
{
  const root = /** @type {any} */ (window);
  /** @type {{ start: number, duration: number }[]} */
  const longTasks = [];
  /** @type {{ firstRow?: number }} */
  const marks = {};
  /** @param {number} ms */
  const round = (ms) => Math.round(ms * 10) / 10;
  /** @param {string} id */
  const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

  localStorage.setItem('scratchpad-visited', '1');
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) longTasks.push({ start: entry.startTime, duration: entry.duration });
  }).observe({ type: 'longtask', buffered: true });
  new MutationObserver(() => {
    if (!marks.firstRow && document.querySelector('#note-list .note-row')) marks.firstRow = performance.now();
  }).observe(document, { subtree: true, childList: true });

  /** A frame, then a task after it: by then the browser has painted. */
  const afterPaint = () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => {
        const channel = new MessageChannel();
        channel.port1.onmessage = resolve;
        channel.port2.postMessage(0);
      }),
    );

  /** @param {() => boolean} done @param {string} label */
  function until(done, label) {
    return new Promise((resolve, reject) => {
      const observer = new MutationObserver(check);
      const timer = setTimeout(() => {
        observer.disconnect();
        reject(new Error(`Timed out: ${label}`));
      }, 120_000);
      function check() {
        if (!done()) return;
        clearTimeout(timer);
        observer.disconnect();
        resolve(undefined);
      }
      observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
      check();
    });
  }

  /** @param {string} label @param {[() => unknown, () => boolean]} step */
  async function measure(label, [act, done]) {
    const first = longTasks.length;
    const start = performance.now();
    await act();
    await until(done, label);
    const toDom = performance.now() - start;
    await afterPaint();
    const toPaint = performance.now() - start;
    // Long-task entries arrive a little after the task ends.
    await new Promise((resolve) => setTimeout(resolve, 60));
    const tasks = longTasks.slice(first).filter((task) => task.start >= start - 1);
    const longestTask = Math.max(0, ...tasks.map((task) => task.duration));
    return { label, toDom: round(toDom), toPaint: round(toPaint), longestTask: round(longestTask) };
  }

  /** @param {string} query */
  function typeSearch(query) {
    const search = /** @type {HTMLInputElement} */ (byId('search'));
    search.focus();
    search.value = query;
    search.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /**
   * A change notice from another tab re-renders the list and opens nothing.
   * @param {string} id @returns {[() => void, () => boolean]}
   */
  function crossTab(id) {
    let rendered = false;
    const act = () => {
      new MutationObserver((_, observer) => {
        rendered = true;
        observer.disconnect();
      }).observe(byId('note-list'), { childList: true });
      const channel = new BroadcastChannel('scratchpad-notes');
      channel.postMessage({ type: 'note-changed', noteId: id, source: 'bench' });
      channel.close();
    };
    return [act, () => rendered];
  }

  /**
   * Types one character so Save has something to store, then saves and leaves edit mode.
   * @returns {[() => void, () => boolean]}
   */
  function save() {
    const act = () => {
      const editor = /** @type {HTMLTextAreaElement} */ (byId('note-editor'));
      editor.setRangeText(' x', editor.value.length, editor.value.length, 'end');
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'x' }));
      byId('save-btn').click();
    };
    return [act, () => byId('save-btn').hidden === true];
  }

  /** @type {Record<string, (arg: string) => [() => unknown, () => boolean]>} */
  const steps = {
    crossTab,
    open: (id) => [
      () => /** @type {HTMLElement} */ (document.querySelector(`.note-row[data-id="${id}"] .note-row-open`)).click(),
      () => !byId('note-rendered').hidden && !!document.querySelector(`.note-row.is-active[data-id="${id}"]`),
    ],
    search: (query) => [() => typeSearch(query), () => byId('search-status').textContent !== ''],
    clearSearch: () => [() => typeSearch(''), () => byId('search-status').textContent === ''],
    edit: () => [() => byId('edit-btn').click(), () => !byId('note-editor').hidden],
    save,
    home: () => [() => byId('nav-home').click(), () => !byId('home-desk').hidden],
  };

  /** True once no long task has run for `ms` since the first row appeared. @param {number} ms */
  function quiet(ms) {
    const last = longTasks.at(-1);
    const busyUntil = last ? last.start + last.duration : 0;
    return !!marks.firstRow && performance.now() - Math.max(busyUntil, marks.firstRow) > ms;
  }

  function loadSummary() {
    const blocking = longTasks.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0);
    return {
      firstRow: round(marks.firstRow || 0),
      longestTask: round(Math.max(0, ...longTasks.map((task) => task.duration))),
      totalBlocking: round(blocking),
      rows: document.querySelectorAll('#note-list .note-row').length,
    };
  }

  root.__bench = {
    /** @param {string} name @param {string} [arg] */
    run: (name, arg = '') => measure(arg ? `${name} ${arg}` : name, steps[name](arg)),
    quiet,
    loadSummary,
  };
}
