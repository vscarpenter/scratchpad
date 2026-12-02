# Roadmap Phase 3: fast at 10,000 notes, items 3.0 to 3.6 (2026-12-01)

Branch: `perf/phase-3-small-wins`. Tier: Standard for each item; Vinny
asked for 3.0 to 3.6 on 2026-12-01. 3.7 to 3.9 move code into modules and
need a spec and design approval first. Each item is measured with the
benchmark before and after, at 10,000 notes, where all the budgets fail.

Before, on `main` at 6372b6e: cold load 1,349 ms, open a note 1,270 ms,
slowest search 3,555 ms, list re-render 1,140 ms, save 1,291 ms.

- [x] 3.0 `npm run bench:scale` runs the review's benchmark from the repo,
      with the scorecard's budgets at 2,000 and 10,000 notes.
- [x] 3.1 and 3.2 An empty search box searches nothing, and a render
      searches once. Two count tests failed first. After: cold load 967 ms,
      open 933 ms, search 2,500 ms, re-render 760 ms, save 941 ms.
- [x] 3.4 The list rows and the calendar's day labels format dates with
      formatters made once. A count test failed first, at 78 calls for 40
      rows. After: re-render 600 ms, cold load 817 ms, open 820 ms.
- [x] 3.5 Startup reads every note once. The Trash purge reads only
      expired notes through the `deletedAt` index, and one `putAll` in
      `db.js` replaces three copies of the bulk writer to pay for it. A
      count test failed first. After: cold load 707 ms.
- [x] 3.6 Every script file on the six pages loads with `defer`, and a
      test fails if a new one doesn't. The inline theme scripts don't depend
      on any file, and the CSP hashes are unchanged. Cold load 689 ms,
      within noise of 707.
- [x] 3.3 Measured and left unchanged. 2.7's `ListKeys.settle()` now
      forces the layout first, through `getClientRects()` on every row.
      Reading the markup there moved it to `hold()`'s `scrollTop`.
      Capturing the place before the render moved it to `focusOpenNote`
      on open and out of the task on a re-render. Time to paint stayed at
      about 600 ms for a re-render and 650 to 770 ms for an open, because
      the frame lays out every new row once either way. The experiment is
      reverted, since it added state to `reading-place.js` for no gain.

For 3.9: `content-visibility: auto` skips layout for rows off screen,
but `getClientRects()` on a skipped row forces it. `ListKeys` has to stop
reading layout there, for example by checking for a `[hidden]` ancestor,
which is how a collapsed daily-month group hides its rows.

After, at 10,000 notes, with 2,000 in parentheses: cold load 695 ms
(188), open a note 741 ms (164), slowest search 2,375 ms (684), list
re-render about 600 ms (130), and save 759 ms (159). Cold load at 2,000
notes is the first measure inside its budget.

## Resuming From Here

- Done: 3.0 to 3.6 are committed on `perf/phase-3-small-wins` (be67be6
  to b795d77), not pushed. 3.3 was measured and left unchanged. Full
  Chromium 824 and WebKit 791 passed, and `npm run verify` passes at
  47.75% coverage.
- Next: with Vinny's go-ahead, push and open the PR. Then 3.7 to 3.9 need
  a spec and his design approval. The rest of the 10,000-note cost is
  laying out every row, which is 3.9's `content-visibility`, and search
  itself, at about 1.4 s of a 2.4 s keystroke.
- Blockers: none.
- Assumptions: the 2,000-note search and cold-load budgets reuse the
  scorecard's 10,000-note targets, since it sets none for 2,000.

# Follow-up to #51: a blank note keeps another tab's draft (2026-12-01)

Branch: `fix/blank-note-keeps-drafts`, from `main` after #51 merged.
Tier: Standard. Codex flagged it on #51 as P1, and the code bore it out.
2.3 judged a new note blank from this tab's memory, but another tab's
unsaved typing lives in the drafts store, and the delete took both.

- [x] Red: two new tests in `blank-note.spec.js` failed first. In one,
      another tab types in the note. In the other, a save reaches storage
      before this tab hears about it.
- [x] Fix: `DB.deleteNoteEverywhere(noteId, onlyIf)` reads the stored note
      and its draft inside the delete's own transaction. `blank-note.js`
      deletes a note only if it's still blank in storage with no draft, then
      reads it again so a kept note returns to the list. `deleteNoteRecord`
      broadcasts only a delete that happened. `getRevisions` now uses the
      existing `tx` helper, which pays for the new lines under `db.js`'s
      ceiling of 418.
- [x] Verify: Chromium 814 passed and WebKit 781 passed, one browser per
      run with no retries, and `npm run verify` passes at 47.57% coverage.

Follow-up: `linked-folder.spec.js`'s `opfs` read helper throws
`NotReadableError` when the app writes the file between `getFile()` and
`text()`, and `expect.poll` doesn't retry a thrown error. It failed once at
line 129 while Chromium and WebKit ran side by side, then passed 20 of 20
alone. Returning null on that error would let the poll retry.

## Resuming From Here

- Done: merged as #52 (6372b6e), and Codex's comment on #51 has a reply.
- Assumptions: any draft row keeps a new note, even an empty one, since
  keeping an extra Untitled note costs less than losing text.

# Roadmap Phase 2: the writing loop (2026-12-01)

Merged as #51 (6b1ab2c). Branch: `feat/writing-loop`. It was stacked on `fix/data-loss-paths` because
both change `app.js` heavily, and it was rebased onto `main` once #50 merged.

Tiers: Standard for 2.2, 2.3, 2.4, 2.8, 2.9, 2.10, 2.11, and 2.12, built
test-first. Non-trivial for 2.1, 2.5, 2.6, and 2.7, which reshape the v6
layout or the keyboard model, so they share one spec and wait on Vinny's
design approval. Each item pays for any line it adds to `app.js`, which
starts the phase at its ceiling.

- [x] 2.3 A blank new note goes when the selection leaves it.
      `blank-note.js` makes the record and deletes it if it's still blank
      and unsaved, and the linked folder removes its file. `app.js` gives
      back 11 lines.
- [x] 2.9 Each History entry says what changed: words added and removed
      against the next older version, the first changed line, and a relative
      time from the version's own save (c53213b).
- [x] 2.11 Settings: a gray dot when unlinked, "Erase local data" on one
      line, and one note count in Settings and the backup menu (af6b78c).
- [x] 2.10 Copy pass on the Welcome note, guide, and About (31ab0e4), and
      the guide's em dashes (47c78e8). The About mockup moved into the
      spec, and 2.2 rewrote the guide's Edit and Save sentence.
- [x] 2.7 Arrow keys and j/k move through the note list, which is one Tab
      stop, and list tag chips left the tab order (79880b8).
- [x] 2.5 More notes fit: plain previews, the time on every title line, a
      remembered calendar, and a narrower calendar on tablets (b8c05ff).
- [x] 2.6 "Unfiled" names notes outside any folder (2be16eb), the palette
      reads a leading > (2694c12), and wide screens keep one list header
      row (df2fe8f). Desktop view switches now start a fresh search.
- [x] 2.1 The field grows with its text and the stage scrolls (da26163),
      Edit starts where you were reading (5a75b70), and the focus ring
      clears the text (35fa755).
- [x] About mockup redrawn from v5 to v6 (13b3402).
- [x] 2.4 The backup chip stays gray ("No backup yet") until a note has
      been written in, then "Never backed up" gets an Export now button.
      Settings' Last backup row exports too, and a phone test pins the chip
      below the list (a941780). The row-height test it broke measures its
      own line now (a0c3703).
- [x] 2.8 The site links and version moved from the shell footer into the
      About dialog, so the shell fills the window (a097365).
- [x] 2.12 One scrolling format row on phones (7431e9c).
- [x] 2.2 Cmd+S saves in place; Esc, Cmd+E, and Save finish. Focus moves to
      the note when its control hides, and today's note opens ready to type
      unless a set-aside draft waits (3799671). A clean editor now takes
      another tab's save, which the longer clean window exposed (84c84a3).
- [x] Spec for 2.1, 2.5, 2.6, 2.7, and the About mockup, in
      `tasks/spec.md`. Vinny approved it on 2026-12-01 and chose list-header
      layout A.

# Roadmap Phase 1: close the data-loss paths (2026-12-01)

Tier: Standard for 1.2 to 1.8, Non-trivial for 1.1 (spec in
`tasks/spec.md`, approved by Vinny on 2026-12-01). Branch:
`fix/data-loss-paths`. Ships as a 5.0.x patch through `/release-prep`.

- [x] 1.4 Every single-record write resolves on commit (963aed0).
- [x] 1.2, 1.3, and the rest of 1.4: `drafts.js` writes at least every 2 s,
      flushes on page hide, warns before leaving unsaved edits, offers any
      draft that differs, flags a stale one for Save's conflict check, and
      marks failed draft writes and full storage (905eb19).
- [x] 1.1 Metadata writes through one read-patch-write transaction in
      `note-patch.js` (spec 58f58f6; build dfd5ec4 and a3fe49b).
- [x] 1.7 Each housekeeping step fails on its own, and a closed connection
      reopens on the next call (7039b96). Housekeeping still runs before the
      load; see the ledger for why.
- [x] 1.5 Import replace snapshots each overwritten note (590b73f).
- [x] 1.8 Sanitizer hardening and a hostile-content test (b13bfdf).
- [x] 1.6 Persistent storage after the first save, and only JSON or
      encrypted exports count as a backup (8147e80).
- [x] 1.6 Safari notice, approved by Vinny as proposed (828f3e7). An
      installed web app starts with no notes, so the copy says to export
      first.
- [x] Ratchet: `app.js` ceiling 5950 to 5909, legacy long functions 99 to
      98, and the stale `daily-note.spec.js` exception removed (41e5f22).

Follow-ups for later phases:

- WebKit takes over 36 s to lay out one 2 MB unbroken token, so a Safari
  user who pastes a big base64 blob would freeze the tab. #49 only
  keeps the test fixture word-broken.
- 1.5 reads the snapshots just before the import transaction, not inside
  it, because `db.js` is at its ceiling. A save from another tab in that
  gap can still be replaced without a snapshot. Moving `importRecords` out
  of `db.js` (3.8) closes it.
- The Safari notice skips Chrome, Firefox, Edge, and Opera on iOS. They
  run WebKit and may share the 7-day cap, but the copy names Safari.
- CI's apt mirrors are slow even on `ubuntu-24.04`: on #49's green run,
  webkit 2/2 spent 16 min 57 s fetching 137 MB of Playwright's system
  packages and 5.4 min on tests. Running the browser jobs in
  `mcr.microsoft.com/playwright:v1.62.1-noble` would skip apt entirely.
- The browser coverage floor is 39.0% and the suite measured 46.22% locally.
  Raise it once CI reports its own number.
- The backup chip reads "Never backed up" once a recorded backup passes the
  aging limit, because `renderBackupChip` only labels healthy and aging
  backups. It should name the old backup's age.
- `app.js` sits exactly at its 5909 ceiling after Phase 2. The next item
  that adds a line there pays for it by moving code into a module.

## Resuming From Here

- Done: Phase 1 merged as #50 (43d2b83). Phase 2's 28 commits are rebased
  onto `main` on `feat/writing-loop` and not pushed. The rebase picked up
  #50's last two fixes (d1f2021 and 83b9a8e), which Phase 2 was built
  without, and the full suites ran again on the result.
- Next: with Vinny's go-ahead, push `feat/writing-loop` and open the
  Phase 2 PR. `/release-prep` stays Vinny's call.
- Blockers: pushing `feat/writing-loop` waits on Vinny.
- Assumptions: 2.2 reads decision 3 as Esc and Cmd+E both leaving edit
  mode, with the discard prompt when there are unsaved edits, while the
  Save button still saves and leaves. A list row or search result keeps
  focus when it opens a note, as 2.7's spec says. The linked-folder check
  needs no update: 2.2 changed only whether `saveCurrent` leaves edit
  mode, which `world.mjs` doesn't model.

# Colorize pass: Indigo marks where you are (2026-11-12)

Tier: Non-trivial, because it changes a shared design token and revises three
approved v6 details. Vinny approved the direction from before and proposed
screenshots ("Build it as shown"). Spec: `tasks/spec.md`. Branch:
`feat/colorize-wayfinding`.

- [x] Cycle 1: selection tint on the current nav item and the open note, with
      AA text on tinted rows and the derived `--accent-text-secondary` token.
- [x] Cycle 2: today as an Indigo numeral, underlined only in forced colors.
- [x] Cycle 3: folder glyphs take their chosen color in the navigation.
- [x] Docs: DESIGN.md, CLAUDE.md, and the Open Canvas spec name the grammar.
- [x] Verify: `npm run verify`, Chromium and WebKit suites, and captures in
      both themes at desktop, tablet, and phone.

## Resuming From Here

- Done: the work landed in five commits (ee43520 to 27a4279), plus this
  close-out. Not pushed, no PR, not deployed.
- Verified: `npm run verify` passes. Chromium and WebKit ran 1,336 passed,
  34 skipped, and 2 failed. Both failures are `backup-reminder.spec.js:26`,
  and main fails it the same way. The test stores a backup 12 times 24 hours
  back, which crossed the November 1 DST change at 11 p.m., so the chip read
  "11 days ago". Firefox can't launch from the agent shell; CI covers it.
- Captures: `.verify/colorize-after/` and the sheets in
  `.verify/colorize-after-sheets/` cover desktop, tablet, phone, and the phone
  navigation dialog in both themes.
- Next: Vinny reviews the branch and decides on push and a PR.
- Open, not fixed here: pin the clock and time zone in
  `backup-reminder.spec.js` so the DST window can't fail it.
- Assumptions:
  - Today shares the selected day's weight (650), so the two differ by fill.
  - Tag chips on the open note sit on `--paper` so they read as chips on the
    tint.
  - `tests/design-tokens.spec.js` stays untouched; see `tasks/lessons.md`.

# Make the About headline breakpoint structural (2026-11-11)

Tier: Trivial follow-up to PR #44, from its one review comment. Vinny chose
option 3: keep the tagline and let the smallest phones go to three lines.
Branch: `fix/about-headline-breakpoint`.

- [x] Red: the 320px stack test failed first.
- [x] Green: two lines from 360px up, one sentence per line below it.
- [x] Verified: `bun run verify` passes, and Chromium plus WebKit pass 1312
      tests.

## Resuming From Here

- Done: one commit on the branch. Not pushed.
- Next: Vinny confirms the push and whether to reply on the PR #44 thread.
- Assumptions:
  - Two lines hold for Arial-class fonts, about 4% wider than Apple's. A
    Verdana-class font (about 26% wider) still wraps to three lines on phones.
  - The headline tests pin Arial so they give the same result on macOS and
    Linux CI.
  - Phone type is 25.4px at 390px, down from 27.3px, to buy the margin.

# Fix the content-page taste audit findings (2026-11-11)

Tier: a batch of Standard fixes from the design-taste-frontend audit of the five
content pages. Vinny approved it with "let's resolve all of the 'worth acting
on' items". Branch: `fix/content-page-taste-audit`.

- [x] Red: 10 new tests failed first.
- [x] Green: all eight findings are fixed in one commit.
- [x] Verified: `bun run verify` passes, CSP hashes are unchanged, and Chromium
      plus WebKit pass 1310 tests.

## Resuming From Here

- Done: one commit on the branch. Not pushed, not deployed.
- Next: Vinny decides the About headline question below, then reviews the
  before and after screenshots in `.verify/taste-audit/` and
  `.verify/taste-audit-after/`.
- Open, not fixed here:
  - The pill nav overflows the viewport at 320px. It did before this branch.
  - `.shell-foot` uses `--text-muted` in the app shell too. I fixed the share
    page only and did not measure the app shell.
  - About still has shadows on the mockup, the promises panel, the shortcut
    list, and the final card.
- Assumptions:
  - The About tagline keeps its words. It fits two lines by shrinking on
    phones (27px at 390px wide, down from 40px). The other choice is to cut it
    to two short sentences and keep 40px.
  - The share page keeps its "Shared note" label, because the heading under it
    is the sender's title.
  - Sizes stay in px to match the rest of `app.css`.
- Local test notes: Firefox can't launch from the agent shell. CI covers it.

# Fix the tier 2 audit findings (2026-11-10)

Tier: a batch of Standard fixes from the modern-web-guidance audit. Vinny
approved it with "lets implement tier 2". Branch: `codex/open-canvas-redesign`.

- [x] Red: 22 new tests failed first.
- [x] Green: all 15 findings are fixed. See the two commits.
- [x] Verified: `bun run verify` passes, CSP hashes are unchanged, and Chromium
      plus WebKit pass 1290 tests.

## Resuming From Here

- Done: two commits on the branch. Not pushed, not deployed.
- Next: check on a real phone. Playwright can't simulate safe-area insets, the
  OS Back gesture, or pull-to-refresh. Forced colors ran only under Chromium's
  emulation.
- Then: tier 3, if Vinny wants it. The toast question from tier 1 is still open.
- Assumptions:
  - Safe-area padding covers the app shell and its fixed UI. The five content
    pages are not padded.
  - Cross-tab theme sync covers the app page only. The content pages have only
    the CSP-hashed inline script.
  - The service worker still precaches `inkwell.css` and `tokens.css`. No page
    links them now, and they stay as valid entry points.
  - Quick capture closes through an "Esc to close" button in its hint row.
- Local test notes: Firefox can't launch from the agent shell. CI covers it.

# Fix the tier 1 audit findings (2026-11-10)

Tier: a batch of Standard fixes from the modern-web-guidance audit. Vinny
approved it with "start with tier 1". Branch: `codex/open-canvas-redesign`.

- [x] Red: 15 new tests failed first, each for its own defect.
- [x] Green: 12 of the 13 findings are fixed. See the two commits.
- [x] Verified: `bun run verify` passes, and Chromium plus WebKit pass 1245 tests.

## Resuming From Here

- Done: two commits on the branch. Not pushed, not deployed.
- Next: Vinny decides how toasts should behave while a dialog is open. That is
  the one tier 1 finding left, and it is a design choice. `.dialog` has a
  `backdrop-filter`, so a toast region moved into the dialog would anchor to
  the dialog and cover its footer. The options are in-dialog status text,
  holding the toast until the dialog closes, or leaving it alone.
- Then: tier 2, if Vinny wants it.
- Assumptions: `.note-rendered` wraps with `overflow-wrap: break-word`. The
  `anywhere` value hangs WebKit on a 2 MB unbroken token, which
  `tests/import.spec.js` renders.
- Local test notes: Firefox can't launch from the agent shell. CI covers it.

# Modernize the UI against modern-web-guidance (2026-11-10)

Tier: Standard (three bounded fixes, no interface change). Branch:
`codex/open-canvas-redesign`.

- [x] Red: IME, forced-light, and drawer tests failed first.
- [x] Green: eight Enter handlers skip an IME-confirming keydown, a forced light
      theme sets `color-scheme: light`, and the drawer uses `closedby="any"`.
- [x] Verified: `bun run verify` passes, and Chromium plus WebKit pass 1215 tests.

## Resuming From Here

- Done: three commits on the branch. Not pushed.
- Next: Vinny decides on the larger options (popover menus, meta color-scheme
  sync). Neither has started.
- Assumptions: the forced-light rule lives in the vendored `inkwell-tokens.css`,
  so the same rule belongs upstream in Inkwell.
- Local test notes: Firefox can't launch from the agent shell. CI covers it.

# Fix F2 and F3: linked-folder races (2026-11-01)

Tier: Non-trivial, because it changes `saveCurrent`. Spec approved; see the top of
`tasks/spec.md`. Branch: `fix/linked-folder-races`, stacked on PR #40.

- [x] Red: both checker guards and both new browser tests failed first.
- [x] Green: conditional writes for reads and saves, one write-back at a time,
      and a text comparison after each write.
- [x] Able to fail: 12 variants caught. F1's narrow window is the only finding
      left open.

## Resuming From Here

- Done: the fix and its tests, committed on the branch.
- Next: land the audit fix, then PR #40, then this branch. Merging doesn't deploy.
- Local test notes: Firefox can't launch from the agent shell, and Chromium's
  `fill` appends in several dirty-editor tests with or without these changes. CI
  is the suite verdict.
- Blockers: Vinny still needs to remove the untracked
  `tests/zz-tmp-f1.spec.js`.

# Fix F1: stop a save overwriting an unread file edit (2026-10-31)

Tier: Standard (one guard in `public/js/linked-folder.js`, tests, no interface
change). Branch: `fix/linked-folder-unread-edit`, stacked on
`chore/verify-linked-folder`.

- [x] Red: three new checker guards and a Chromium test failed because the
      write-back overwrote the unread edit.
- [x] Green: `readUnseenEdit` reads the file before each write-back, and the
      existing conflict rule decides the winner.
- [x] Able to fail: two new variants, plus a `file-current` property that the
      new reload needed. A stale variant `find` was also pinned to `readAll`.

## Resuming From Here

- Done: the fix on the branch. Not pushed, and not released.
- Next: decide about F2 and F3, and the remaining F1 window, which the
  skill describes. Merge the checker branch first, since this one stacks on it.
- Blockers: Vinny still needs to remove the untracked
  `tests/zz-tmp-f1.spec.js`.
- Behavior change: Write now also reads unseen edits before it writes, so it
  no longer discards a newer file edit.

# Add a verification skill for the linked folder (2026-10-31)

Tier: Standard (new tooling only, no product code). Branch:
`chore/verify-linked-folder`, from main at 71f9740.

- [x] Target: the guide's promise that no text is lost when a note and its
      file both change.
- [x] Check: `npm run check:linked-folder` runs the real
      `linked-folder.js` through every async order in six guard scenarios.
- [x] Able to fail: six broken variants run on every check, each pinned to
      the guard that must catch it. A scratch break in the real file failed
      five guards, and the change was then dropped.
- [x] Skill: `.claude/skills/verify-linked-folder/SKILL.md`, with the coverage
      record and sync commit.

## Resuming From Here

- Done: the check, the skill, and this record, committed on the branch. Not
  pushed.
- Next: decide how to fix F1, then fix F2 and F3. The skill describes all
  three. F1 reproduced in real Chromium: an unread file edit vanished from
  the note, History, and the file after a save.
- Blockers: `tests/zz-tmp-f1.spec.js` is an untracked leftover from the F1
  reproduction. Deleting it was denied in the session, so Vinny needs to
  remove it. It isn't committed.
- Assumptions: the check stays out of `npm run verify` for now, and the full
  three-browser suite didn't run because no product code changed.

# Fix the About mockup's false claims (2026-10-16)

Tier: Trivial (three lines of SVG copy in `about.html`, one test). Branch:
`fix/about-mockup-claims`, from main at 31540db.

- [x] Red: `static-pages.spec.js` "the About mockup claims no sync or
      pricing" failed on "opt-in sync only".
- [x] Green: the bets read "no account needed" and "plain settings", and
      the list excerpt reads "Trust is the moat" instead of "Pricing
      experiments". Static-pages and print specs 57 of 57 on three
      browsers; CSP hashes unchanged (c00eff2).

## Resuming From Here

- Done: SHIPPED as v4.6.1 on 2026-10-16. PR #38 squash-merged as 0fd513a;
  release bump fcc0807 on `release/v4.6.1` as PR #39; deployed with
  `./deploy.sh` as scratchpad-deploy (invalidation
  I14DBK5AGFYD64OMPLARZK93NM) and verified live: version.js serves 4.6.1
  and 2026-10-16, about.html carries the new lines and none of the old
  claims, and CSP, HSTS, and X-Frame-Options are intact. The build date
  matched, so version.js stayed clean after the deploy.
- Next: merge PR #39 and pull main.
- Repo hygiene: `bd init` ran in this checkout at 14:47 and set
  `core.hooksPath` to `.beads/hooks`. Vinny discarded its commit, the
  hooks path is back on `scripts/hooks`, and `.beads/` plus
  `.beads.gate.lock` sit in `.git/info/exclude`.
- Context: the same session built a tasteskill "sentence as layout" About
  redesign with a plain content-page bar. Vinny tried it locally, rejected
  it, and had the branch deleted. Don't propose that direction again
  without asking.
- Blockers: none.

# Fix F9: cap imported attachments at 4 MB (2026-10-15)

Tier: Standard (one guard in `public/js/attachments.js`, one regression
test, no interface change). Branch: `fix/import-attachment-cap`, from main
at da94d9e.

## Plan

- [x] 1. Red: `tests/attachments.spec.js` imports a native backup with one
      attachment of exactly 4 MB and one of 4 MB plus a byte, and expects
      only the first stored. It failed with `big` stored at 4,194,305 bytes.
- [x] 2. Green: `parseBackup` drops entries whose decoded size exceeds
      `MAX_BYTES`, measured from the base64 length without decoding.
- [x] 3. Verify: attachments spec 28 passed and 5 documented skips on three
      browsers; import, encrypted-backup, archive-portability, and
      share-export specs 81 passed; `bun run verify` exit 0 (coverage
      45.24%, audit clean); CSP hashes unchanged.
- [x] 4. Docs: F9 and C10 in `docs/security/THREAT_MODEL.md`.
- [x] 5. Commit on the branch. Push and PR wait for Vinny.

## Resuming From Here

- Done: backup imports drop any attachment over 4 MB, with a boundary test.
- Next: push the branch and open a PR when Vinny says so.
- Blockers: none.
- Assumptions: an oversized attachment is dropped silently, the same way
  `parseBackup` already drops one with a disallowed type. No real backup
  can hit it, so the import preview doesn't report it.
- Full suite: 1,721 passed, 32 skipped, and 17 failed, all on Chromium.
  Every failure is the known race where the editor reads the typed text
  plus the saved body. Twelve fail on a clean main worktree, and the other
  five fail on main's code in this checkout too, so none comes from this
  change. None of them imports a backup.

Why it's safe: paste, drop, and the attach menu all enforce the 4 MB cap,
and `MAX_BYTES` has been 4 MB since attachments shipped (0bc851e), so no
real backup holds a larger attachment.

# Full STRIDE threat model (2026-10-15)

Tier: Standard (one new doc under `docs/security/`, no code or contract
change). Shipped in PR #35, squash-merged to main as 514f2b8.

## Plan

- [x] 1. Inventory: share Lambda, provisioning, CloudFront functions, crypto,
      share and sanitizer modules, service worker, imports, CI, deploy.sh.
- [x] 2. Assets with EW tiers, actors, and flows; Mermaid boundaries (parses
      as flowchart-v2 under mermaid 11.4.1).
- [x] 3. STRIDE per boundary; controls credited against code and tests.
- [x] 4. Verify: share API tests 85 of 85; sanitization, network-isolation,
      and share-viewer specs 32 of 32 on Chromium.
- [x] 5. Write `docs/security/THREAT_MODEL.md` and commit it.
- [x] 6. PR #35 review: three Codex comments answered in 418d818. The
      scanner brief now names the fragment key for reads and the owner
      token for writes; C10 is narrowed and F9 added; the model pins
      bee64b8. CI green, merged, and the branch deleted.

## Resuming From Here

- Done: merged to main as 514f2b8. Nine findings, none High residual. Four
  are Medium: F1 (same-origin viewer), F2 (deploy identity not asserted),
  F3 (storage-cost abuse), and F4 (bearer links, accepted).
- Next, Vinny's call: answer the four open questions at the end of the
  model. Question 1 decides whether F2 becomes High and goes to ERMC. A
  Jira ticket for F1 to F3 was drafted in the 2026-10-15 session but not
  filed. F9's fix, capping each imported attachment at 4 MB, is small.
- Blockers: none.
- Assumptions: the skill's EW reference files and template were missing, so
  the tiers and treatments follow the names SKILL.md defines. Live AWS
  configuration, `.env.local`, Firefox, and WebKit were not checked.

# Enroll Scratchpad in Anthropic's OSS Scanner (2026-10-09)

Tier: Standard (two new files under `.oss-scanner/`, no app or contract
change). Branch: `chore/oss-scanner-enrollment`, from main at bee64b8.

## Plan

- [x] 1. Review anthropics/oss-scanner. Enrollment is one upstream PR that
      adds `projects/<name>/project.yaml`. The Dockerfile and threat model
      can live in this repo, which is the layout upstream recommends.
- [x] 2. `.oss-scanner/Dockerfile`: node:22-bookworm, zip, Bun from
      package.json's `packageManager`, `bun install --frozen-lockfile`,
      `playwright install --with-deps`, then two non-fatal smoke checks.
- [x] 3. Build-check with upstream's `tools/check`, with the Dockerfile
      placed beside a temporary project.yaml because main has no
      `.oss-scanner/` yet. The first run failed 10 of 85 share API tests on
      `zip: command not found` from provision-updates.sh. With zip added,
      the rebuild passed 85 of 85 and the scanner's layer installed.
      Offline in the finished image with 2 CPUs and 8 GB, the share,
      sanitization, isolation, and shared-copy specs passed 132 of 132 on
      three engines with `--workers=1`. At the default worker count, one
      WebKit test timed out because Node reports the host's 14 CPUs inside
      the container.
- [x] 4. `.oss-scanner/threat_model.md`: entry points, components, how to
      run things offline, severity defaults, and known non-issues. It names
      no live AWS resources.
- [x] 5. `projects/scratchpad/project.yaml` drafted, and upstream's
      `tools/validate.py` passes.
- [x] 6. Commit on the branch. Push, merge, and the upstream PR wait for
      Vinny.

## Resuming From Here

- Done: both files merged to main in PR #35 (514f2b8) on 2026-10-15. The
  full local suite ran 1718 passed, 32 skipped, and 17 failed, all on Chromium.
  They're the 16 known local failures plus `encrypted-backup.spec.js:5`,
  which typed its passphrase twice (the same local text-doubling) and
  passed three of three on re-run. The branch changes no app or test code,
  and Quality CI on bee64b8 is green.
- Upstream enrollment: shelved. GSD Task Manager was enrolled instead
  (anthropics/oss-scanner#213). If ScratchPad is ever submitted, fork
  anthropics/oss-scanner, add `projects/scratchpad/project.yaml` with the
  contents below, run `tools/validate.py` and `tools/check scratchpad`,
  then open the PR. Vinny ticks the maintainer, terms, and contact boxes
  and signs the CLA when the bot asks.
- project.yaml:

      repo: https://github.com/vscarpenter/scratchpad
      primary_contact: vscarpenter@gmail.com
      homepage: https://notes.vinny.dev
      disabled: false
      dockerfile: .oss-scanner/Dockerfile
      threat_model: .oss-scanner/threat_model.md

- Blockers: none technical. Anthropic accepts "established projects with a
  critical impact on infrastructure and user security" case by case, so
  approval is unlikely for a one-star personal app.
- Assumptions: primary_contact uses the address already public in this
  repo's commit history. The file is public, so swap in an alias if
  preferred. The severity ratings in threat_model.md are defaults to tune
  before the upstream PR. The repo has no LICENSE file; the terms don't
  require one, but reviewers may notice.

# Starter templates on first run (2026-10-08)

Tier: Standard (the seed module, one line in app.js, the seed contract check,
one new spec, docs). Branch: `feat/starter-templates`, from main at 8086ece.
Design approved in chat on 2026-10-08; no spec file.

## Plan

- [x] 1. Red: `scripts/check-seed-notes.mjs` expects `buildFirstRun` to return
      a Templates folder plus seven notes, four of them filed in it, and
      `seedFirstRun` to write the folder before the notes;
      `tests/starter-templates.spec.js` covers the folder, the palette, Home's
      tile, and the Welcome line. Both failed on the missing exports.
- [x] 2. Green: `public/js/seed.js` builds the folder and four templates
      (Meeting notes, Project brief, Decision record, Reading notes) and
      persists them through `seedFirstRun(db, now)`.
- [x] 3. Vinny added scope mid-task: an "Add starter templates" palette
      action for existing users. Red first (three more top-level tests; the
      guidance-toast test in `templates.spec.js` retired), then green:
      `templates.js` runs the action through a new `createFolder` helper in
      app.js that the folder dialog now shares, and the first-run gate moved
      from app.js into `seed.js` as `maybeSeedFirstRun` to pay for it. app.js
      5980 to 5959 lines; ceiling 5982 to 5960; long functions 101 to 100.
- [x] 4. Copy: Welcome checklist line, guide and README sentences, tests README
      row.
- [x] 5. Verify: `npm run verify` exit 0 (coverage 45.26%, audit clean, CSP
      hashes unchanged); touched specs on three browsers 160 passed, 2
      documented skips; full suite 1719 passed, 32 skipped, 16 failed, all on
      Chromium and all pre-existing (see Resuming From Here). Screenshots in
      `.verify/starter-templates-*.png`; one finding fixed (a long palette
      meta truncated the command label).
- [x] 6. Commit on the branch. Push and PR wait for Vinny.

## Resuming From Here

- Done: SHIPPED as v4.6.0 on 2026-10-08. Feature PR #33 squash-merged as
  846821a; release bump 85a51c3 on `release/v4.6.0` as PR #34; deployed with
  `./deploy.sh` (invalidation I9PTPM4UGBI52V57Q0GYUFYYTM) and verified live:
  version.js serves 4.6.0, templates.js carries the action, and CSP, HSTS,
  and X-Frame-Options are intact. The build date did not change, so
  version.js stayed clean after the deploy.
- Next: merge PR #34 and pull main. Then remove the stray comparison
  worktree listed by `git worktree list` under the session scratchpad path,
  and the two local branches marked gone.
- Pre-existing local failures, not this branch: 16 Chromium-only tests about
  dirty editors, drafts, and revision history fail with the editor reading
  "Unsaved body remainsSaved body" (typed text plus the saved body). The
  identical 16 fail on a clean worktree of main at 8086ece, Firefox and
  WebKit pass them, and main's Quality CI run on 8086ece is green. Suspect
  the local Playwright Chromium build; `node_modules/.bin/playwright install
  chromium` is the first thing to try.
- Blockers: none.
- Assumptions: after the palette action, the app re-renders in place rather
  than jumping to the Templates folder; on an empty library that opens the
  first template, on a populated one it stays where the user was. The Home
  tile's hint copy ("Uses a folder named Templates") is unchanged.

## Decisions made without a stop

- Template bodies open with an H1 that matches the template title, because a
  note created from a template has an empty title and derives one from the
  body's first line.
- Template tags are the ones the created note should inherit (meeting,
  project, decision, reading), since tags copy over.
- No "Daily template" in the set: that title is a separate convention and
  would also list in the palette as an ordinary template.
- Template notes carry timestamps older than the tour notes so they sort
  below them in the all-notes index.

# Revision diff (2026-10-08)

Tier: Standard (one new module, touched app.js, CSS, docs, tests). Branch:
`claude/zealous-pascal-aunm2y`, from main at 8212aa0 (v4.5.0). Spec:
`tasks/spec.md`; design record:
`docs/superpowers/specs/2026-10-08-revision-diff-design.md`.

## Plan

- [x] 1. Prune `backlog.md`, retire the roadmap to `docs/archive/`, and write
      the spec (c5904a4).
- [x] 2. Red: `tests/revision-diff.spec.js`, nine tests, all failing on the
      missing Compare with current summary and API.
- [x] 3. Green: `public/js/revision-diff.js` (pure line and word diff plus
      the two details elements), app.js hands it the revision, the note,
      and the dirty flag; app.js nets -3 and its ceiling tightens to 5,982
      (b28f8fb).
- [x] 4. Refactor and verify: `renderHunks` flattened to pass the nesting
      ratchet; glyphs and changed words moved to the line's ink after the
      solid state colors measured 3.3:1 to 4.3:1 on the tints, decorations
      now carry the color; every pair clears 4.5:1 in both themes;
      screenshots in `.verify/revision-diff-{light,dark}.png`; CSP hashes
      unchanged.
- [x] 5. Full Chromium suite: 559 passed, 1 CI-only skip, and only the 8
      environment-only iPhone failures; coverage gate 43.42%; CI's first run
      caught a strict-mode locator in the coverage workflow (two rows, two
      comparison boxes), fixed in 37a2cfd. Pushed to the open draft PR #30.

## Decisions made without a stop (Vinny said build it)

- The comparison runs against the current saved note, not the previous
  revision, because Restore is the row's only action.
- `diffLines` and `diffWords` return `{ coarse, hunks | tokens }` rather
  than a bare array, so the renderer can say when the middle was too large
  to align.
- The two state tints are used as line backgrounds. If that reads as too
  much color in the shell, the fallback named in the spec is a left border.

## Lessons

- A 12px bold word is not large text for WCAG, so a solid state color on
  its own tint rarely clears 4.5:1 (dark rust on rust tint: 3.3:1). Keep
  text in the surface's ink and put the state color on the decoration.
- This container's Playwright pins a newer Chromium than the preinstalled
  one. A local config in the scratchpad dir that sets `executablePath`
  runs the suite without downloading browsers; nothing in the repo
  changes.

# Note navigation follow-ups (2026-10-08)

Tier: Standard (two new modules, touched app.js and the Home desk, markup,
CSS, tests). Branch: `claude/busy-keller-sj34zq`, restarted from main after
#27 merged. Spec: `tasks/spec.md`; design record:
`docs/superpowers/specs/2026-10-08-note-navigation-design.md`.

## Plan

- [x] 1. Spec and design record (176d9ae).
- [x] 2. Breadcrumb: `note-breadcrumb.js` renders Home > Folder > Title with
      the first two as buttons; Archive and Trash keep the plain path. app.js
      drops its renderer (-28 lines) (21a348b).
- [x] 3. Note menu: Download as Markdown exports only the open note (a `.md`,
      or a ZIP when it has images) and records no backup; Print or save as
      PDF calls the browser print dialog (df3e51c).
- [x] 4. Home tags: up to 12 most used tags with counts; a chip sets the tag
      filter, Manage tags opens the tag manager (d1ad6bd).
- [x] 5. Shortcuts sheet: `?` outside a field opens `shortcuts-sheet.js`,
      which clones the About list; the palette has a Keyboard shortcuts
      command; About gains three missing rows (8fd3ed2).
- [x] 6. Docs and ratchets: guide, README, tests README; app.js ceiling
      tightens to 5,985; deepFunctions to 10 (a6e43b4).
- [x] 7. Screenshots showed the pill's `text-transform: capitalize` also
      reached the title ("Platform Roadmap, Q4"), which predates this work.
      Titles and folder buttons now show as written, and the spec pins the
      rendered title (6f661be).
- [x] 8. Verify: `npm run verify` gates green (browser coverage 41.73%);
      CSP hashes unchanged; Chromium suite 550 passed with only the 8
      environment-only iPhone failures; screenshots in `.verify/nav-*`.

## Decisions made without a stop (Vinny asked for the follow-up PR)

- The note menu export was a bug, not a missing feature: it exported every
  note and recorded a backup. It now exports the open note only, and the
  Backup menu keeps the whole-library ZIP.
- A single note with no images downloads as a plain `.md`; with images it is
  a ZIP with the note at the root so `attachments/` links resolve.
- The Home crumb hides under 768px, where the list is the phone's home.
- The sheet clones the About list instead of keeping a second copy, so the
  two cannot drift.
- Tag chips hover with an inset accent ring rather than `--accent-soft-2`,
  which would put indigo text near 4.2:1.

## Follow-ups worth considering

- Inline capture on Home, and a recently opened list, if Home earns daily use.

# Home desk and highlights (2026-10-08)

Tier: Standard (one new module, two touched modules, markup, CSS, tests).
Branch: `claude/busy-keller-sj34zq`. Spec: `tasks/spec.md`; design record:
`docs/superpowers/specs/2026-10-08-home-desk-design.md`.

## Plan

- [x] 1. Spec and design record (fe55e49).
- [x] 2. Home: `home-desk.js` (controller, stage switching) and
      `home-desk-view.js` (text and DOM), Open to in Settings; app.js nets
      -17 lines and its ceiling tightens to 6,005 (a6e273a).
- [x] 3. Highlights: marked extension, mark styling, search hits inside a
      highlight, toolbar chip (2e5d8ed).
- [x] 4. Tests: `tests/home-desk.spec.js` (18), `tests/highlights.spec.js`
      (7), one network-isolation test; helpers pin Open to = Top note for
      older specs; the coverage workflow visits Home.
- [x] 5. Docs: guide Home section and highlight syntax, README, tests
      README, DESIGN.md Home element, PRODUCT.md, CLAUDE.md stage note.
- [x] 6. Verify: `npm run verify` gates green; Chromium suite 535 passed
      with only the 8 environment-only iPhone failures; screenshots at 1440
      (light, dark, grid), 1024, and 800 in `.verify/`.

## Decisions made without a stop (Vinny said build, no approvals)

- Open to defaults to Home; Top note restores the old landing. The first
  visit still opens Welcome, and phones keep the list.
- Home ends on anything that selects a note today (open, create, search,
  tag filter, Archive or Trash), so behavior after Home is unchanged.
  Switching folders keeps Home.
- Three quick starts instead of the mockup's four: the hero New note button
  already covers "Write a note".
- Folder chips read "All" rather than "All notes", because the unfiled
  folder is also called Notes.
- Highlights use the one accent's soft tint; multi-color highlights would
  break the one-accent rule.

## Follow-ups worth considering

- Restore the open note on reload within a tab session.
- Convert pasted `<mark>` to `==` in `html-to-markdown.js`.

## Environment notes

- The container's Chromium is 141; Playwright 1.62.1 expects 151. Local runs
  use `executablePath: /opt/pw-browsers/chromium`. Desktop specs pass
  (510 of 519 at baseline). The 8 iPhone-emulation tests fail at browser
  launch here on untouched code too, and Firefox and WebKit are not
  installed. CI covers both gaps.

# Settings fixes: update check, row hints, row layout

Tier: Standard (three app files plus tests, no new public contract).
Branch: `fix/settings-update-check-and-hints`. Nothing pushed.

## Plan

- [x] 1. Check for updates finds real releases: reads the deployed
      `version.js` with `cache: 'no-store'`, registers the new worker URL when
      it differs, and the worker passes no-store requests to the network
      (3fa3d3d).
- [x] 2. One-line hints under the Offline cache and Linked folder rows
      (a3b032e).
- [x] 3. Status-row layout: one grid per row, hint above the actions,
      Unlink at the far end (4415a6a). Approved 2026-10-01.

## Plan for #3: status-row layout

Problem: each `.data-status-row` is one flex line holding the dot, term,
value, up to three buttons, and the hint. `flex-wrap` breaks wherever the next
item stops fitting, so the break point depends on label length and dialog
width. At the 560px dialog the linked row strands Unlink alone on line two. At
390px wide, "Protect local data" and "Check for updates" drop to the left
edge, under the dot instead of the term. Evidence:
`.verify/settings-hints-*.png`.

Design: every row gets the same grid, so structure decides the break, not
width.

```
o  Linked folder          Linked to "ScratchPad-Content"
   Saves every note as a Markdown file in a folder you pick, ...
   [Write now] [Read now]                              Unlink
```

1. Red: new `tests/settings-rows.spec.js` with top-level tests (ratchet-safe).
   Link a folder through the OPFS picker stand-in from
   `tests/linked-folder.spec.js`. At 1280 and 390 wide, assert for every
   visible row: each button sits at or below the value line, each button's
   left edge is at or past the term's, and Write now, Read now, and Unlink
   share one line. At 320 wide, the dialog has no horizontal overflow.
2. Markup in `index.html`: wrap each row's buttons in
   `<div class="data-status-actions">` and move the hint above it, so reading
   order is status, meaning, then actions. Button ids stay, so `app.js` and
   `linked-folder.js` need no changes.
3. CSS in `app.css`, tokens only: `.data-status-row` becomes a grid with
   columns `7px auto minmax(0, 1fr)`. The value sits in the last column,
   right-aligned and free to wrap, so a long folder name never squeezes the
   term. The hint and actions span columns 2 to 3, and the hint drops its 15px
   indent because the column now does that job. Actions are a wrapping flex
   line with an 8px gap. `#linked-folder-unlink` gets `margin-left: auto`, so
   the one destructive action sits apart at the far end. An actions line whose
   buttons are all hidden collapses through `:has()`, so Storage protection
   stays one line once it reads Persistent.
4. Verify: settings, diagnostics, touch-targets, and linked-folder specs on
   three browsers; light, dark, and phone screenshots; `bun run verify`.

Rejected: an overflow menu for Unlink and Refresh offline copy (it hides rare
actions in the one place people look for them, and adds menu wiring), and
full-width stacked buttons on phones (heavier, and unnecessary once the break
is structural).

## Resuming From Here

- Done: #1, #2, and #3, each committed with tests. `bun run verify` green,
  coverage 39.50%, structure ratchet unchanged at 102 long and 11 deep.
- Known limit: at 320px wide, Unlink wraps to its own line (still
  right-aligned) and a long folder name wraps to three lines.
- Release: `release/v4.3.0` combines the settings work with the dependency
  updates (vendored DOMPurify 3.4.16 and marked 18.0.14; Biome 2.5.15,
  commitlint 21.2.3, Node types 26.6.3; fast-uri 3.1.8 clears an audit
  advisory) and bumps the version to 4.3.0.
- Held: Playwright stays at 1.62.1. Its 1.63 release bundles Chromium
  153.0.8010.12, which kills the page when it reads a stored directory handle
  back out of IndexedDB after a reload. That fails `linked-folder.spec.js`
  "linking writes every preserved note" every time. A five-line repro with no
  app code crashes the same way, and installed Chrome 154 passes it. Retry
  when Playwright ships a newer Chromium.
- Deferred: TypeScript 7 (a major version with a new compiler), as its own
  change.
- Next: merge the PR, then deploy after a `./deploy.sh --dry-run`.
- Follow-up: `folders.spec.js` "putFolder/getAllFolders/removeFolder
  round-trip" races startup. `gotoApp` waits for `window.ScratchpadDB`, not
  for `ensureDailyNotesFolder()`, so under full-suite load the test can read
  folders before "Daily Notes" lands. It passes alone. Have it wait for the
  Daily Notes folder first.
- Full suite after #3: 1406 passed, 33 skipped, 1 failed. This time the
  failure was `wikilinks.spec.js` "declining leaves phantom links intact" on
  Chromium (the rename dialog did not open within 5s). It passed 20 of 20
  alone, and each full run failed a different unrelated test, which fits the
  suite-saturation flakiness in `tasks/lessons.md`. CI stays authoritative.
- Blockers: none.
- Assumptions: the update check's single `GET /public/js/version.js` is the
  sanctioned carve-out recorded in `CLAUDE.md`, since it only runs on an
  explicit click and replaces the request `registration.update()` already made.

---

# High items from the 2026-09-26 usability review

Tier: Non-trivial (six coordinated changes, a new dialog, a new module, and
test rewrites). Spec: `tasks/spec.md`. Branch: `feat/high-review-items`,
stacked on `fix/critical-review-items` (PR #14). Nothing pushed.

## Plan

- [x] 1. Folder-delete dialog: wrap, primary keep, shorter labels (225cb12).
- [x] 2. Formatting toolbar on phones: wraps above the field (2e691c1).
- [x] 3. Confirm boxes: `confirmDialog` in `dialogs.js`, bulk delete through
      the permanent-delete dialog, erase-shares dialog (a36426d). Ran before
      item 4 because its extraction pays for the lines item 4 adds.
- [x] 4. Edit mode: caret at top, ⌘E, shortcut lists; read-time helpers moved
      to `markdown.js` (ba6ba70).
- [x] 5. Sidebar: one-line heading, Today row, tighter gaps (974a05c); month
      shortened so the heading fits (9a0bc99). First row 412 to 317px on
      desktop, 427 to 350px on a phone.
- [x] 6. Settings dialog, `settings.js`, gear button, palette command, spec
      migrations (5ddd3f1). CSP hashes unchanged.
- [x] 7. Gates: `bun run verify` green (coverage 39.54%, audit clean), full
      suite 1369 passed, 28 skipped, 0 failed on three browsers; light and
      dark screenshots checked; app.js ceiling lowered to 6163.
- [ ] 8. Push and PR against `fix/critical-review-items`.

## Resuming From Here

- Done: all six high items, committed on `feat/high-review-items`, every gate
  green.
- Next: the PR. After it merges, the medium items from the review are open;
  the folder action menu opening past a phone viewport is a new medium
  finding from this run.
- Blockers: none.
- Assumptions: see the spec's Assumptions section. The phone first-row target
  landed at 350px, 3px short of the 80px goal, by design choice not to touch
  the touch-target rows.

---

# Critical fixes from the 2026-09-26 usability review

Tier: Standard (three files, no new contract). Branch: `fix/critical-review-items`.
Source: the review in the 2026-09-26 session (welcome copy, mobile focus loss,
invisible focus on the editing fields).

## Plan

- [x] 1. Red: five tests across `tests/first-run.spec.js`,
      `tests/mobile-navigation.spec.js`, `tests/accessibility-semantics.spec.js`.
- [x] 2. Green: welcome copy in `public/js/seed.js`; pane-switch focus handoff
      extracted to `public/js/mobile-view.js` (wired in `index.html`, the
      service worker precache, and `jsconfig.json`) plus `tabindex="-1"` on the
      title heading; `:focus-visible` rules for the title input and body
      textarea in `app.css`. The app.js ceiling drops from 6173 to 6168.
- [x] 3. Gates: `bun run verify` green (coverage 39.35%, audit clean); full
      suite 1334 passed, 28 skipped, 0 failed on three browsers.
- [x] 4. Commits 1cde6ba (seed copy), 060e65b (mobile focus), 688d3cb (focus
      rings) on `fix/critical-review-items`. Nothing pushed.

## Resuming From Here

- Done: all three critical items, committed on the branch, suite and verify
  green.
- Next: push and open a PR when Vinny says so. The high and medium items from
  the 2026-09-26 review are still open; the sidebar height and the edit-mode
  caret position are the next two by impact.
- Blockers: none.
- Assumptions: the palette shortcut stays ⌘⇧P and the copy changes to match,
  rather than moving the palette to ⌘K. Focus moves on every narrow-screen
  pane switch, not only when it would be lost.

---

# Interaction polish: four React Bits ports (2026-09-20)

Tier: Non-trivial (three new modules, shared toast code, a new touch gesture).
Spec: `tasks/spec.md`. Branch: `feat/interaction-polish`. Nothing pushed.

## Plan

- [x] 1. Toast burn-down. Move `toast()` into `public/js/toast.js` with a
      pausable clock and the Undo bar. Red first in `tests/toast.spec.js`.
- [x] 2. Task tick. Keyframes on `.task-checkbox.is-just-toggled`, plus one
      statement in `toggleTaskAt`.
- [x] 3. Hold to confirm. `public/js/hold-confirm.js`, two dialog buttons, a
      `holdToConfirm` test helper, three call sites moved to it.
- [x] 4. Swipe row. `public/js/swipe-row.js`, delegated from the note list,
      actions through the bulk archive and trash paths.
- [x] 5. Gates: full suite on three browsers, `npm run verify`, CSP hash
      check, light and dark screenshots, DESIGN.md and guide notes.

## Resuming From Here

- Done: all four interactions, on `feat/interaction-polish`, nothing pushed.
  Commits 7e6c101 (spec), 2d658f0 (toast), 93c5e15 (tick), 26a2dde (share
  test move), 6020e04 (hold), 5981754 (swipe), cb4b48e (test race fix),
  93152cd (app.js ceiling 6,204 to 6,173), plus the docs commit after it.
- Verified: the full suite ran 1,318 passed, 28 skipped, and 1 failed. The
  failure was a race in the new swipe test helper, fixed in cb4b48e and then
  green across 225 repeated runs. `npm run verify` exits 0: coverage 39.14%
  against the 36.2% floor, structure 102 long and 11 deep, audit clean. The
  CSP hashes did not change. Screenshots of all four surfaces sit in
  `.verify/`, light and dark.
- Final run on 61338b6: the whole suite passed, 1,319 passed and 28 skipped
  on three browsers, exit 0.
- Next, Vinny's call: merge the branch (`git merge --ff-only
  feat/interaction-polish` from main), then a version bump and deploy through
  `/release-prep`. A real phone is worth five minutes before release, because
  every swipe test uses synthetic pointer events.
- Coverage dipped 0.18 points because the coverage gate drives one fixed
  journey and the three new modules add lines it only touches in passing.
  Extending that journey with a toast hover and a task toggle would win it
  back.
- Blockers: none.
- Assumptions: 1,000 ms is the right hold. Text-only rail buttons are enough.
  Search results do not swipe. Swipe actions wait while an edit is unsaved.
- Left alone: the uncommitted `shadcn` devDependency, `bun.lock`,
  `skills-lock.json`, and `.mcp.json`. `.mcp.json` was reformatted with Biome
  in place, because the format sweep covers untracked files and it blocked
  every commit. The `.verify/shot-*.cjs` scripts are throwaway.

# Architecture diagram with Archify (2026-09-11)

Tier: Standard (a docs-only artifact; no app, test, or deploy change).

Output: `docs/architecture/scratchpad.architecture.json` is the source and
`docs/architecture/scratchpad-architecture.html` is the rendered viewer. Both
are uncommitted, and `docs/` already sits outside the deploy scope.

- [x] Map the topology from code rather than memory. The service worker skips
      non-GET requests and `/api/share*`, so the share POST bypasses it
      (`public/service-worker.js:126` and `:151`).
- [x] Author 10 components and 10 relationships with 17 source references
      pinned to a30b207. Deliver at `showcase` quality: 9/9 checks, 0 errors,
      0 warnings.
- [x] Pass `visual-check` at 1440x900, 1600x1000, 1920x1080, and 2048x1320.
      Two correction rounds fixed a 27px overflow at 1440x900, two labels
      hugging their nodes, and a three-bend route.
- [x] Fix the copy the vinny-voice pass flagged: one passive phrase, one
      fragment, and "every page" where the function covers every response.
- [x] Wrap only `apigw` and `lambda` in the Share API group, in a third round
      Vinny approved. The renderer puts every boundary bottom 20 units below
      its lowest member, whatever `pad` says. A group sharing the AWS region's
      bottom row drew on its border.
- [x] Run the repo gates on the new files. `biome lint`, `check:format`, and
      the pre-commit HTML sink patterns all pass.

## Resuming From Here

- Done: the diagram above, committed as 587e903 and pushed to origin/main.
  Spec SHA-256 2fdc1eb5, artifact SHA-256 ce6620b2.
- Next: nothing required. After an architecture change, bump
  `meta.repository.revision` and deliver again so source links track the code.
- Blockers: none.
- Assumptions: `docs/architecture/` is the right home. Regenerate from the
  repo root with
  `node .claude/skills/archify/bin/archify.mjs deliver architecture <spec> <html> --quality showcase --repo-root .`

# Quick capture test: an async wait that never waited (2026-09-11)

Tier: Standard (two test files and a test index row; no app change).

Root cause: `page.waitForFunction` does not await an async predicate, so the
test's wait for the second capture passed at once. The toast check before it
can match the first capture's toast, so a slow second write lost the race in
CI (run 34602801946). A probe predicate that always resolved `false` passed in
68 ms. A repro that slowed `putIfUnchanged` by 1.5 s failed every time with
the old wait and passed with `expect.poll`.

- [x] Move the two quick capture tests from daily-note.spec.js into the
      existing quick-capture.spec.js (7c6cd06). daily-note.spec.js sat at its
      405-line ceiling unformatted, so it could not take an edit in place. An
      accidental overwrite of quick-capture.spec.js was caught by a
      `git status` pre-check and restored before any commit.
- [x] Replace the wait with `expect.poll` over a database read (fd6b22e).
      Ten repeated runs and all three browsers green.

## Resuming From Here

- Done: both commits above, plus two lessons in lessons.md, pushed as
  6c50029. The full local suite passed (1199 tests, 28 skipped), and CI run
  34611134288 passed all four quick-capture.spec.js tests on three browsers.
- Next, Vinny's call: `wikilinks.spec.js:110` and `pwa.spec.js:10` use the
  same async `waitForFunction` form and may flake the same way. The guide
  popup test still fails in CI on all three browsers and keeps main red.
- Blockers: none.
- Assumptions: none outstanding.

# Save a shared note into your own Scratchpad (2026-09-11)

Tier: Non-trivial (two surfaces, a new module, and the privacy test contract).
Spec: `docs/superpowers/specs/2026-09-10-save-shared-note-design.md`
Plan: `docs/superpowers/plans/2026-09-10-save-shared-note.md`

## Plan

- [x] Design approved; spec and plan committed (fc949ef).
- [x] Commit gate unblocked: `.saggar/` excluded in biome.json (639d663), and
      share.js plus the isolation spec formatted on their own (94112e2).
- [x] Task 1: the app saves a stashed note (d52924f). Red, then green on
      Chromium, Firefox, and WebKit.
- [x] Task 2: the viewer's Save to my Scratchpad button (7367adc). Red, then
      green on three browsers; CSP hashes unchanged; isolation test added.
- [x] Task 3: copy in guide, privacy, PRODUCT.md, the test index, and the old
      spec's pointer (bb75ffa). The first commit attempt failed because the
      format sweep handed Biome only the ignored `.saggar/project.json`, and
      Biome exits 1 when it processes nothing. Fixed first (04e0524).
- [x] Error color (0253cb8): the visual check showed the save error in body ink.
      `.share-link-error` used the undefined `--danger` token. It now uses
      `--rust`, guarded by a computed-color assertion that failed first
      (rgb(33, 30, 26) instead of rgb(176, 74, 63)).
- [x] Task 4: `bun run verify` green (coverage 39.32% against the 36.2%
      floor, structure 102 long and 11 deep, audit clean). Full suite green:
      1199 passed and 28 skipped on three browsers, 39 more passing tests
      than the v4.1.1 run. Visual check in `.verify/` passed in light and
      dark at 1280 and 400 pixels. Lessons distilled into lessons.md.

## Resuming From Here

- Done: SHIPPED as v4.2.0 on 2026-09-11. Release commit 5463aa3 is pushed,
  deployed with `./deploy.sh` (invalidation I4EGA7BRGLROWEZZM09Z14O3JI), and
  verified live: version.js serves 4.2.0, shared-copy.js returns 200, the
  share shell at `/s/<id>` carries the save button, and CSP, HSTS, and
  X-Frame-Options are intact.
- Next: check the Quality CI runs for 08cc7ff and 5463aa3. The last run on
  main before this work (6a48a84) failed on the guide popup test in all three
  browsers, so compare any red run against that test before blaming this
  feature.
- Leftovers, not committed: `.verify/share-save-shots.mjs` (the throwaway
  screenshot script) and `tasks/implementation-notes.md` (the deviation
  ledger, already distilled). The `rm` of the script was declined, so both
  wait for Vinny.
- Blockers: none.
- Assumptions: none outstanding.

# Linked folder: a slow read must never delete the files it adopts (2026-09-05)

Tier: Standard (one module, one spec file, no public contract change).

Root cause (traced 2026-09-05 against ~/Projects/ScratchPad-Content):
`applyFile` records a path for each adopted note and stores it through
`putNoteRecord`, which schedules `flush` 800 ms later. `flush` looks each
pending id up in `state.notes`, which `readAll` only refreshes via
`api.reload()` after the whole walk. A note missing from memory is treated
as trashed and its remembered path is removed, so a read longer than 800 ms
deletes the source files it just imported and writes nothing back. The spec
promises files are never deleted except for a trashed note.

## Plan

- [x] RED: `tests/linked-folder.spec.js` — slow the real `ScratchpadDB.put`
      so the write-back fires mid-read; assert adopted files survive and
      still receive their id afterwards. Watch it fail on `exists` = false.
- [x] GREEN: `public/js/linked-folder.js` — hold write-backs while a read is
      in flight (counter), skip a flush that fires mid-read without clearing
      `pending`, and schedule the deferred flush when the read finishes.
- [x] Linked-folder spec on all three browsers (12 passed, 6 WebKit skips)
      and `npm run verify` green. Full suite: see Resuming From Here.
- [x] Full suite 1160 passed / 28 skipped (2.2 m). Committed as a
      fix(data) commit plus this docs(tasks) commit; lesson distilled into
      lessons.md.

## Resuming From Here

- Done: read-race fix (d0d9339) with a regression test; verify gate and
  full suite green. SHIPPED as v4.1.1 (`1dbaee6`) on 2026-09-05, deployed
  as scratchpad-deploy, invalidation I4ZFMA8Y9FEI30S8OYVUE90WLN, verified
  live (version.js 4.1.1 / 2026-09-05, guard present in linked-folder.js,
  CSP and HSTS unchanged). The content folder is reconciled: 83 of the 85
  imported notes are in Blogs on disk and in the app, one is unfiled by
  choice (September Read List), one was trashed (Blog Posts); zero
  duplicate ids, the empty `blog/` directory removed.
- Next: `git push origin main` (6 commits ahead) on an explicit go-ahead.
  Optional, Vinny's call: four pre-import posts still unfiled at the root
  (CI/CD pipeline, skills guide, LLM critics, long-titled bottleneck), and
  five same-title note pairs at the root with a "-2" suffix.
- Blockers: none.
- Assumptions: none outstanding.

# One-pass train v3.22 → v4.1 — complete (2026-09-01)

All six features are implemented, verified, and committed locally, one
release each: v3.22.0, v3.23.0, v3.24.0, v3.25.0, v4.0.0, v4.1.0. Nothing
from v3.21.0 onward is pushed or deployed; production serves v3.19.0 and
origin has v3.20.0. Port 8080 is occupied by a `python -m http.server`
serving another project, so tests run with `SCRATCHPAD_TEST_PORT=8091`.

## Release commits

- v3.22.0 `dbe1147` unlinked mentions · v3.23.0 `5732cd0` callouts ·
  v3.24.0 `e4d4a76` syntax highlighting · v3.25.0 `ede76da` templates
  folder · v4.0.0 `1ea58e7` image attachments · v4.1.0 `2c4e5aa` linked
  folder. Each has its spec and plan under `docs/superpowers/` and a full
  three-browser gate recorded in the commit message.

## Resuming From Here

- Done: the whole train. Final suite 1157 passed / 27 skipped (documented:
  Firefox synthetic clipboard, Chromium-only real clipboard and drag/drop,
  WebKit cannot persist a directory handle, CI-only guide popup).
- Next, in order, each on an explicit go-ahead:
  1. `git push origin main` (47 commits ahead).
  2. DONE 2026-09-02 03:36Z: the security-headers function is published
     to LIVE with `img-src 'self' blob: data:` (verified at the edge on /
     and /s/; the other seven headers unchanged). deployAll.sh would
     republish the same code harmlessly.
  3. `./deploy.sh --dry-run`, confirm the scratchpad-deploy identity, then
     `./deploy.sh`. One deploy carries v3.20 through v4.1. deploy.sh now
     invalidates `/public/*` and the worker precaches with cache: 'reload'
     (`daea59e`, `9465818`), so the five-minute stale-asset window is gone.
  4. Hands-on checks that automation could not do: plain-text paste
     bypass — DONE, verified by hand 2026-09-02 (rich paste converts, ⌘Z
     undoes, the browser's plain-text shortcut pastes raw text). Still
     open: linking a real directory in Chrome (tests use the origin-private
     file system).
- Blockers: none.
- Open discrepancies: `scripts/release-gate.mjs` is named in lessons.md but
  was never committed (today's gate is verify + suite); the 8080 squatter
  is outside this repo.
- Assumptions: app.js sits at 6202 (ratchet 6203, ceiling 6204); db.js at
  408 under its 418 allowance; the coverage floor stayed 36.2% while the
  measured value drifted from 40.20% to 39.41% as untested-by-workflow
  modules grew — raise the floor or extend the coverage workflow when the
  next feature lands.

## Release train after v3.19 (approved order)

Per-feature groundwork lived in `tasks/roadmap.md` (2026-09-01, retired to
`docs/archive/2026-09-01-release-train-roadmap.md` once every item shipped): what each
feature touches today, the proposed shape, the decisions its design gate
must settle, and the cross-cutting ratchet, CSP, sanitizer, and precache
constraints. Two discrepancies found while writing it:

- `scripts/release-gate.mjs` is referenced above and in `tasks/lessons.md`
  but was never committed; today's gate is `npm run verify` + `npm test`.
- `public/js/version.js` carries an uncommitted build-date bump to
  2026-09-01 while the v3.19.0 commit says 2026-08-30.
- The "scope picker" in the v3.20 line no longer exists (removed in
  `e51b143`); operators compose with the lifecycle switch and tag chip.

Each feature gets its own brainstorm → spec + plan under `docs/superpowers/`
→ TDD → ship cycle, one feature per release. Standing constraints: zero
network (`network-isolation.spec.js` untouched), vendored-only deps,
tokens-only CSS, no inline `<script>` changes, structure/format baselines
tightened or held, real deploys gated on an explicit yes.

- [x] **v3.20 Search operators** (committed 2026-09-01 as v3.20.0) — `tag:`, `title:`, `folder:` composing with
      the scope picker (from `backlog.md`); search.js + search-view plumbing +
      guide copy
- [x] **v3.21 Paste as Markdown** (committed 2026-09-01 as v3.21.0) — HTML clipboard → Markdown on paste in the
      editor; vendored minimal converter; establishes the paste handler that
      v4.0 images later extends
- [x] **v3.22 Unlinked mentions** (committed 2026-09-01 as v3.22.0) — extend the backlinks panel with
      plain-text mentions of the note title, one-click "link this"
- [x] **v3.23 Callouts** (committed 2026-09-01 as v3.23.0) — `> [!NOTE]` marked extension + token CSS; warms the
      renderer-extension pattern; keep `share.html`'s viewer working under CSP
- [x] **v3.24 Syntax highlighting** (committed 2026-09-01 as v3.24.0) — vendored highlighter scoped to ~10
      common languages (~30KB), payload-conscious
- [x] **v3.25 Templates folder** (committed 2026-09-01 as v3.25.0) — convention + "New note from template"
      palette command; mirrors the daily-template precedent
- [x] **v4.0 Image attachments** (committed 2026-09-01 as v4.0.0; CSP publish required before deploy) — DB_VERSION 4→5 (blob store), backup
      schema 5, export strategy decision, size caps, paste/drop; decide
      shares stay text-only (recommended — object URLs are per-browser)
- [x] **v4.1 Linked plain-text folder** (committed 2026-09-01 as v4.1.0; Chromium-only by platform) — File System Access two-way `.md`
      round-trip with a user-chosen local directory; biggest and last; it
      inherits the image-export decisions from v4.0; never use the word
      "sync" in copy (terminology ban)