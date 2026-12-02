# Project lessons

- Serve only through `scripts/dev-server.mjs`; generic static servers expose
  private and operator-only repository files.
- Treat the v18 greenfield quality thresholds as ratchet targets for the legacy
  application, and report the measured gap rather than claiming compliance.
- Verify vendored package currency against the live registry before replacing
  an artifact; prior scan results are orientation, not current evidence.
- Characterize a retired internal path at the public behavior boundary before
  removing it; search remains a single title/body/tag operation without keeping
  dead scope state or rendering branches.
- Centralize repeated action-menu mechanics, but keep context-specific work in
  hooks. Nested overlays need explicit keyboard-listener ownership so Escape can
  close the child menu and restore focus without dismissing its parent.
- Put shell geometry and semantic surfaces in the base CSS cascade. Responsive
  rules should change layout mode, not re-declare the same radius, shadow,
  backdrop, and background contract at every breakpoint.
- Ratchets are only honest when their measured baselines tighten after a
  simplification. This pass reduced deep functions from 13 to 12 and raised the
  deterministic browser coverage floor from 35.67% to 36.2%.
- `check:format` sweeps every changed AND untracked supported file, while
  `public/css/app.css` and `public/js/app.js` are format-baseline legacy
  exemptions. When it fails, read which file it actually checked — and never
  run `biome format --write` on a legacy file to satisfy it: that reformats
  the whole file and buries the real change under ~1,200 lines of churn.
- The structure ratchet counts EVERY function — test bodies and
  test.describe callbacks included — and pins app.js's total line count.
  Features pay their way: pure logic goes into a new v18-clean module
  (window.ScratchpadX, precached in both service workers' shell list,
  opted into jsconfig include), and app.js edits net out at or below the
  recorded ceiling. A new test that grows a describe block past 40 lines
  belongs in its own describe or spec file.
- Measuring a flake with the wrong instrument creates new bugs to chase. This
  round: a `window.open` probe wrapper suppressed the very popup it measured
  (a blocked no-gesture attempt poisons later opens); a service-worker stub
  and a pristine-browser probe changed the answer under test;
  `context.pages()` cannot see lazily unattached popups; and dev-server
  request logs are polluted by per-context SW precache installs. Ground
  truth needs an instrument outside the thing being measured — or better, a
  bisect over the tree.
- The guide popup failure was never app behavior: `window.open` from the
  palette is deterministic solo and in every suite subset, and only Playwright's
  new-page target attach starves under sustained suite-machine saturation
  (observed: a fresh browser launch took 73s in failing runs; ambient machine
  load moves the threshold run to run). No timeout budget (30s through 120s),
  retry count, worker count, pristine browser process, or suite split made
  target attach reliable under saturation — a two-half split that passed twice
  in the morning failed to replicate in the afternoon. The gate that survives
  a busy machine keeps the test out of the saturated run: full suite minus the
  popup test, then the popup test solo (`scripts/release-gate.mjs`). CI
  (workers: 1, retries: 2) stays authoritative for PRs.
- Correction (2026-10): the guide popup failure WAS app behavior. Feature
  modules wrapped code in a bare block with `('use strict');`, which is an
  expression, not a directive. In sloppy mode, block-level function
  declarations also land on `window` (Annex B), so find-replace.js's `open()`
  replaced `window.open` and the palette's "Open user guide" never opened a
  tab. Modules now start with a real script-level `'use strict';`, and
  tests/script-scope.spec.js asserts the built-ins stay native. When a test
  fails the same way in every browser on every retry, suspect the code before
  the machine.
- Assert on state that only exists after the change. A `toHaveCount(n)` that
  the pre-search list already satisfies passes before the 150ms search
  debounce fires and then reads stale rows; poll the row ids with
  `expect.poll` or assert the results counter first. Three v3.20 tests passed
  red for exactly this reason.
- The structure ratchet counts app.js lines as `wc -l` + 1 (the trailing
  newline is a line). A recorded ceiling of 6204 with wc at 6203 is zero
  slack: every added app.js line needs a removed one in the same change.
- Firefox's `ClipboardEvent` constructor accepts a `clipboardData` member but
  exposes a protected DataTransfer whose `getData` returns empty strings, so a
  synthetic paste can never be observed there. Detect it by reading the
  payload back and skip with a reason; prove the real path in Chromium with
  `context.grantPermissions(['clipboard-read', 'clipboard-write'])`,
  `navigator.clipboard.write`, and a real `ControlOrMeta+v`.
- Plain-text paste is a browser shortcut that differs by platform:
  Ctrl+Shift+V on Windows and Linux, Cmd+Shift+V in Firefox on a Mac, and
  Cmd+Option+Shift+V in Chrome and Safari on a Mac. Do not document
  "Cmd/Ctrl+Shift+V" as if it were universal, and do not expect headless
  Chromium on macOS to route it.
- commitlint here enforces a 72-character header and a lower-case subject,
  so product names like DOMParser cannot appear in a commit subject.
- Verify an exploration agent's claim about a module's exports by reading
  the export object before designing against it. `scanOutsideFences` was
  reported as exported and was private; the mentions feature silently found
  nothing until the probe showed `keys` of the global.
- When summarizing a Playwright run, never `tail` the failure list. A cut
  list made Chromium look green while all three browsers had failed the same
  tests, and the missing lines hid the real cause for a round.
- Playwright reuses whatever answers on the configured port. A stray
  `python -m http.server 8080` served another site to every test; run with
  `SCRATCHPAD_TEST_PORT=<free port>` and never assert a literal port inside
  a test.
- Touching a never-formatted non-exempt file drags the whole file into the
  format sweep. Land a separate `style:` commit first (checkout, format,
  commit), then the feature diff stays readable; check the structure
  ratchet after formatting because expanded fixtures can push a describe or
  a test past 40 lines.
- WebKit cannot store an in-memory Blob in IndexedDB ("Error preparing
  Blob/File data"); persist an ArrayBuffer and build Blobs on read.
- The pre-commit innerHTML guard reads file names from `+++` headers; with
  `diff.mnemonicPrefix` those arrive as `i/…`, which defeated the vendor
  exemption until the prefix strip accepted any single letter.
- Concurrent async event handlers that insert into the same textarea race;
  serialize them through one promise queue rather than loosening tests.
- Playwright's `hasText` string filter is case-insensitive and substring-
  based: "Old" matched "folder". Use a regex when the intent is exact.
- A write-back that keys off "note missing from memory" is a delete waiting
  to happen whenever memory lags the database. The linked folder's read
  adopts files through `putNoteRecord` and only reloads `state.notes` after
  the whole walk, so any read longer than the 800 ms flush timer looked like
  a mass trash and removed its own source files. Hold write-backs while a
  read is in flight (a counter, since reads overlap), keep `pending` intact,
  and schedule the deferred flush from the read's `finally`. To reproduce a
  timing race deterministically in Playwright, slow the real seam
  (`window.ScratchpadDB.put`) instead of piling on fixtures.
- Biome exits 1 when every path handed to it is ignored under
  `files.includes`. Excluding a tool directory in biome.json alone blocks any
  commit where that directory holds the only changed JSON file. The
  changed-file sweep's own `excluded` regex needs the same entry. The failure
  hides until the ignored file is the sole candidate.
- A CSS custom property that no stylesheet defines makes its declaration
  invalid, and inherited properties such as `color` fall back to the parent.
  `.share-link-error` pointed at a nonexistent `--danger` and rendered in body
  ink; the danger token is `--rust`. Before reusing a class, grep for its
  token's definition. Guard state colors by comparing computed colors against
  a probe element that uses the token.
- `check-structure.mjs` measures a function from its first line to its last.
  Boot `init` in app.js sits near 40 lines. Wiring a new module there can add
  a long function even while app.js stays under its line ceiling, so count
  the containing function, not just the file.
- zsh does not word-split an unquoted `$var`. `git diff -- $files` with a
  space-separated list passes one nonexistent path and silently diffs
  nothing, which made a dash scan report clean. Spell out the paths or use an
  array.
- Playwright's `page.waitForFunction` does not await an async predicate. The
  returned Promise is truthy, so the wait passes at once; a probe predicate
  that always resolved `false` returned in 68 ms on 1.62.1. Poll async state
  with `expect.poll(() => page.evaluate(...))` instead. The quick capture test
  flaked in CI this way, and `wikilinks.spec.js` and `pwa.spec.js` still use
  the async form.
- Confirm a path is free before writing a new file there. `tests/README.md`
  did not list `tests/quick-capture.spec.js`, and the Write tool overwrote
  that tracked, never-read file without refusing. A `git status` pre-check
  caught it before any commit.
- Playwright keeps one browser cache per machine, and another project's
  `playwright install` can replace the builds this repo's pinned version
  needs. "Executable doesn't exist at ...chromium_headless_shell-1234" means
  that, not a broken test. `node_modules/.bin/playwright install chromium
  firefox webkit` restores them without touching the newer builds.
- The format sweep covers untracked files, so one unformatted scratch file at
  the repo root (a new `.mcp.json`) blocks every commit in the repo. Format it
  in place with Biome and leave it uncommitted.
- commitlint reads a body line that starts with `word: ` as a footer and warns
  that the footer needs a leading blank line. Start body lines another way.
- A render that replaces a node makes CSS transitions on it impossible: the
  new node starts life in its final state. Mark the new node after the render
  and run `@keyframes` on the mark. The task tick works this way.
- Anything laid over a note row must be a sibling, not a child. Row children
  inherit `pointer-events: none`, and the active row clips its overflow.
- Two neighboring tokens are not a visible pair in both themes. `--rust-d` on
  `--rust` is 1.23 to 1 in light and 1.12 to 1 in dark. A wash of `--ink` flips
  with the theme, so it moves a fill away from the label color in both.
- A hold implies hover. A hover color that matches the progress fill hides the
  fill for every mouse user, so pin the resting color on a hold button.
- Playwright clicks a position relative to the element's own box. A row
  translated off screen has most of that box outside the viewport, so aim at
  the part that is still visible.
- `grep -E` has no `\d`. A failure filter written with it matches nothing and
  reads as a clean run, and test titles that contain "failed" match a loose
  filter. Use `^ +[0-9]+\) ` plus the summary counts.
- The coarse-pointer block at the top of `app.css` runs before the base rules
  it means to override, so an override there with equal specificity loses to
  the later base rule. Put a phone override in its own `@media` block right
  after the rule it adjusts, and check the measured box, not the source.
- A `devices['iPhone 13']` context is 390px wide. A layout that only breaks at
  375px needs an explicit `viewport` on `test.use`, or the red test never fires.
- The structure ratchet counts app.js on every commit, so a feature that adds
  lines there is planned with the extraction that pays for them, in the same
  commit, or the pre-commit hook rejects it mid-task.

- Commitlint here enforces an all-lowercase subject, so UI names such as
  "Check for updates" or "Linked folder" must be lowercased in the subject
  line. Keep the proper casing for the body.
- Run the full three-browser suite before accepting a Playwright bump. The
  bundled browsers change with it, and Playwright 1.63's Chromium
  153.0.8010.12 crashed on reading a stored FileSystemDirectoryHandle from
  IndexedDB after a reload. To tell a browser bug from an app bug, reproduce
  it in a few lines with no app code, then run the same repro on the previous
  Playwright and on installed Chrome.
- Layout tests that measure where a line breaks pass on macOS and fail on
  the Linux CI runners, whose fallback fonts are wider. v4.3.0 shipped a test
  that required three buttons on one line at 390px; Linux wraps there. Assert
  what the design promises (order, alignment, the wrapped path at a width
  narrow enough to wrap everywhere), and require a fit only where there is
  wide slack. Linux WebKit also has no `StorageManager`, so guard any
  prototype stub and accept the state the app reports without it.
- Deferring DOM that other tests read by text breaks them silently: the
  History preview went lazy for a performance finding, and a cross-tab test
  that looks for a revision's body in the dialog lost it. Defer the
  expensive part only, and run `npm test`, not just the touched specs,
  before pushing a change to shared markup.
- A `<details>` toggle event fires after the click that opened it returns,
  so a test that reads lazily built content must use a retrying assertion
  (`toHaveText`), never a one-shot `allTextContents()`.
- The palette matches loosely, so a query like "template" also fuzzy-matches
  unrelated commands and only exact substring hits rank first. Assert on the
  first option, never on the option count.
- A palette meta longer than about 45 characters squeezes the label to an
  ellipsis at the default dialog width. Keep metas short and check a
  screenshot of any new command.
- Before blaming a change for a red suite, run the failing specs on a clean
  worktree of main with `node_modules` symlinked in, and compare with the CI
  run for that commit. On 2026-10-08, 16 Chromium-only dirty-editor and
  revision tests failed locally on main and this branch alike while CI was
  green, which points at the local Chromium build.
- zsh reserves `status`; `status=$?` aborts the command line. Use `rc`.
- Inside `docker run --cpus 2`, Node's `os.cpus()` still reports every host
  core, so Playwright starts one worker per two host cores and oversubscribes
  the quota. On 2026-10-09 that timed out one WebKit test in the
  oss-scanner image; `--workers=1` passed all 132. Pass an explicit worker
  count when running the suite under a CPU limit.
- The provisioning tests shell out to `zip`. A fresh Debian or Node image
  lacks it, so any new test image must install it or 10 tests fail.
- The local Chromium dirty-editor failures depend on the checkout as well as
  timing. On 2026-10-15, `archive.spec.js:105` passed four of four in a
  fresh worktree of main and failed four of six on the same commit in the
  main checkout. To clear a change of one of these failures, switch the code
  in the same checkout and rerun, rather than comparing against a worktree.
- The tasteskill inspector (`.claude/skills/design-taste-frontend`) serves a
  file path from the current directory, which from the repo root exposes
  `.env.local` and `.git/` on loopback. Point it at a
  `scripts/dev-server.mjs` URL instead, and run its scripts from the session
  scratchpad so `.taste-skill/` never lands in the repo.
- `tests/design-tokens.spec.js` has never been formatted, and formatting it
  pushes `assertContracts` past the 40-line ratchet. New color assertions go
  in a new spec, which can also test the pair on the rendered surface.
- A contrast ratio can't catch a missing derived color token. The invalid
  `color` falls back to the inherited ink, which passes AA. Pin the computed
  color to the resolved token as well.
- commitlint reads a body line that starts with `word:` as a footer and
  warns. Wrap the body so a colon-led word never starts a line.
- Chromium's forced-colors emulation flips the media query but reports author
  colors in computed style. A test can pin forced-colors rules, but not the
  forced palette itself.
- Playwright pins a build of every browser, not only Chromium. On
  2026-12-01, 1.62.1 wanted Chromium 1234, Firefox 1538, and WebKit 2336,
  and only newer builds were installed. After a Playwright bump or on a new
  machine, run `node_modules/.bin/playwright install chromium firefox webkit`.
- A branch rule that requires a check waits forever when the workflow never
  starts, so docs-only skips can't use `paths-ignore`. Skip inside the
  workflow instead: a skipped job counts as passing, and the
  `Quality gate` job is the one check to require.
- When a test pins the browser's time zone, pin Node's too
  (`process.env.TZ` in `playwright.config.js`). Otherwise a date the test
  computes disagrees with the page every evening.
- WebKit is about half the suite's time. With CI's settings on 2026-12-01,
  Chromium took 224 s, Firefox 466 s, and WebKit 750 s locally, which is
  why CI splits WebKit into two shards. At the default local worker count
  (seven here), WebKit timed out in page setup on eight tests that all
  passed at two workers.
- A Playwright device preset brings its browser with it. `devices['iPhone 13']`
  sets `defaultBrowserType: 'webkit'`, so the phone specs launch WebKit from
  the Chromium and Firefox projects too. A CI job that installs only its own
  browser fails them with "Executable doesn't exist", which is how #48 turned
  `main` red. Every browser job installs WebKit as well.
- `ubuntu-latest` moved to Ubuntu 26.04, whose mirrors kept dropping the font
  packages `playwright install --with-deps` fetches: the Azure mirror,
  `archive.ubuntu.com`, and `security.ubuntu.com` all failed the same files.
  Rerunning didn't help. The two jobs that install browser packages pin
  `ubuntu-24.04`; move them only after a run proves the newer image installs
  cleanly.
- WebKit takes tens of seconds to lay out one multi-megabyte unbroken word,
  so a size-limit fixture built from `'x'.repeat(...)` turns a 1-second test
  into a CI timeout. The native backup round trip took 36 s locally and over
  90 s on CI that way, and 1.5 s with spaces. Build large fixtures from words.
- Write a note's metadata through `ScratchpadNotePatch.patch`, which reads
  the stored record and changes only the action's fields in one
  transaction. Never write a copy from memory back whole: a tab with
  unsaved edits skips cross-tab refreshes, so its copy can be older than
  what another tab saved.
- Startup renders once. Loading notes before housekeeping needed a second
  render, and that render replaced elements tests had already located (2 of
  84 runs failed). Isolate each housekeeping step instead, so one failure
  can't hide the notes.
- Rendering a note must send zero requests, and "same origin" isn't a safe
  exception: a same-origin image path can reach `/api/share/`. Filters keyed
  on `[src]` also miss `background` and `poster`, which fetch on their own.
- A test that reads IndexedDB right after clicking an action can pass only
  because the write happened to start in the same tick. Wait for a UI
  signal that the action finished, such as its dialog closing.
- To prove a test written after its fix would have caught the bug, extract
  the old commit with `git archive <sha> | tar -x -C <dir>`, symlink
  `node_modules`, and run the new spec there on another port.
- Playwright's WebKit and the iPhone 13 preset both report a Safari user
  agent. UI gated on Safari needs a `storageState` preset in
  `playwright.config.js` so it stays out of every other spec.
- A control positioned absolutely inside a scrolling container scrolls
  away with the content. Put it outside the scroller on the same grid cell.
  Chromium's `toBeVisible` passed with the find bar scrolled off screen, so
  assert that a floating control's box sits inside the stage.
- When a re-render removes the button or link someone clicked, Safari moves
  focus to the `main` landmark, not `body`. A check for lost focus has to
  count `main`, `body`, and hidden elements.
- A render may rewrite a focused field only when it's clean. Every path
  that writes the editor dispatches `input` right away, so `state.dirty`
  guards real edits, and a clean field can follow the stored note when
  another tab or the linked folder rewrites it.
- The structure ratchet counts untracked files, so a long probe spec left
  in `tests/` fails a commit that never stages it. Keep probes in the
  session scratchpad.
- Decide whether a note is safe to delete from storage, not from this tab's
  memory. Unsaved typing in another tab lives in the drafts store and never
  touches the note, so read the note and its draft inside the delete's own
  transaction.
- A forced layout in a profile isn't time you can save. The frame still
  lays out the changed DOM before it paints, so moving the read only moves
  the cost. Check time to paint before counting it as a win.
- Count the expensive calls in a test rather than timing them. A wrapper
  installed with `Object.defineProperty(window, 'ScratchpadX', { set })`
  catches a module before app.js keeps its own reference, and a count
  can't flake.
