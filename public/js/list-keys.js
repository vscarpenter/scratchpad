// @ts-check
/* Moves keyboard focus through the note list. The list is one Tab stop: the
   open note's row, or the first. Arrow keys, j and k, and Home and End move
   between rows without opening anything, and focus finds its row again when
   the list re-renders under it. */
'use strict';
{
  /** @typedef {{ init(list: HTMLElement, input: HTMLInputElement): void, settle(): void }} ListKeysApi */
  /** @typedef {{ element: HTMLElement, id: string, index: number }} Focused */

  const CONTROLS = '.note-row-open, .note-row.is-bulk input[type="checkbox"]';
  /** @type {Record<string, number>} */
  const STEPS = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 };

  /** @type {HTMLElement | null} */
  let list = null;
  /** @type {HTMLInputElement | null} */
  let input = null;
  /** @type {Focused | null} */
  let focused = null;

  /** Row controls in list order, leaving out rows a collapsed group hides. */
  function controls() {
    if (!list) return [];
    const all = /** @type {HTMLElement[]} */ (Array.from(list.querySelectorAll(CONTROLS)));
    return all.filter((item) => item.getClientRects().length > 0);
  }

  /** @param {HTMLElement} item */
  const rowId = (item) => item.closest('.note-row')?.getAttribute('data-id') || '';

  /** @param {HTMLElement[]} items @param {HTMLElement} target */
  function rove(items, target) {
    for (const item of items) item.tabIndex = item === target ? 0 : -1;
  }

  /** @param {HTMLElement[]} items @param {string} key @param {number} index */
  function targetFor(items, key, index) {
    if (key === 'Home') return items[0];
    if (key === 'End') return items[items.length - 1];
    return items[index + STEPS[key]];
  }

  /** @param {KeyboardEvent} event */
  function onKey(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!(event.key in STEPS) && event.key !== 'Home' && event.key !== 'End') return;
    const items = controls();
    const index = items.indexOf(/** @type {HTMLElement} */ (event.target));
    if (index < 0) return;
    event.preventDefault();
    const next = targetFor(items, event.key, index);
    if (next) {
      rove(items, next);
      next.focus();
    } else if (input && list && list.querySelector('.note-row.is-search-result')) {
      // Past either end of the search results, the keys return to the query.
      input.focus();
    }
  }

  /** @param {FocusEvent} event */
  function onFocusIn(event) {
    const item = /** @type {HTMLElement} */ (event.target);
    if (!item.matches(CONTROLS)) return;
    focused = { element: item, id: rowId(item), index: controls().indexOf(item) };
  }

  // A row's place is let go only when someone moves on: focus lands outside
  // the list, or a pointer goes down anywhere. focusout can't tell, because
  // Chromium fires it while a re-render removes the row and WebKit doesn't.
  /** @param {Event} event */
  function onMovedOn(event) {
    if (event.type === 'pointerdown' || !list || !list.contains(/** @type {Node} */ (event.target))) focused = null;
  }

  /** @param {HTMLElement[]} items */
  function restoreTarget(items) {
    if (!focused) return null;
    const active = document.activeElement;
    if (focused.element.isConnected || (active && active !== document.body)) return null;
    const { id, index } = focused;
    return items.find((item) => rowId(item) === id) || items[Math.min(index, items.length - 1)];
  }

  /** Called after each list render: one Tab stop, and focus back on its row. */
  function settle() {
    if (!list) return;
    for (const tag of list.querySelectorAll('.note-row-tag')) /** @type {HTMLElement} */ (tag).tabIndex = -1;
    const items = controls();
    if (!items.length) return;
    const restored = restoreTarget(items);
    const home = items.find((item) => item.closest('.note-row.is-active')) || items[0];
    rove(items, restored || home);
    if (restored) restored.focus();
  }

  /** @param {HTMLElement} nextList @param {HTMLInputElement} nextInput */
  function init(nextList, nextInput) {
    list = nextList;
    input = nextInput;
    list.addEventListener('keydown', onKey);
    list.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusin', onMovedOn);
    document.addEventListener('pointerdown', onMovedOn, true);
  }

  /** @type {Window & typeof globalThis & { ScratchpadListKeys?: ListKeysApi }} */
  const root = window;
  root.ScratchpadListKeys = Object.freeze({ init, settle });
}
