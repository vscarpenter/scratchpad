// @ts-check
/* Keeps a draft of the open edit in IndexedDB, so a closed tab or a crash
   loses at most a couple of seconds of typing, and offers it back later. */
'use strict';
{
  const DEBOUNCE_MS = 350;
  // Steady typing never pauses long enough for the debounce, so a write also
  // lands at least this often while keys keep coming.
  const MAX_WAIT_MS = 2000;
  const SAVED_TITLE = 'You have unsaved changes';
  const AT_RISK =
    "Scratchpad couldn't keep a draft of these edits, so closing this tab would lose them. Save now to keep them.";
  const STORAGE_FULL =
    "This browser's storage is full, so Scratchpad couldn't keep a draft of these edits. Export a backup, then empty Trash to make room.";
  const STALE_NOTE = ' The note has changed since then, so Save will ask before these edits replace it.';

  /** @typedef {{ id: string, title?: string, body?: string, updatedAt: number }} Note */
  /** @typedef {{ noteId: string, title?: string, body?: string, updatedAt: number, baseUpdatedAt?: number }} Draft */
  /**
   * @typedef {{
   *   DB: any,
   *   state: any,
   *   els: Record<string, any>,
   *   getNote(id: string | null): Note | undefined,
   *   isTrashed(note: Note): boolean,
   *   now(): number,
   *   openDialog(dialog: HTMLDialogElement): void,
   *   closeDialog(dialog: HTMLDialogElement): void,
   *   formatFullTimestamp(ms: number): string,
   *   renderEditor(): void,
   *   renderAll(): void,
   *   toast(message: string, opts?: object): unknown,
   *   focusEditor(): void,
   * }} Deps
   */
  /** @typedef {{ init(deps: Deps): void, begin(): Promise<void>, schedule(): void, discardCurrent(): Promise<void>, offerForSelected(): Promise<void> }} DraftsApi */
  /** @typedef {Window & typeof globalThis & { ScratchpadDrafts?: DraftsApi, ScratchpadEditorFit?: { fit(): void } }} DraftsWindow */

  /** @type {DraftsWindow} */
  const root = window;
  /** @type {Deps | null} */
  let deps = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  let pendingSince = 0;
  let atRisk = false;
  let guarded = false;
  // A restored draft that predates the saved note keeps the version it was
  // written from, so every later write of it stays stale until Save settles
  // the conflict. A draft from before base versions gets 0, which no saved
  // version matches.
  /** @type {Map<string, number>} */
  const restoredBases = new Map();

  /** @returns {Deps} */
  function api() {
    if (!deps) throw new Error('ScratchpadDrafts used before init');
    return deps;
  }

  async function persist() {
    const { state, els, DB, getNote, isTrashed, now } = api();
    // A write landing after Save removed the draft would bring the saved text
    // back later as "unsaved edits".
    if (!state.editing || !state.selectedId || state.busy.has('save')) return;
    const note = getNote(state.selectedId);
    if (!note || isTrashed(note)) return;
    const draft = {
      noteId: note.id,
      title: els.titleInput.value.trim(),
      body: els.editor.value,
      updatedAt: now(),
      baseUpdatedAt: baseFor(note, state),
    };
    try {
      await DB.putDraft(draft);
      if (atRisk) clearRisk();
    } catch (error) {
      console.warn('Draft persistence failed', error);
      showRisk(error);
    }
  }

  /** @param {Note} note @param {any} state */
  function baseFor(note, state) {
    if (!state.externalChanges.has(note.id)) restoredBases.delete(note.id);
    return restoredBases.get(note.id) ?? note.updatedAt;
  }

  /** @param {unknown} error */
  function showRisk(error) {
    const { els, DB, toast } = api();
    const message = DB.isQuotaError(error) ? STORAGE_FULL : AT_RISK;
    els.dirtyIndicator.dataset.draft = 'at-risk';
    els.dirtyIndicator.title = message;
    setLabel('Unsaved, at risk');
    if (!atRisk) toast(message, { tone: 'error' });
    atRisk = true;
  }

  function clearRisk() {
    const indicator = api().els.dirtyIndicator;
    atRisk = false;
    delete indicator.dataset.draft;
    indicator.title = SAVED_TITLE;
    setLabel('Unsaved');
  }

  /** @param {string} text */
  function setLabel(text) {
    const label = api().els.dirtyIndicator.querySelector('.dirty-indicator-label');
    if (label) label.textContent = text;
  }

  function cancelPending() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  /** The first change of an edit: drop any earlier warning and write now. */
  function begin() {
    cancelPending();
    clearRisk();
    guard();
    return persist();
  }

  function schedule() {
    const time = api().now();
    if (!timer) pendingSince = time;
    cancelPending();
    const wait = Math.min(DEBOUNCE_MS, Math.max(0, pendingSince + MAX_WAIT_MS - time));
    timer = setTimeout(flush, wait);
    guard();
  }

  function flush() {
    if (!timer) return;
    cancelPending();
    persist();
  }

  // Registered only while edits are unsaved: a standing beforeunload listener
  // can keep a browser from putting the page in its back-forward cache.
  function guard() {
    if (guarded) return;
    guarded = true;
    root.addEventListener('beforeunload', warnBeforeLeaving);
  }

  function release() {
    if (!guarded) return;
    guarded = false;
    root.removeEventListener('beforeunload', warnBeforeLeaving);
  }

  function hasUnsavedEdits() {
    const { state } = api();
    return !!(state.editing && state.dirty);
  }

  /** @param {Event} event */
  function warnBeforeLeaving(event) {
    if (hasUnsavedEdits()) event.preventDefault();
    else release();
  }

  // A hidden page may never be shown again, so the pending write goes now.
  function onPageHidden() {
    flush();
    if (!hasUnsavedEdits()) release();
  }

  async function discardCurrent() {
    const { state, getNote, DB } = api();
    cancelPending();
    const note = getNote(state.selectedId);
    if (!note) return;
    await DB.removeDraft(note.id);
  }

  /** @param {Draft} draft @param {Note} note */
  function differs(draft, note) {
    return (draft.title || '') !== (note.title || '') || (draft.body || '') !== (note.body || '');
  }

  // The note moved on after the draft began: another tab saved, or a pin,
  // move, or linked-folder read wrote it. Older drafts carry no base, so
  // their timestamps are the best evidence left.
  /** @param {Draft} draft @param {Note} note */
  function isStale(draft, note) {
    if (typeof draft.baseUpdatedAt === 'number') return draft.baseUpdatedAt !== note.updatedAt;
    return draft.updatedAt <= note.updatedAt;
  }

  async function offerForSelected() {
    const { state, els, DB, getNote, isTrashed, formatFullTimestamp, openDialog, renderAll } = api();
    const note = getNote(state.selectedId);
    if (!note || isTrashed(note) || state.editing || state.promptedDrafts.has(note.id)) return;
    /** @type {Draft | undefined} */
    const draft = await DB.getDraft(note.id);
    if (!draft || !Number.isFinite(draft.updatedAt) || !differs(draft, note)) return;
    state.promptedDrafts.add(note.id);
    const stale = isStale(draft, note);
    els.draftDialogCopy.textContent =
      'Scratchpad found unsaved edits from ' + formatFullTimestamp(draft.updatedAt) + '.' + (stale ? STALE_NOTE : '');
    openDialog(els.draftDialog);
    const decision = await waitForDecision();
    if (decision === 'restore') restore(note, draft, stale);
    else if (decision === 'discard') {
      await DB.removeDraft(note.id);
      renderAll();
    } else state.promptedDrafts.delete(note.id);
  }

  /** @param {Note} note @param {Draft} draft @param {boolean} stale */
  function restore(note, draft, stale) {
    const { state, els, renderEditor, focusEditor } = api();
    state.view = 'active';
    state.selectedId = note.id;
    state.editing = true;
    state.dirty = true;
    // Save's conflict check then asks before these edits replace the newer note.
    if (stale) {
      state.externalChanges.add(note.id);
      restoredBases.set(note.id, typeof draft.baseUpdatedAt === 'number' ? draft.baseUpdatedAt : 0);
    }
    renderEditor();
    els.titleInput.value = draft.title || '';
    els.editor.value = draft.body || '';
    if (root.ScratchpadEditorFit) root.ScratchpadEditorFit.fit();
    els.dirtyIndicator.hidden = false;
    guard();
    focusEditor();
  }

  /** @returns {Promise<'restore' | 'discard' | null>} */
  function waitForDecision() {
    const { els, closeDialog } = api();
    return new Promise((resolve) => {
      /** @type {'restore' | 'discard' | null} */
      let decided = null;
      const onRestore = () => {
        decided = 'restore';
        closeDialog(els.draftDialog);
      };
      const onDiscard = () => {
        decided = 'discard';
        closeDialog(els.draftDialog);
      };
      const onClose = () => {
        els.restoreDraft.removeEventListener('click', onRestore);
        els.discardDraft.removeEventListener('click', onDiscard);
        resolve(decided);
      };
      els.restoreDraft.addEventListener('click', onRestore, { once: true });
      els.discardDraft.addEventListener('click', onDiscard, { once: true });
      els.draftDialog.addEventListener('close', onClose, { once: true });
    });
  }

  /** @param {Deps} nextDeps */
  function init(nextDeps) {
    deps = nextDeps;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') onPageHidden();
    });
    root.addEventListener('pagehide', onPageHidden);
  }

  root.ScratchpadDrafts = { init, begin, schedule, discardCurrent, offerForSelected };
}
