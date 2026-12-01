// @ts-check
/* Writes a note's metadata (pin, archive, trash, folder, tags, title) by
   reading the stored record and changing only those fields, inside one
   transaction. A copy held in memory can be older than what another tab
   saved, so it never gets written back whole. */
'use strict';
{
  /** @typedef {Record<string, any> & { id: string, updatedAt: number }} Note */
  /** @typedef {(stored: Note) => Record<string, any> | null} Change */
  /** @typedef {{ written: Note[], missing: string[] }} PatchResult */
  /** @typedef {{ DB: any, normalize(raw: unknown): Note }} Deps */
  /** @typedef {{ init(deps: Deps): void, patch(ids: string[], change: Change): Promise<PatchResult> }} NotePatchApi */
  /** @typedef {Window & typeof globalThis & { ScratchpadNotePatch?: NotePatchApi }} NotePatchWindow */

  /** @type {NotePatchWindow} */
  const root = window;
  /** @type {Deps | null} */
  let deps = null;

  /**
   * A bumped version always lands past the stored one, so another tab's
   * compare-and-put notices this write even when the clocks disagree.
   * @param {Note} stored
   * @param {Record<string, any>} fields
   * @returns {Note}
   */
  function merge(stored, fields) {
    const next = { ...stored, ...fields };
    if ('updatedAt' in fields) next.updatedAt = Math.max(fields.updatedAt, stored.updatedAt + 1);
    return next;
  }

  /**
   * Hands each stored note to `change`, which returns the fields to set, or
   * null to leave that note alone. Resolves once the transaction commits.
   * Ids with no stored note (deleted in another tab) come back as missing
   * and are never recreated.
   * @param {string[]} ids
   * @param {Change} change
   * @returns {Promise<PatchResult>}
   */
  async function patch(ids, change) {
    if (!deps) throw new Error('ScratchpadNotePatch.init() has not run');
    const { DB, normalize } = deps;
    const store = await DB.tx('notes', 'readwrite');
    const done = DB.transactionDone(store.transaction);
    /** @type {PatchResult} */
    const result = { written: [], missing: [] };
    for (const id of ids) {
      const request = store.get(id);
      request.onsuccess = () => {
        if (!request.result) return void result.missing.push(id);
        const stored = normalize(request.result);
        const fields = change(stored);
        if (!fields) return;
        const next = merge(stored, fields);
        store.put(next);
        result.written.push(next);
      };
    }
    await done;
    return result;
  }

  /** @param {Deps} nextDeps */
  function init(nextDeps) {
    deps = nextDeps;
  }

  root.ScratchpadNotePatch = { init, patch };
}
