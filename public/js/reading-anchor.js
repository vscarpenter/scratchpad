// @ts-check
/* Maps the reading view to the Markdown, so Edit starts where you were
   reading. Each top-level Markdown block renders as one top-level element,
   so block N on screen is token N in the source. When the counts disagree
   (raw HTML that DOMPurify strips, for one), the reading view's scroll
   fraction becomes the same fraction of the source's lines. */
'use strict';
{
  /**
   * caret: where Edit puts the caret. end: where the text on screen ends.
   * offset: how far below the stage's top that text sat. atTop: the reader
   * hadn't scrolled, so the stage starts at the top.
   * @typedef {{ caret: number, end: number, offset: number, atTop: boolean }} Anchor
   */
  /** @typedef {{ type: string, raw: string }} Token */
  /** @typedef {{ start: number, end: number }} Span */
  /** @typedef {Window & typeof globalThis & { marked?: { lexer(src: string): Token[] }, ScratchpadReadingAnchor?: { capture(rendered: HTMLElement, card: HTMLElement, body: string): Anchor | null } }} AnchorWindow */

  /** @type {AnchorWindow} */
  const root = window;
  // Tokens that render nothing of their own.
  const SILENT = new Set(['space', 'def']);

  /**
   * Where each rendered block starts and ends in the source, or null when the
   * lexer's tokens don't account for every character.
   * @param {string} body @returns {Span[] | null}
   */
  function blockSpans(body) {
    if (!root.marked) return null;
    /** @type {Span[]} */
    const spans = [];
    let at = 0;
    for (const token of root.marked.lexer(body)) {
      if (!SILENT.has(token.type)) spans.push({ start: at, end: at + token.raw.length });
      at += token.raw.length;
    }
    return at === body.length ? spans : null;
  }

  /**
   * The first block whose top is on screen, or the block the top of the
   * screen cuts through when the next top is below the screen.
   * @param {Element[]} blocks @param {number} top @param {number} bottom
   */
  function firstVisible(blocks, top, bottom) {
    let cut = -1;
    for (let i = 0; i < blocks.length; i += 1) {
      const box = blocks[i].getBoundingClientRect();
      if (box.top >= top) return box.top < bottom || cut < 0 ? i : cut;
      if (box.bottom > top) cut = i;
    }
    return cut;
  }

  /** @param {HTMLElement} rendered @param {HTMLElement} card @param {string} body @returns {Anchor | null} */
  function byBlocks(rendered, card, body) {
    const spans = blockSpans(body);
    const blocks = Array.from(rendered.children);
    if (!spans || !spans.length || spans.length !== blocks.length) return null;
    const box = card.getBoundingClientRect();
    const first = firstVisible(blocks, box.top, box.bottom);
    if (first < 0) return null;
    let last = first;
    while (last + 1 < blocks.length && blocks[last + 1].getBoundingClientRect().top < box.bottom) last += 1;
    const offset = blocks[first].getBoundingClientRect().top - box.top;
    return { caret: spans[first].start, end: spans[last].end, offset, atTop: false };
  }

  /** @param {HTMLElement} card @param {string} body @returns {Anchor} */
  function byProportion(card, body) {
    const lines = body.split('\n');
    const lineAt = (/** @type {number} */ fraction) =>
      Math.min(lines.length - 1, Math.max(0, Math.round(fraction * (lines.length - 1))));
    const startOf = (/** @type {number} */ line) =>
      lines.slice(0, line).reduce((sum, text) => sum + text.length + 1, 0);
    const range = card.scrollHeight - card.clientHeight;
    const first = lineAt(range > 0 ? card.scrollTop / range : 0);
    const last = lineAt(card.scrollHeight > 0 ? (card.scrollTop + card.clientHeight) / card.scrollHeight : 1);
    return { caret: startOf(first), end: startOf(last) + lines[last].length, offset: 0, atTop: false };
  }

  /**
   * Where Edit should start, read from the reading view before it hides.
   * @param {HTMLElement} rendered @param {HTMLElement} card @param {string} body @returns {Anchor | null}
   */
  function capture(rendered, card, body) {
    if (rendered.hidden || !body) return null;
    const anchor = byBlocks(rendered, card, body) || byProportion(card, body);
    // At the top of a note nothing changes: the caret and the stage start at the top.
    return card.scrollTop > 0 ? anchor : { ...anchor, caret: 0, atTop: true };
  }

  root.ScratchpadReadingAnchor = Object.freeze({ capture });
}
