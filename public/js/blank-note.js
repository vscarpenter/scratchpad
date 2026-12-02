// @ts-check
/* Makes the blank note behind New note, and deletes it if it's left blank.
   The note is stored as soon as it's made, so Save's conflict check has a
   record to compare against. Once the selection moves off a note nobody
   wrote in, it goes, so it can't linger in the list as "Untitled note." */
'use strict';
{
  /** @typedef {Record<string, any> & { id: string, title: string, body: string, createdAt: number, updatedAt: number }} Note */
  /** @typedef {(stored: Note | undefined, draft: unknown) => boolean} DeleteGuard */
  /** @typedef {{ state: { notes: Note[], selectedId: string | null }, uuid(): string, now(): number, deleteNoteRecord(id: string, onlyIf: DeleteGuard): Promise<unknown>, refreshNoteFromDatabase(id: string, deleted: boolean): Promise<unknown> }} Deps */
  /** @typedef {{ init(deps: Deps): void, create(folderId: string | null): Note, settle(): void }} BlankNoteApi */
  /** @typedef {{ noteChanged(note: { id: string }): void }} LinkedFolderApi */
  /** @typedef {Window & typeof globalThis & { ScratchpadBlankNote?: BlankNoteApi, ScratchpadLinkedFolder?: LinkedFolderApi }} BlankNoteWindow */

  /** @type {BlankNoteWindow} */
  const root = window;
  /** @type {Deps | null} */
  let deps = null;
  /** Notes this tab made that the selection hasn't left yet. */
  const fresh = new Set();

  /**
   * @param {string | null} folderId
   * @returns {Note}
   */
  function create(folderId) {
    if (!deps) throw new Error('ScratchpadBlankNote used before init');
    const t = deps.now();
    const note = {
      id: deps.uuid(),
      title: '',
      body: '',
      tags: [],
      pinned: false,
      folderId,
      createdAt: t,
      updatedAt: t,
      archivedAt: null,
      deletedAt: null,
      lastDraftAt: null,
    };
    fresh.add(note.id);
    return note;
  }

  /**
   * Any write since it was made, a save or a pin, moves updatedAt.
   * @param {Note} note
   */
  const untouched = (note) => !note.title && !note.body && note.updatedAt === note.createdAt;

  /**
   * This tab's copy can lag: another tab may have saved the note or left a draft in it.
   * The delete checks the stored note and draft itself, and a kept note returns to the list.
   * @param {Deps} api @param {string} id
   */
  async function discard(api, id) {
    try {
      await api.deleteNoteRecord(id, (stored, draft) => !!stored && untouched(stored) && !draft);
      await api.refreshNoteFromDatabase(id, false);
      // A deleted note's file goes with it; a kept note's file stays in step.
      if (root.ScratchpadLinkedFolder) root.ScratchpadLinkedFolder.noteChanged({ id });
    } catch (error) {
      console.warn('Scratchpad could not discard a blank note.', error);
    }
  }

  /** Runs on every render, so each way of leaving a note is covered. */
  function settle() {
    if (!deps) return;
    const api = deps;
    for (const id of fresh) {
      if (id === api.state.selectedId) continue;
      fresh.delete(id);
      const note = api.state.notes.find((item) => item.id === id);
      if (!note || !untouched(note)) continue;
      api.state.notes = api.state.notes.filter((item) => item.id !== id);
      void discard(api, id);
    }
  }

  /** @param {Deps} nextDeps */
  function init(nextDeps) {
    deps = nextDeps;
  }

  root.ScratchpadBlankNote = { init, create, settle };
}
