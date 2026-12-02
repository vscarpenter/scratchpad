# Scratchpad improvement roadmap

Written 2026-11-30 from a review of `main` at b018183 (v5.0.0). Four
independent reviews covered architecture and performance at scale, tests and
delivery, the product in a running browser, and data durability and security.
I re-checked the highest-stakes claims against the code before writing them
down. The review changed nothing in the repo.

## Where the app stands

Scratchpad is in better shape than most apps its size. The reading view, dark
mode, quick capture, search, and the share dialog are strong. The privacy
promise holds in code: the only network calls are the share API, the update
probe, and the service worker's same-origin fetches. The Lambda tests cover
97.8% of lines, the linked-folder checker proves it can fail, and
`network-isolation.spec.js` turns the product promise into a test.

The gaps cluster in four places, and none of them shows up on a quick look:

1. Three reproduced ways to lose text, all in the seams between tabs, drafts,
   and timestamps. For an app whose promise is "your notes stay here," these
   come first.
2. The writing loop. Edit mode shrinks the note to a 478px box, jumps back to
   the top, and Cmd+S throws you out of the editor.
3. Scale. Everything is quick at 500 notes. At 10,000, opening a note takes
   1.3 seconds and a search takes up to 3.8 seconds, because every change
   rebuilds the whole list and runs a search nobody asked for.
4. Delivery. CI takes 35 to 54 minutes, nothing requires it to pass before a
   merge, and no release can be traced to a tagged commit.

"100% better" here means closing those four gaps without disturbing what
already works. The scorecard makes that measurable.

## Scorecard

| Measure | Today | Target | Phase |
| --- | --- | --- | --- |
| Data-loss paths | 3 reproduced, 3 more found by reading | 0 | 1 |
| Typing at risk if the tab dies | Everything since the last 350 ms pause, with no cap | At most 2 s | 1 |
| Open a note, 2,000 notes | 250 ms | Under 50 ms | 3 |
| Open a note, 10,000 notes | 1,310 to 1,446 ms | Under 100 ms | 3 |
| Search keystroke, 10,000 notes | 2,763 to 3,811 ms | Under 200 ms | 3 |
| Cold load, 10,000 notes | 1,104 ms | Under 400 ms | 3 |
| Note visible while editing at 1440x900 | About 5 paragraphs, against 9 while reading | Same as reading | 2 |
| Tab stops before the first note | 28 | Under 10 | 2 |
| CI wall time per change | 46 min median, run twice per change | Under 15 min | 0 |
| PRs merged before CI finished | The last four (#44 to #47) | 0 | 0 |
| Releases with a git tag | 0 | Every release | 5 |

Timings come from a benchmark that seeded notes of 300 to 3,000 words through
`ScratchpadDB.bulkPut` and measured a headless Chromium on Apple Silicon. Each
number is a median of three cold runs.

## How to read this plan

Phases run in order. Items inside a phase are independent and can ship as
separate PRs. Each item cites its evidence, so whoever picks it up can start
from the code instead of from this page. S is a few hours, M is one or two
days, and L is longer and ships in slices. Tiers follow `CLAUDE.md`: an item
marked Non-trivial goes through `/qspec` and a design approval first.

One constraint shapes the order. `app.js` sits at its ratchet ceiling with
zero slack, so every fix that adds a line there has to remove one. `db.js` has
nine lines of room. Phase 3's extractions free that headroom. If a Phase 1 or
Phase 2 item can't pay for its lines, pull the matching extraction forward
rather than raise a ceiling.

## Phase 0: make `main` trustworthy (half a day)

Every later phase lands through CI, so the first job is making CI fast and
binding.

| ID | Change | Evidence | Size |
| --- | --- | --- | --- |
| 0.1 | Run the three browsers as a matrix of parallel jobs, raise CI `workers` to 2 to 4, cancel superseded runs, skip docs-only changes, and upload the Playwright report on failure. | `playwright.config.js:14` forces one worker in CI. That dates from the guide popup flake, which turned out to be an app bug fixed in adaf5ff. The browser step took 3,133 s of a 53.9-minute run. Installing all three browsers took 64 s, so a browser cache would save about 20 s per job and isn't worth the extra step. | S |
| 0.2 | Require a PR and a passing `Quality gate` check on `main`. | The `main-protection` ruleset blocks only deletion and force-push. #44 merged while its check was failing and turned `main` red (run 43125325988). | S, a GitHub setting (decision 2) |
| 0.3 | Pin `timezoneId` and `locale` in the Playwright config's `use` block. | 14 date-sensitive specs run on local time, which is Chicago here and UTC in CI. That's what broke `backup-reminder.spec.js:26` across the November 1 DST change. | S |
| 0.4 | Restore the pinned Chromium build with `node_modules/.bin/playwright install chromium`. | Headless shell 1234 is missing on this machine, so `npm test` and the coverage step of `npm run verify` can't launch locally today. Every reviewer had to point Playwright at build 1255 instead. | S |

## Phase 1: close the data-loss paths (a 5.0.x patch)

These break the product's central promise, so they ship as a patch before any
new feature.

| ID | Change | Evidence | Size |
| --- | --- | --- | --- |
| 1.1 | Route every metadata write (pin, archive, trash, move, tag, and title blur) through one read-patch-write transaction, and snapshot to History whenever a body would be overwritten. | Reproduced: tab A has unsaved edits, tab B saves a paragraph, tab A pins the note, and B's paragraph is gone from the note and from History. A dirty tab skips the refresh (`app.js:412`), then `togglePin` writes its stale copy (`app.js:2883`) through `putNoteRecord`, which skips the version check (`app.js:317`). Trash, archive, and title blur take the same path. Only Save uses compare-and-put. | M, Non-trivial |
| 1.2 | Cap the draft debounce at 1 to 2 s, flush drafts on `visibilitychange` and `pagehide`, and warn on `beforeunload` while edits are unsaved. | Reproduced: 44 characters typed 140 ms apart left only `"t"` in the drafts store. `debounce` has no maximum wait (`app.js:422`), and no draft code listens for the page hiding. The note never autosaves, so the draft is the only safety net. | S |
| 1.3 | Store the note version each draft started from, and offer recovery whenever the draft differs from the note. | Reproduced: after the tab closed, one pin hid a long unsaved draft, and the next edit overwrote it. `app.js:3194` skips the prompt when `draft.updatedAt <= note.updatedAt`. A pin, tag, move, another tab's save, or a linked-folder read all move that timestamp. | S |
| 1.4 | Resolve every DB write on transaction completion, show draft-save failures in the unsaved indicator, and give `QuotaExceededError` its own message. | `put`, `putDraft`, `putRevision`, `putFolder`, and `putShare` resolve when the request succeeds (`db.js:73`, `105`, `153`, `205`, `330`), so an abort at commit looks like success. `transactionDone` already exists at `db.js:84`. | S |
| 1.5 | Snapshot each note that a "Replace matching ids" import overwrites. | `app.js:5220` and `db.js:265` replace in place with no History entry, so restoring an older backup can erase newer text for good. | S |
| 1.6 | Request persistent storage after the first save, show a one-time notice to Safari users who haven't installed the app, and count only JSON or encrypted exports as a backup. | `persist()` runs only from a button (`app.js:4044`). Safari clears script-writable storage for a site that goes seven days of browser use without a visit, unless it's installed to the Home Screen. A Markdown ZIP export marks the backup fresh (`app.js:4842`), but it can't bring back Trash, History, drafts, or images. | S |
| 1.7 | Load notes before startup housekeeping, give each housekeeping step its own error handling, and reset the cached connection on `db.onclose`. | Trash purge, share pruning, and share sync share one `try` with `loadAll` (`app.js:5930`). If any of them fails, the app says it couldn't open its database and shows no notes and no Export. | S |
| 1.8 | Tighten the sanitizer: forbid `background`, `poster`, and the media elements, allow image sources only as the `blob:` URLs attachments use, set `SANITIZE_NAMED_PROPS`, and add a test that renders hostile content and asserts zero requests. | Reproduced: `<table background>` and `<video poster>` survive sanitizing and fetch off-origin images, and `![](/api/share/…)` fires a same-origin GET on render. `stripRemoteAssets` checks only `[src]` (`markdown.js:135`). In production the CSP is the only layer stopping this today. | S |

## Phase 2: the writing loop

These come from driving the running app at desktop, tablet, and phone sizes
in both themes. The core loop is where the product principle "the tool
disappears into the writing" fails most often today.

| ID | Change | Evidence | Size |
| --- | --- | --- | --- |
| 2.1 | Let the edit textarea grow with its content so the stage scrolls, carry the reading position into the editor, and pad the focus ring away from the text. | The textarea is a fixed 478px box over 6,606px of content. `app.js:2123` resets the scroll to the top on every edit entry, though `reading-place.js` already stores the position. | M |
| 2.2 | Keep focus with the writer. Cmd+S saves in place and keeps the caret, and Esc or Cmd+E finishes. Focus moves to the note after opening one and after leaving edit. Today's note opens ready to type at the end. | Save and Enter-to-open both leave focus on `<body>`. Cmd+Shift+D opens today's note in read mode, so typing does nothing. Cmd+E puts the caret at position 0. | S to M (decision 3) |
| 2.3 | Discard an untouched empty note instead of saving it. | Cmd+N and then clicking another note leaves an empty "Untitled note" in the list. | S |
| 2.4 | Put the backup chip in the layout flow, keep it neutral until the user has written something, make "Export now" export, and add an Export button beside "No backup recorded" in Settings. | A red "Never backed up" chip greets a brand-new user, opens a four-item menu rather than exporting, and covers the last list row on phones. | S |
| 2.5 | Fit more notes in the list: remember whether the calendar is collapsed, cap its width on tablets, strip Markdown from previews, and put the time on the title line in every row. | At 1440x900 the list shows three of 40 notes below a 230px calendar. A tablet shows two. Previews show raw `[ ]` and table pipes. | S to M |
| 2.6 | At 768px and wider, remove the list-header controls that the v6 navigation already provides, and make the palette honor the `>` prefix that the search box advertises. | The list header repeats Notes, Archive, Trash, Settings, About, and Home. Settings and Search each appear twice in the tab order, and "Home" and "Notes" each name two or three different things. | M, touches the v6 layout (decision 4) |
| 2.7 | Arrow keys and j/k move through the note list, and tag chips leave the tab order. | Walking 40 notes by Tab takes about 100 stops. | M |
| 2.8 | Move the Guide, About, Privacy, and Terms footer out of the app shell and into About or Settings. | It costs 40px on every viewport, including phone edit mode. | S |
| 2.9 | Each History entry says what changed: words added and removed, the first changed line, and a relative time. | Three identical "Saved Nov 30, 2026, 10:26 PM" cards can't be told apart. | S |
| 2.10 | Copy pass on the Welcome note, guide, and About. | `seed.js:43` and `guide.html:597` say "no sync," which the terminology rule bans. `seed.js:30` promises "no save button" while the editor has one. `guide.html:224` and `about.html:289` describe the retired date rail, and the About mockup still shows v5. The guide says to type a title, but Cmd+N focuses the body. | S |
| 2.11 | Settings fixes: a green dot beside "Not linked," "Erase local data" wrapping onto two lines, and note counts that disagree (41 in Settings, 42 in the backup menu). | Seen in the Settings screenshot. | S |
| 2.12 | A single-row, scrolling format toolbar on phones. | It wraps to two rows, and the editor starts 362px down an 844px screen before the keyboard opens. | S |

## Phase 3: fast at 10,000 notes

Measure first, take five small wins that remove about half the work, then
extract the store and the list so the large wins have a home.

| ID | Change | Evidence | Size |
| --- | --- | --- | --- |
| 3.0 | Commit the review's benchmark as `scripts/bench-scale.mjs` with budgets at 2,000 and 10,000 notes. Run it on demand, not on every CI run. | The scorecard numbers came from a script in a temporary session folder. | S |
| 3.1 | Search only when there's a query. | `renderSidebar` calls `currentSearchResults()` unconditionally (`app.js:1384`). With an empty query it still strips Markdown from every body, which is 424 ms of a 1.32 s render at 10,000 notes. | S |
| 3.2 | Search once per render and pass the results down. | Each keystroke runs `searchNotes` twice (`app.js:2347` and `app.js:1384`) and sometimes three times (`app.js:2488`). | S |
| 3.3 | Read the scroll position before changing the DOM. | `ScratchpadPlace.hold()` reads `scrollTop` right after the list rebuild (`reading-place.js:105`), which forces a 390 ms layout at 10,000 notes. Measured on 2026-12-01: moving the read doesn't shorten time to paint, because the frame lays out every row once either way. See `tasks/todo.md`; 3.9 is where that layout gets cheaper. | S |
| 3.4 | Create date formatters once. | Each row calls `toLocaleDateString` (`app.js:544`), costing 165 to 181 ms at 10,000 notes. | S |
| 3.5 | Purge Trash through the `deletedAt` index instead of a second full read. | Boot reads the whole notes store twice (`app.js:2327` and `app.js:2335`), 120 ms each at 10,000 notes. | S |
| 3.6 | Add `defer` to every script tag. | None of the 42 tags has it. Deferred classic scripts and module scripts share one ordered queue, so files can later become modules one at a time. Behavior doesn't change, because the tags already sit at the end of `<body>`. | S |
| 3.7 | Extract `note-model.js`: normalizing, title derivation, lifecycle checks, formatters, excerpts, and a derived-text cache keyed by note id. | These are pure functions, and moving them removes the `deriveTitle` and `isTrashed` wiring passed into about 10 modules. Notes are changed in place (`Object.assign` at `app.js:2771`, `2818`, and `2885`), so the cache must recheck the title, body, and tags rather than key on the object. | M |
| 3.8 | Extract `note-store.js`, the one write path. It owns the IndexedDB write, the cross-tab broadcast, and the linked-folder notify. It emits the ids that changed and keeps a link index, and it wraps the transactional patch from 1.1. | 40 places change `state.notes` and 54 call `renderAll()`, and every write repeats the same three steps. Backlinks and mentions rescan every note on each open, save, or pin. | L, Non-trivial |
| 3.9 | Extract `note-list.js` with keyed row reuse, one delegated click handler, and `content-visibility: auto` on rows. | `renderSidebar` replaces every row (`app.js:1430`), leaving 31,800 listeners at 10,000 notes. `content-visibility` alone cut time to paint at 10,000 notes from 1.33 to 1.51 s down to 0.97 to 1.05 s in the review's A/B test. | M to L |

Later, once 3.8 and 3.9 land, consider these:

- Move import and export, plus the command registry, out of `app.js` and load them on first use.
- Switch to native ES modules with versioned URLs, since unfingerprinted assets cached for 5 minutes can mix two releases during a deploy.
- Make the service worker cache-first for everything except the HTML shells and `version.js`.

Loading note bodies on demand, or moving search into a worker, only matters
past 10,000 notes.

## Phase 4: gates that catch what matters

| ID | Change | Evidence | Size |
| --- | --- | --- | --- |
| 4.1 | Move the pre-commit raw-DOM check into a `check:dom` script that verify also runs. Add the CSP hash check to verify, run the linked-folder checker as its own CI job, and lint PR titles with commitlint. | The DOM guard runs only in a local hook, and `bd init` once disabled that hook. The CSP check takes about a second and isn't in verify. `main` has subjects like "chore: changes." | S |
| 4.2 | Make the dev server send production's security headers, and fail any test that triggers `securitypolicyviolation`. Add `node --test` cases for both CloudFront functions and a parity check for `ROOT_FILES`. | No browser test runs under the CSP. The router function is a security control with zero tests, and its file list is a hand-made copy of the list in `deploy.sh`. | S to M |
| 4.3 | Measure coverage per test, and ratchet it per file for the riskiest modules. | The gate measures one scripted walk-through, so share-manager shows 10.8%, share-controls 13.1%, zip 21.1%, linked-folder 26.5%, and crypto 27.3%, even though each has its own specs. | M |
| 4.4 | Turn on a curated set of Biome's recommended rules with a baseline, and fix what it finds. Disable `noRedundantUseStrict`, because those `'use strict'` lines are the adaf5ff fix. | A trial run found 5 errors and 28 unused variables, including the dead functions `isNarrow` (`app.js:286`) and `openOverflowMenu` (`app.js:2419`). | S |
| 4.5 | Count production code and tests separately in the structure ratchet, skip `test.describe` wrappers, and fail when a ceiling has slack. | 50 of the 99 "long functions" are describe wrappers. `db.js` is allowed 418 lines and has 409. | S |
| 4.6 | Replace the async `waitForFunction` calls and the 20 `waitForTimeout` sleeps with `expect.poll` and `page.clock`. | `pwa.spec.js:10` and `wikilinks.spec.js:110` still use the form that `tasks/lessons.md` says passes at once. | S |
| 4.7 | An axe scan of all six pages in both themes, Chromium only. | All accessibility checks today are hand-written assertions. | M |
| 4.8 | Have the weekly vendor check open or update one issue instead of failing, then update marked and DOMPurify. | It has been red for 13 weeks, because any patch release fails it. Its last run reported marked 18.0.14 against 18.4.0 and DOMPurify 3.4.16 against 3.5.0. Confirm both against the registry before updating. | S |

## Phase 5: releases you can trace

| ID | Change | Evidence | Size |
| --- | --- | --- | --- |
| 5.1 | Make `deploy.sh` refuse a dirty tree or a HEAD that isn't `origin/main`, assert that the caller is the `scratchpad-deploy` identity, and tag `v<version>` after a successful deploy. | Deploys ship the working tree with no git check, and the repo has no tags. Threat-model F2 (deploy identity not asserted) is still open at `deploy.sh:76`. | S to M |
| 5.2 | Set the build date in the release commit instead of rewriting `version.js` at deploy time. | `deploy.sh:107` rewrites the tracked file, which is why `version.js` is dirty right now (2026-11-13 locally, 2026-11-11 in HEAD). | S |
| 5.3 | Decide whether the release-prep skill belongs in the repo, and fix its stale steps if it does. | `.claude/skills/release-prep/` is untracked. It suggests a commit subject that commitlint rejects, and it publishes the CSP after the deploy, the reverse of the order `deployAll.sh` uses. | S |

## Phase 6: docs and repo hygiene

This is one small PR, and it can land at any point.

- Fix doc drift. `PRODUCT.md` cites 60 spec files (there are 96), 24 design
  specs (30), and v4.1.1. `CLAUDE.md` says shares expire after 7 days (they
  expire after 7, 14, 21, or 30) and calls the share endpoint a Function URL
  (it's API Gateway). `CONTRIBUTING.md` and `tests/README.md` still describe
  the guide popup skip removed on October 2, and `tests/README.md` omits 35
  spec files. `README.md:173` tells people to hand-edit `version.js`.
  `backlog.md` still lists the revision diff that shipped in #30.
- Move these to `docs/archive/`: `GSD-Design-Reference.html`,
  `design-reference.html`, `IMPECCABLE-AUDIT.md`, `ui-design-suggestions.md`,
  `ScratchPad-PRD.md`, and `sample-notes-backup.json`. Only old specs cite them,
  apart from the PRD pointers in `README.md` and `CLAUDE.md`, which move with
  it.
- Cut `tasks/todo.md` (1,077 lines and more than 20 "Resuming From Here"
  blocks) down to current work. Git keeps the history.
- Switch the `npm run` chains in `package.json` and the hooks to `bun run`,
  and delete the ignored `package-lock.json` and `pnpm-lock.yaml` once you
  confirm nothing uses them.

## Phase 7: features for the daily habit

Each needs its own design approval. They come after Phases 1 to 3, because
each adds code to the paths those phases simplify.

- A daily-note loop. Today's note opens ready to type at the end, with
  previous-day and next-day shortcuts, `{{date}}` and `{{weekday}}` in the
  Daily template, and an optional carry-over of yesterday's unchecked tasks.
  This is the habit `PRODUCT.md` promises.
- Saved searches as smart lists in the navigation, built on the existing
  `tag:`, `title:`, and `folder:` operators and stored locally.
- One switcher: merge the palette and the search box's `>` mode, opened by
  both ⌘K and ⌘⇧P.
- From `backlog.md`: WebMCP once Chrome ships it in stable, Markdown
  footnotes, and manual note order inside folders.
- Security hardening: Trusted Types in the CSP, which narrows threat-model
  F1, and the share id and revision bound into the AES-GCM additional data
  in a future envelope version.

## What to leave alone

- The reading view, typography, and dark mode. Neither theme showed a defect.
- Quick capture, search's labeled typo matches, and the share dialog's plain
  account of what uploads.
- The compare-and-put Save and its conflict dialog. Phase 1 extends it to
  every write rather than replacing it.
- Atomic import, the share crypto (a 256-bit key and a fresh IV each time),
  and the encrypted backup's 600,000 iterations.
- The `init(deps)` module pattern, `el()` with `replaceChildren`, and the
  DOMPurify fragment path. New modules reuse all three.
- `network-isolation.spec.js`, `script-scope.spec.js`, the linked-folder
  checker, and `tasks/lessons.md`.

## Decisions

Vinny took every recommendation on 2026-12-01.

1. Phase order: Phase 0 first. Half a day of CI work cuts every later PR from
   about 46 minutes to under 15, so the data-loss fixes land faster behind it.
2. `main` requires a pull request and a passing `Quality gate` check (0.2).
   Repository admins can bypass only through a pull request, so a red PR can
   still merge in an emergency by ticking the bypass box, and nobody pushes
   straight to `main`. The ruleset changes after the CI change merges, so the
   check it requires already exists.
3. Cmd+S saves and keeps you in the editor (2.2). Esc or Cmd+E finishes.
4. At 768px and wider, the duplicate list-header controls go (2.6), and the
   unfiled bucket becomes "Unfiled" instead of "Notes."
5. A `beforeunload` warning shows while edits are unsaved (1.2). Browsers show
   a generic prompt that can't be styled.
6. The About hero line leads with the habit, as `PRODUCT.md` says, instead of
   "Your thoughts. Your browser. Your business." This is a copy change only,
   not a redesign.
