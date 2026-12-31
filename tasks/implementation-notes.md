# Implementation notes: Phase 1, close the data-loss paths

## 1.1 Metadata writes through note-patch.js

- The spec said a dirty editor's copy would "merge the record." It merges
  everything except title, body, and updatedAt when the stored text moved
  on. Keeping the version the edit started from means Save's own version
  check sees the conflict, and a draft written later records the old base,
  so it reads as stale after a reload too. Adding the id to
  `externalChanges` alone would have lost that across a reload.
- Folder delete and tag rename or delete re-check the stored note, and skip
  a note another tab already moved or retagged. Bulk archive's Undo skips a
  note trashed since, as before, now inside the same transaction.
- Trash takes the stored text into memory after the write, because the
  unsaved edits were discarded first and the dirty-editor rule would
  otherwise leave the stale text in Trash.
- The title edit outside edit mode is reachable only when a save hides the
  focused title input, so it's converted but has no UI test.
- "Pin sets what the button showed" passes on the old code too. It guards
  the patch from flipping the stored value instead. The other 24 new tests
  fail on df07226 for the intended reason.
- Bulk tag's toast counts the notes it wrote, not the notes selected.
- `bulkPutNoteRecords` had no callers left and is gone.
- `scripts/verify-linked-folder/world.mjs` copied trash as a read when the
  user clicks and a write in a later step. Trash now reads and writes in one
  transaction, so the copy does too. Before the change: 13 guards pass, F1
  open, every variant caught.

## 1.7 Startup that survives a failed housekeeping step

- The roadmap row said to load notes before housekeeping. Loading first
  needs a second render once Trash is purged and shares are pruned. That
  render replaced elements tests had just located: two folder-glyph tests
  read empty styles under load, 2 of 84, and 0 of 84 before the change. A
  person would see a flicker and could lose focus. Housekeeping stays
  first, and each step now fails on its own, which is what the row was
  after: no housekeeping failure can hide the notes or Export.
- The action URL step (`?action=new` and friends) also runs on its own, so
  a failure there no longer stops the service worker from registering.
- `db.js` sits at its 418-line ceiling now, after a one-line comment.

## 1.5 History keeps what an import replaces

- The snapshot covers any imported note whose id is already stored, not only
  "Replace matching ids". Import decides what conflicts from this tab's
  memory, so a note another tab made could be overwritten in any mode.
- The snapshots come from one `getAll` just before the import transaction,
  not inside it, because `db.js` is at its line ceiling. A save in another
  tab that lands between that read and the import's commit can still be
  replaced without a snapshot. Moving `importRecords` out of `db.js` (3.8)
  would let the read join the transaction.
- Four tests read the database right after clicking Import and passed only
  because the write used to be queued in the same tick. They now wait for
  the dialog to close, and the pending-writes test waits until the write
  has started before releasing it.
- An identical replacement adds no History entry, so restoring the same
  backup twice doesn't push real entries past the History limit.

## 1.8 Sanitizer hardening

- Also forbade `ping`, which the row didn't list: clicking a link with it
  sends a hidden POST to any address the note names.
- Relative and same-origin image paths now lose their `src` along with
  `/api/share/`, since each one fetches on render. Only attachment `blob:`
  URLs load. The guide's "Images from the web are not loaded" stays true.
- On the old config the hostile note sent five requests on render: two
  off-site and three to Scratchpad's own origin.

## 1.6 Storage protection and backups

- The first save asks once, recorded in `scratchpad:storageProtectionAskedAt`
  so Erase All Data resets it with the other `scratchpad:` keys. Storage
  that is already persistent, or a browser without the API, is never asked.
- The ask runs fire-and-forget after Save. Firefox shows a permission
  prompt, and Save must not wait on a person answering it.
- Reversed the old rule and its test "a Markdown ZIP export counts as a
  backup too". No page copy claimed it, and the guide already says to use
  the JSON export for restores.
- The Safari notice: Vinny approved the proposal below as written on
  2026-12-01. Built with three choices the proposal left open:
  - It persists until dismissed, the way errors do. The default 2.6 s
    clock is too short for three sentences, and it shows once ever.
  - Detection is by user agent, because the cap is Safari's policy rather
    than a feature to detect. Chrome, Firefox, Edge, and Opera on iOS run
    WebKit and may share the cap, but the copy names Safari, so they're
    excluded.
  - `playwright.config.js` presets the shown key through `storageState`
    for every spec. Playwright's WebKit and the iPhone 13 preset both report
    a Safari user agent, and a notice that waits for a dismiss would sit
    over the controls. `safari-notice.spec.js` clears it.

### Safari notice proposal

When: once, on the first successful save, in Safari (WebKit UA without
Chrome, Firefox, or Edge markers) when `display-mode: standalone` doesn't
match. Shown as an info toast, not a dialog, so it never blocks a click.

Copy: "Safari can clear this site's data after 7 days without a visit.
Export a backup now and then. To install Scratchpad, export first, then
import the backup in the installed app." The second half matters: an
installed web app starts empty. Apple's WWDC23 session "What's new in web
apps" says a Dock app gets Safari's cookies but no other storage, and
WebKit's tracking-prevention page says Home Screen apps are isolated from
Safari. A notice that only said "Add to Dock" would open an app with no
notes in it. The 7-day exemption is documented for Home Screen apps; for
Dock apps only a WebKit Bugzilla comment (bug 209563) claims it.

Tests: Playwright's WebKit reports a Safari UA, so the toast would show in
every WebKit test that saves. Either gate it behind a flag the test seed
sets, or let `gotoApp` mark it as already shown.

## 2.6 layout A (2026-12-01)

- Wide screens now switch views only through the navigation, which resets search, tag filter, and selection. The phone view menu still carries a search query into Archive or Trash, so `tests/archive.spec.js` "search remains scoped..." runs at 390px. Desktop users lose that carry-over; flagged to Vinny rather than changing the navigation.
- `#home-view` clicks in specs became `#nav-home`. In Archive the two differ: the old tab only cleared the folder, the navigation returns to Notes. home-desk.spec.js dropped its final Home-in-Archive click and asserts the desk is hidden after the switch.

## 2.1 editor fit (2026-12-01)

- The find bar sat absolutely inside `.editor-card`, so once the card scrolled in edit mode it scrolled away with the text (Chrome passed the find test with the find box off screen; WebKit then scrolled the card back to show it). It now sits in `.editor-view` on the card's grid cell (`grid-row: 2; grid-column: 1`), so it stays put. Tab order moves find before the title input.
- While find is open the format pill stops sticking (`.editor-view:has(> .find-bar:not([hidden])) .editor-format`), because both float at the top right of the stage. `coveredTop()` reads the find bar while it is open, otherwise the pill.
- The outline jump calls `revealCaret({ block: 'start' })` rather than the minimal reveal, so a jump down puts the heading under the pill instead of on the bottom edge. The spec said "calls it instead"; the option is the only addition.
- `tests/reading-place.spec.js` round trip reopens the note at the top of its reading view. Under the reading-anchor rule the saved caret wins only when it is on screen, so cycle 3 must scroll the reading view near Paragraph 40 before pressing Edit.
