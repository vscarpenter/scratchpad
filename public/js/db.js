/* Scratchpad: IndexedDB layer. Exposes window.ScratchpadDB with promise-based CRUD. */
(function () {
  'use strict';

  const DB_NAME = 'scratchpad';
  const DB_VERSION = 5;
  // [store, keyPath, indexes]. Presence checks keep the upgrade idempotent
  // from any earlier version, so there are no per-version branches.
  const SCHEMA = [
    ['notes', 'id', ['updatedAt', 'deletedAt']],
    ['drafts', 'noteId', ['updatedAt']],
    ['revisions', 'id', ['noteId', 'updatedAt']],
    ['folders', 'id', []],
    ['shares', 'id', ['noteId', 'expiresAt']],
    ['attachments', 'id', ['noteId']],
    ['settings', 'key', []],
  ];
  const STORES = Object.fromEntries(SCHEMA.map(([name]) => [name, name]));

  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      // A failed open must not latch: reset the cache so the next call can
      // retry once the transient condition (another tab holding an old
      // version, a permission prompt) has cleared.
      let settled = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        dbPromise = null;
        reject(error);
      };
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const [name, keyPath, indexes] of SCHEMA) {
          const store = db.objectStoreNames.contains(name)
            ? req.transaction.objectStore(name)
            : db.createObjectStore(name, { keyPath });
          for (const index of indexes) if (!store.indexNames.contains(index)) store.createIndex(index, index);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        // Yield to a future version bump: without this handler an open tab
        // blocks another tab's upgrade forever, and that tab latches
        // onblocked. The next call here reopens at the new version.
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        // The browser can close a failing connection itself. Reopen on the next call.
        db.onclose = () => {
          dbPromise = null;
        };
        if (settled) {
          // Late success after onblocked already rejected: nobody holds this
          // promise anymore, so just release the connection.
          db.close();
          return;
        }
        settled = true;
        resolve(db);
      };
      req.onerror = () => fail(req.error);
      req.onblocked = () => fail(new Error('IndexedDB open blocked'));
    });
    return dbPromise;
  }

  function tx(storeName, mode) {
    return open().then((db) => db.transaction(storeName, mode).objectStore(storeName));
  }

  function reqToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  // A request error bubbles to the transaction while transaction.error is
  // still null -- the real error is only assigned by the later abort steps.
  // Latch it in onerror and reject from onabort so callers see the cause
  // (QuotaExceededError, most importantly) instead of null.
  function transactionDone(t) {
    return new Promise((resolve, reject) => {
      let failure = null;
      t.oncomplete = () => resolve();
      t.onerror = () => {
        if (!failure && t.error) failure = t.error;
      };
      t.onabort = () => reject(failure || t.error || new Error('IndexedDB transaction aborted'));
    });
  }

  // Resolve a write only once its transaction commits. A request can succeed
  // and the commit still abort, and the caller has to hear about that.
  async function write(storeName, operation) {
    const db = await open();
    const t = db.transaction(storeName, 'readwrite');
    const request = operation(t.objectStore(storeName));
    await transactionDone(t);
    return request.result;
  }

  function isQuotaError(error) {
    return !!error && error.name === 'QuotaExceededError';
  }

  async function getAll() {
    const store = await tx(STORES.notes, 'readonly');
    return reqToPromise(store.getAll());
  }

  async function get(id) {
    const store = await tx(STORES.notes, 'readonly');
    return reqToPromise(store.get(id));
  }

  function put(note) {
    return write(STORES.notes, (store) => store.put(note));
  }

  // Compare-and-put in one transaction: the write commits only when the
  // stored record's updatedAt still matches what the caller read, and never
  // resurrects a record another tab deleted. Returns whether it wrote.
  async function putIfUnchanged(note, expectedUpdatedAt) {
    const db = await open();
    const t = db.transaction(STORES.notes, 'readwrite');
    const store = t.objectStore(STORES.notes);
    let committed = false;
    const req = store.get(note.id);
    req.onsuccess = () => {
      const current = req.result;
      if (current && current.updatedAt === expectedUpdatedAt) {
        store.put(note);
        committed = true;
      }
    };
    await transactionDone(t);
    return committed;
  }

  function remove(id) {
    return write(STORES.notes, (store) => store.delete(id));
  }

  function clear() {
    return write(STORES.notes, (store) => store.clear());
  }

  // One transaction per batch, so a failed import or restore writes none of it.
  async function putAll(storeName, rows) {
    const db = await open();
    const t = db.transaction(storeName, 'readwrite');
    const store = t.objectStore(storeName);
    for (const row of rows) store.put(row);
    return transactionDone(t);
  }
  const bulkPut = (notes) => putAll(STORES.notes, notes);

  // Notes with no deletedAt stay out of its index, so this reads only Trash, not every note.
  async function getTrashedBefore(cutoff) {
    const store = await tx(STORES.notes, 'readonly');
    return reqToPromise(store.index('deletedAt').getAll(IDBKeyRange.upperBound(cutoff, true)));
  }

  async function getDraft(noteId) {
    const store = await tx(STORES.drafts, 'readonly');
    return reqToPromise(store.get(noteId));
  }

  function putDraft(draft) {
    return write(STORES.drafts, (store) => store.put(draft));
  }

  function removeDraft(noteId) {
    return write(STORES.drafts, (store) => store.delete(noteId));
  }

  async function getAllDrafts() {
    const store = await tx(STORES.drafts, 'readonly');
    return reqToPromise(store.getAll());
  }

  async function getAllFolders() {
    const store = await tx(STORES.folders, 'readonly');
    return reqToPromise(store.getAll());
  }

  function putFolder(folder) {
    return write(STORES.folders, (store) => store.put(folder));
  }

  function removeFolder(id) {
    return write(STORES.folders, (store) => store.delete(id));
  }

  const bulkPutFolders = (folders) => putAll(STORES.folders, folders);

  async function getRevisions(noteId) {
    const store = await tx(STORES.revisions, 'readonly');
    const rows = await reqToPromise(store.index('noteId').getAll(noteId));
    return (rows || []).sort((a, b) => b.savedAt - a.savedAt);
  }

  function putRevision(revision) {
    return write(STORES.revisions, (store) => store.put(revision));
  }

  async function pruneRevisions(noteId, keep) {
    const db = await open();
    const t = db.transaction(STORES.revisions, 'readwrite');
    const store = t.objectStore(STORES.revisions);
    const index = store.index('noteId');
    const req = index.getAll(noteId);
    req.onsuccess = () => {
      const rows = (req.result || []).sort((a, b) => b.savedAt - a.savedAt);
      for (const rev of rows.slice(keep)) store.delete(rev.id);
    };
    return transactionDone(t);
  }

  async function getAllRevisions() {
    const store = await tx(STORES.revisions, 'readonly');
    return reqToPromise(store.getAll());
  }

  const bulkPutRevisions = (revisions) => putAll(STORES.revisions, revisions);

  async function importRecords(notes, revisions, revisionLimit, folders, attachments) {
    folders = Array.isArray(folders) ? folders : [];
    const db = await open();
    return new Promise((resolve, reject) => {
      let failure = null;
      let t;
      try {
        t = db.transaction([STORES.notes, STORES.revisions, STORES.folders, STORES.attachments], 'readwrite');
      } catch (error) {
        reject(error);
        return;
      }
      const abortWith = (error) => {
        if (!failure) failure = error;
        try {
          t.abort();
        } catch (abortError) {
          reject(failure || abortError);
        }
      };
      t.oncomplete = () => resolve();
      t.onerror = () => {
        if (!failure && t.error) failure = t.error;
      };
      t.onabort = () => reject(failure || t.error || new Error('IndexedDB import aborted'));

      try {
        const noteStore = t.objectStore(STORES.notes);
        const revisionStore = t.objectStore(STORES.revisions);
        for (const note of notes) noteStore.put(note);
        for (const revision of revisions) revisionStore.put(revision);
        const folderStore = t.objectStore(STORES.folders);
        for (const folder of folders) folderStore.put(folder);
        const attachmentStore = t.objectStore(STORES.attachments);
        for (const attachment of attachments || []) attachmentStore.put(attachment);

        const keep = Math.max(0, Number.isFinite(revisionLimit) ? revisionLimit : 0);
        const noteIds = new Set(revisions.map((revision) => revision.noteId));
        for (const noteId of noteIds) {
          const request = revisionStore.index('noteId').getAll(noteId);
          request.onsuccess = () => {
            try {
              const rows = (request.result || []).sort((a, b) => b.savedAt - a.savedAt);
              for (const revision of rows.slice(keep)) revisionStore.delete(revision.id);
            } catch (error) {
              abortWith(error);
            }
          };
        }
      } catch (error) {
        abortWith(error);
      }
    });
  }

  function deleteByNoteId(t, storeName, noteId) {
    const store = t.objectStore(storeName);
    const req = store.index('noteId').getAll(noteId);
    req.onsuccess = () => {
      for (const row of req.result || []) store.delete(row.id);
    };
  }

  // onlyIf sees the stored note and its draft inside the delete's own transaction,
  // so no other tab can write between that check and the delete. Resolves whether it deleted.
  async function deleteNoteEverywhere(noteId, onlyIf = () => true) {
    const db = await open();
    const t = db.transaction(
      [STORES.notes, STORES.drafts, STORES.revisions, STORES.shares, STORES.attachments],
      'readwrite',
    );
    const note = t.objectStore(STORES.notes).get(noteId);
    const draft = t.objectStore(STORES.drafts).get(noteId);
    let deleted = false;
    draft.onsuccess = () => {
      deleted = onlyIf(note.result, draft.result);
      if (!deleted) return;
      t.objectStore(STORES.notes).delete(noteId);
      t.objectStore(STORES.drafts).delete(noteId);
      // Local share rows only. Revoking the shares themselves is a network call
      // the caller makes first; a deletion must not be blocked by a failed revoke.
      for (const name of [STORES.revisions, STORES.shares, STORES.attachments]) deleteByNoteId(t, name, noteId);
    };
    await transactionDone(t);
    return deleted;
  }

  // -------- Shares --------
  // One row per live share link. Holds the only copy of that share's decryption
  // key and revoke token: without the row the link can never be redisplayed or
  // revoked, only waited out.

  async function getSharesForNote(noteId) {
    const store = await tx(STORES.shares, 'readonly');
    return reqToPromise(store.index('noteId').getAll(noteId));
  }

  async function getAllShares() {
    const store = await tx(STORES.shares, 'readonly');
    return reqToPromise(store.getAll());
  }

  function putShare(share) {
    return write(STORES.shares, (store) => store.put(share));
  }

  function removeShare(id) {
    return write(STORES.shares, (store) => store.delete(id));
  }

  async function removeSharesForNote(noteId) {
    const db = await open();
    const t = db.transaction(STORES.shares, 'readwrite');
    const store = t.objectStore(STORES.shares);
    const req = store.index('noteId').getAll(noteId);
    req.onsuccess = () => {
      for (const share of req.result || []) store.delete(share.id);
    };
    return transactionDone(t);
  }

  async function pruneExpiredShares(now) {
    const db = await open();
    const t = db.transaction(STORES.shares, 'readwrite');
    const store = t.objectStore(STORES.shares);
    // Upper bound is exclusive: a share expiring exactly now is not yet dead.
    const req = store.index('expiresAt').getAll(IDBKeyRange.upperBound(now, true));
    let removed = [];
    req.onsuccess = () => {
      removed = req.result || [];
      for (const share of removed) store.delete(share.id);
    };
    await transactionDone(t);
    return removed;
  }

  async function clearAllStores() {
    const db = await open();
    const names = Object.values(STORES);
    const t = db.transaction(names, 'readwrite');
    for (const name of names) t.objectStore(name).clear();
    return transactionDone(t);
  }

  window.ScratchpadDB = {
    getAll,
    getTrashedBefore,
    get,
    put,
    putIfUnchanged,
    remove,
    clear,
    bulkPut,
    getDraft,
    putDraft,
    removeDraft,
    getAllDrafts,
    getAllFolders,
    putFolder,
    removeFolder,
    bulkPutFolders,
    getRevisions,
    putRevision,
    pruneRevisions,
    getAllRevisions,
    bulkPutRevisions,
    importRecords,
    deleteNoteEverywhere,
    clearAllStores,
    getSharesForNote,
    getAllShares,
    putShare,
    removeShare,
    removeSharesForNote,
    pruneExpiredShares,
    tx,
    reqToPromise,
    transactionDone,
    isQuotaError,
  };
})();
