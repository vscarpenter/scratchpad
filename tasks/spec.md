# Spec: metadata writes can't overwrite newer text (roadmap 1.1)

Status: approved by Vinny on 2026-12-01. Deviations are in
`tasks/implementation-notes.md`. Tier: Non-trivial, because it
changes how every existing-note write reaches IndexedDB and adds a module.

## Goal

A pin, archive, trash, restore, folder move, tag change, or title edit in one
tab must never replace text that another tab saved after this tab last read
the note. When a write does replace a body on purpose, the body it replaces
goes to History first.

## What the review found

Reproduced on v5.0.0: tab A has unsaved edits, tab B saves a paragraph, tab A
pins the note, and B's paragraph is gone from the note and from History.

1. A tab with unsaved edits skips the cross-tab refresh, so its in-memory copy
   keeps the old body.
2. `togglePin` writes `{ ...note, pinned, updatedAt }` from that copy through
   `putNoteRecord`, which only checks the version when a third argument is
   passed. Most metadata writes pass two.
3. The same shape repeats in about 20 places: `applyArchiveState`,
   `moveCurrentToTrash`, `restoreCurrentFromTrash`, `addTagFromInput`,
   `removeTag`, the title blur, `renameTag`, `deletePendingTag`, the bulk
   trash, restore, archive, and tag paths, `moveNotesToFolder`,
   `applyFolderDelete`, and `ensureDailyNotesFolder`.
4. `restoreRevision` snapshots the in-memory copy, which can be stale, and
   writes without a version check, so the newer body another tab saved is
   overwritten with no History entry.

Save is already safe: it reads the stored note, snapshots it, and writes with
compare-and-put. Linked-folder reads are versioned too.

## Inputs and outputs

- New `public/js/note-patch.js`, exposing `window.ScratchpadNotePatch`.
  `patch(ids, change)` opens one readwrite transaction on `notes`, reads each
  stored record, and writes `{ ...stored, ...change(stored) }`. It resolves on
  commit with the records it wrote. An id with no stored record (deleted in
  another tab) is skipped, not recreated.
- `change(stored)` returns only the fields the action owns. Values the user
  chose from what they saw stay absolute (pin sets `pinned` to the opposite
  of what the button showed). Values that combine with other tabs' work are
  computed from `stored` (adding a tag adds it to the stored tags).
- When `change` returns `updatedAt`, the written value is
  `max(change.updatedAt, stored.updatedAt + 1)`, so another tab's
  compare-and-put always notices the write. Actions that don't bump
  `updatedAt` today still don't.
- `app.js` gets one wrapper, `patchNoteRecords(ids, change, changeType)`. It
  calls `patch`, notifies the linked folder and other tabs with the same
  message types as today, and merges each written record into memory:
  - Not editing that note, or no unsaved edits: replace the in-memory copy
    with the written record, so this tab shows the newest text.
  - Editing it with unsaved edits, and the stored title or body differs from
    the copy the editor started from: merge the record and add the id to
    `state.externalChanges`, so Save asks before replacing the other tab's
    text. The editor's text is untouched.
- `restoreRevision` reads the stored note, snapshots that to History, and
  writes through compare-and-put. If the note changed in between, it says so
  and writes nothing, the way Save does.
- `putNoteRecord` without a version stays only for records that don't exist
  yet: new notes, duplicates, daily notes, monthly reviews, templates,
  wikilink notes, and shared copies.

## Constraints

- No schema or record-shape change, and no new IndexedDB store or index.
- `note-patch.js` meets the v18 limits and the strict type check, and it's
  added to `index.html`, both service-worker shell lists, and `jsconfig.json`.
- `app.js` and `db.js` stay under their ceilings. `app.js` has about 70 lines
  of room after the drafts extraction, and this change should shrink it.
- Cross-tab message types and the linked-folder notify stay exactly as they
  are, so other modules see no difference.
- One transaction per action, including bulk actions, so a bulk change lands
  whole or not at all.

## Edge cases

- The note was deleted in another tab: the action skips it, removes it from
  memory, and the list updates. A single-note action says the note was
  deleted elsewhere.
- Another tab pinned the note first, and this tab pins it: the result is
  pinned, not unpinned.
- Two tabs add different tags at once: both tags survive.
- A bulk action where some notes changed elsewhere: every note gets the
  patch, and every newer body survives.
- The tab has unsaved edits on a note that a bulk action in the same tab
  touches: the edits stay in the editor, and Save asks first if the stored
  text moved on.
- No BroadcastChannel (or a missed message): patches still read the stored
  record, so nothing depends on the broadcast arriving.

## Anti-goals

- No version counter field. `updatedAt` stays the compare-and-put token.
- No change to Save, the conflict dialog, or its copy.
- No import changes (roadmap 1.5) and no `note-store.js` extraction (3.8).
  This module is the seed 3.8 grows from.
- No change to which actions bump `updatedAt`, so list order doesn't move.

## Acceptance criteria

1. The reproduced case is fixed: with two tabs, A dirty, B saving a paragraph,
   then A pinning, the stored body is B's paragraph, and A's Save opens the
   conflict dialog.
2. For each single-note action (pin, archive, unarchive, trash, restore from
   Trash, move to folder, add tag, remove tag, title edit), a body written
   behind the tab's back survives the action.
3. For each bulk action (trash, restore, archive, unarchive, tag, move, tag
   rename, tag delete, folder delete), every note's newer body survives.
4. Pin keeps the user's intent when another tab already pinned the note, and
   concurrent tag additions both survive.
5. Restoring a revision over a body another tab saved puts that body in
   History, and a restore that races another save writes nothing.
6. An action on a note deleted elsewhere doesn't bring it back.
7. `bun run verify` passes, and the full suite passes in all three browsers.

## Test stubs

`tests/metadata-writes.spec.js`. Most cases simulate "another tab" by writing
straight to IndexedDB with `ScratchpadDB.put`, which sends no broadcast, so
this tab's copy is stale exactly the way a dirty tab's is.

- `pin keeps a body saved in another tab` (two real tabs, the reproduced case)
- `each single-note action keeps a newer stored body` (table of actions)
- `each bulk action keeps every newer stored body` (table of actions)
- `pin sets what the button showed, even if another tab pinned first`
- `tags added in two tabs both survive`
- `restoring a revision snapshots the stored body, not the stale copy`
- `restoring a revision while another save lands writes nothing`
- `an action on a note deleted elsewhere does not recreate it`
- `unsaved edits stay open and Save asks after a same-tab patch`

## Assumptions

- A residual race stays open: a patch that doesn't bump `updatedAt` (archive,
  move, tags) landing between Save's read and its compare-and-put could have
  that metadata replaced by Save's copy. The window is one IndexedDB round
  trip, the text is never at risk, and 3.8 can close it by making Save a
  patch of title and body only.
- "Absolute from what the user saw" is right for pin and archive, and
  "combine with stored" is right for tags and folder moves. Folder moves are
  absolute: the note goes where the user dropped it.
