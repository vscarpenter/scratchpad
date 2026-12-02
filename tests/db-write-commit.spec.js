// @ts-check
const { test, expect } = require('@playwright/test');
const { gotoApp } = require('./helpers');

// A request can succeed while its transaction still aborts at commit, for a
// quota check or a closing connection. Every write has to report that abort,
// or the app shows a save that never reached the disk.
const WRITES = [
  ['put', 'put', { id: 'n1', title: 'T', body: 'B', createdAt: 1, updatedAt: 1 }],
  ['putDraft', 'put', { noteId: 'n1', title: 'T', body: 'B', updatedAt: 1 }],
  ['putRevision', 'put', { id: 'r1', noteId: 'n1', title: 'T', body: 'B', savedAt: 1 }],
  ['putFolder', 'put', { id: 'f1', name: 'F' }],
  ['putShare', 'put', { id: 's1', noteId: 'n1', expiresAt: 1 }],
  ['remove', 'delete', 'n1'],
  ['removeDraft', 'delete', 'n1'],
  ['removeFolder', 'delete', 'f1'],
  ['removeShare', 'delete', 's1'],
  ['clear', 'clear', undefined],
];

test.describe('database writes resolve on commit', () => {
  for (const [method, storeMethod, argument] of WRITES) {
    test(`${method} rejects when the commit aborts after its request succeeded`, async ({ page }) => {
      await gotoApp(page);
      const outcome = await page.evaluate(
        async ([name, patched, value]) => {
          const proto = /** @type {any} */ (IDBObjectStore.prototype);
          const original = proto[patched];
          proto[patched] = function (/** @type {unknown[]} */ ...args) {
            const request = original.apply(this, args);
            request.addEventListener('success', () => this.transaction.abort());
            return request;
          };
          try {
            await /** @type {any} */ (window).ScratchpadDB[name](value);
            return 'resolved';
          } catch (_error) {
            return 'rejected';
          } finally {
            proto[patched] = original;
          }
        },
        [method, storeMethod, argument],
      );
      expect(outcome).toBe('rejected');
    });
  }
});
