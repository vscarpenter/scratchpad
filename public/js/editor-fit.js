// @ts-check
/* In edit mode the field grows to fit its text and the card scrolls, as it
   does in reading mode, so a long note scrolls like a page. fit() sizes the
   field; revealCaret() scrolls the card just far enough to show the caret
   below the sticky format pill. */
'use strict';
{
  /** @typedef {{ block?: 'nearest' | 'start' }} RevealOptions */
  /** @typedef {{ fit(): void, revealCaret(options?: RevealOptions): void, caretPosition(field: HTMLTextAreaElement, caret: number): { top: number, left: number }, cover(): number }} EditorFitApi */

  // What the mirror copies so its text wraps exactly like the field's.
  const MIRRORED = [
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'line-height',
    'letter-spacing',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'border-top-width',
    'border-right-width',
    'border-bottom-width',
    'border-left-width',
    'box-sizing',
    'tab-size',
  ];

  function field() {
    const node = document.getElementById('note-editor');
    return node instanceof HTMLTextAreaElement ? node : null;
  }

  function card() {
    const node = document.querySelector('.editor-card');
    return node instanceof HTMLElement ? node : null;
  }

  /**
   * The strip at the top of the card that a floating tool covers: the find
   * bar while it's open, otherwise the sticky format pill.
   * @param {HTMLElement} scroller
   */
  function coveredTop(scroller) {
    const find = document.getElementById('find-bar');
    if (find && !find.hidden)
      return Math.max(0, find.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top);
    const pill = document.getElementById('editor-format');
    if (!pill || pill.hidden) return 0;
    return pill.offsetHeight + (parseFloat(getComputedStyle(pill).top) || 0);
  }

  /** Sizes the field to its text and keeps the stage where it was. */
  function fit() {
    const editor = field();
    const scroller = card();
    if (!editor || !scroller || editor.hidden) return;
    const top = scroller.scrollTop;
    // The field also grows to fill the stage, so a short note measures as tall as the stage.
    editor.style.height = 'auto';
    const borders = editor.offsetHeight - editor.clientHeight;
    editor.style.height = editor.scrollHeight + borders + 'px';
    scroller.style.scrollPaddingTop = coveredTop(scroller) + 'px';
    scroller.scrollTop = top;
  }

  /**
   * Where the caret sits in the field's offset parent, measured on a hidden
   * mirror of the field.
   * @param {HTMLTextAreaElement} textarea @param {number} caret
   */
  function caretPosition(textarea, caret) {
    const mirror = document.createElement('div');
    const style = getComputedStyle(textarea);
    for (const name of MIRRORED) mirror.style.setProperty(name, style.getPropertyValue(name));
    Object.assign(mirror.style, {
      position: 'absolute',
      visibility: 'hidden',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'break-word',
      width: textarea.clientWidth + 'px',
    });
    mirror.textContent = textarea.value.slice(0, caret);
    const marker = document.createElement('span');
    marker.textContent = '​';
    mirror.appendChild(marker);
    (textarea.parentElement || document.body).appendChild(mirror);
    const top = marker.offsetTop - textarea.scrollTop;
    const left = marker.offsetLeft;
    mirror.remove();
    return { top: textarea.offsetTop + top, left: textarea.offsetLeft + left };
  }

  /**
   * Scrolls the card just enough to show the caret below the pill, or with
   * block 'start', so the caret's line sits just below the pill.
   * @param {RevealOptions} [options]
   */
  function revealCaret(options) {
    const editor = field();
    const scroller = card();
    if (!editor || !scroller || editor.hidden) return;
    const caret = editor.selectionDirection === 'backward' ? editor.selectionStart : editor.selectionEnd;
    const line = parseFloat(getComputedStyle(editor).lineHeight) || 24;
    const top = caretPosition(editor, caret).top;
    const cover = coveredTop(scroller);
    const start = top - cover;
    if (options && options.block === 'start') scroller.scrollTop = start;
    else if (start < scroller.scrollTop) scroller.scrollTop = start;
    else if (top + line > scroller.scrollTop + scroller.clientHeight)
      scroller.scrollTop = top + line - scroller.clientHeight;
  }

  function init() {
    const editor = field();
    const scroller = card();
    if (!editor || !scroller) return;
    editor.addEventListener('input', () => {
      fit();
      revealCaret();
    });
    // A wider or narrower card rewraps the text, so the field refits.
    new ResizeObserver(() => fit()).observe(scroller);
  }

  init();
  /** @type {Window & typeof globalThis & { ScratchpadEditorFit?: EditorFitApi }} */
  const root = window;
  /** The strip a floating tool covers at the top of the stage. */
  const cover = () => {
    const scroller = card();
    return scroller ? coveredTop(scroller) : 0;
  };

  root.ScratchpadEditorFit = Object.freeze({ fit, revealCaret, caretPosition, cover });
}
