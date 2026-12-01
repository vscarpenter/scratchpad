# Spec: the writing loop's layout work (roadmap 2.1, 2.5, 2.6, 2.7, and the About mockup)

Status: draft, waiting on Vinny's design approval. Branch `feat/writing-loop`.
Written 2026-12-01 from two read-only code surveys and a measured baseline.

## Goal

Make the app easier to write in and quicker to move around, without changing
what it is. Four roadmap items and one leftover from 2.10 share this spec
because they touch the same three surfaces (the editor, the note list, and the
list column's header) and need one design approval:

- **2.1.** Edit mode grows with the note, so the stage scrolls the same way in
  both modes. Edit starts where you were reading, and the focus ring stops
  touching the text.
- **2.5.** The list shows more notes: the calendar remembers being collapsed,
  previews read as plain text, and every row keeps its time on the title line.
- **2.6.** At 768px and wider, the list header drops what the navigation
  already does. The palette honors `>`, and the unfiled bucket is "Unfiled."
- **2.7.** One Tab stop for the list. Arrow keys and j/k move through it, and
  tag chips leave the tab order.
- **About mockup.** The About page's picture of the app shows v6, not v5.

## What the surveys found

These correct the roadmap's evidence, so the design follows them.

1. **Edit doesn't start at the top because of `app.js:2123`.** Line 2161 zeroes
   `.editor-card`, which is `overflow: hidden` in edit mode anyway. The real
   cause is that `reading-place.js` restores the editor from its own `edit`
   value and never reads `read`. Nothing maps a reading position to a place in
   the Markdown: no `data-line` attributes, no offsets.
2. **In edit mode the textarea scrolls, not the stage.** `.editor-card.is-editing`
   is a flex column with `overflow: hidden`, and `#note-editor` fills it with
   its own `overflow-y: auto` (`app.css:1819`, `1911`, `5459`). Five features
   lean on that inner scroll: find (`find-replace.js:246`), the outline jump
   (`outline.js:190`), the wikilink popup (`app.js:3429`), reading place
   (`reading-place.js:112`), and the format pill's sticky overlap
   (`app.css:1585`).
3. **The focus ring sits on the text.** Edit mode sets `padding: 26px 0 20px`
   and `border: 0` (`app.css:5459`), so the 3px ring at `app.css:1932` touches
   the first and last character of every line.
4. **Arrow keys already work in the list, but only during a search**
   (`search-view.js:219`). Outside search there's no roving focus and no j/k.
   Nothing in the app binds an unmodified j or k today.
5. **Tag chips have other keyboard paths.** The open note's tag pills
   (`app.js:2284`) and the tag manager's Filter buttons (`app.js:5280`) both
   call `setTagFilter`, so the list chips can leave the tab order without
   losing anything.
6. **The calendar can collapse but forgets it.** `note-calendar.js:155` sets
   `hidden` from the viewport width on every load and stores nothing.
7. **Previews use their own stripper.** `noteExcerpt` (`app.js:650`) misses
   task boxes, table pipes, fences, wikilinks, and images.
   `ScratchpadHomeDeskView.plainLine` (`home-desk-view.js:62`) already handles
   most of those.
8. **Pinned rows move the time below the preview** (`app.css:1164`), which
   costs about 22px a row and breaks the scan line.
9. **"Notes" names four things.** It names the nav item (all notes), the view
   menu's Active view, the unfiled bucket (`folderDisplayName(null)`,
   `app.js:775`), and the sidebar landmark. Renaming the bucket doesn't move
   any files: export and the linked folder add a directory only when
   `folderId` is set (`app.js:4799`, `linked-folder.js:60`). Search's `folder:`
   filter does match the display name (`search.js:87`), so `folder:notes` has
   to keep working.
10. **The palette treats `>` as a literal character** (`app.js:4442`). The
    command bar in the search box strips it (`command-bar.js:26`), and its
    "all commands" button opens the palette empty, dropping what you typed.
11. **The nav has no About item.** The roadmap counted About as a duplicate
    because the footer's About link (2.8) sits under the list's ⓘ button. They
    open different things: the page and the diagnostics dialog.
12. **`app.js` has 3 lines of headroom** (5,906 counted against a 5,909
    ceiling). New behavior goes in modules.

### Measured baseline

`measure-list.mjs` in the session scratchpad, 40 notes, two of them pinned.
Captures are in `.verify/phase2-baseline/`.

| Viewport | Calendar open | Calendar collapsed | Header above the list |
| --- | --- | --- | --- |
| 1440x900 | 3 full rows | 5 full rows | 164px (123 head, 41 list header) |
| 1024x768 touch | 1 full row | 3 full rows | 198px (141, 57) |
| 820x1180 touch | 5 full rows | 9 full rows | 198px |

Previews in that capture read `| Feature | Owner | Due |` and
`[ ] Draft the agenda`.

## Design

### 2.1 The editor grows, and edit starts where you were reading

**Layout.** In edit mode `.editor-card` scrolls, as it already does in reading
mode. `#note-editor` gets `overflow: hidden` and an explicit height equal to its
content, so the stage scrolls past it like a page. A short note's field still
fills the visible stage, so a click below the last line still lands in the
editor.

**Fitting.** A new module, `public/js/editor-fit.js`, owns this:

- `fit()` measures `scrollHeight` and sets `style.height`. It saves and
  restores the card's `scrollTop` around the measurement, so the stage can't
  jump when the field briefly shrinks. Setting `element.style` is CSSOM, which
  CSP allows; `swipe-row.js:98` already does it.
- `fit()` runs on `input`, after every programmatic value change (opening a
  note, draft restore, find and replace, the format toolbar, paste,
  attachments, a task toggle), and when the card's width changes, through a
  `ResizeObserver`.
- `revealCaret()` scrolls the card just enough to show the caret. It measures
  the caret with the mirror technique `caretPixelPosition` already uses
  (`app.js:3429`), moved into this module so both share it. It honors a
  `scroll-padding-top` on the card equal to the sticky format pill's height,
  so the caret never lands under the pill.
- `revealCaret()` runs after typing, find, the outline jump, the format
  toolbar, wikilink insertion, and entering edit. The outline jump stops
  setting `field.scrollTop` and calls it instead.

I'm not using CSS `field-sizing: content`. I couldn't confirm it ships in all
three engines, and the JavaScript fit works everywhere.

**Edit starts where you were reading.** A second module,
`public/js/reading-anchor.js`, maps between the two views.

- It runs `marked.lexer(body)` and adds up each top-level token's `raw` length
  to find where each block starts in the Markdown. It drops `space` tokens.
- When the count of remaining tokens equals the count of top-level elements in
  `.rendered`, block N maps to element N. The renderer's extensions are all
  inline and callouts stay blockquotes, so the counts match for ordinary
  notes.
- When they don't match (raw HTML that DOMPurify strips, for example), it
  falls back to proportion: the scroll fraction of the reading view becomes
  the same fraction of the Markdown's lines.
- On entering edit from reading, the caret goes to the start of the first
  block whose top is visible. The stage scrolls so that block's first line
  sits where it sat on screen, within one line.
- If the caret saved from your last edit falls inside the stretch you can
  see, the saved caret wins, since it's more precise.
- At the top of a note nothing changes: the caret is at 0 and the stage is at
  0, which is what `edit-mode-entry.spec.js` already pins.
- A note that opens straight into edit mode (a new note, a restored draft)
  keeps today's rule: the saved edit place, or the top.

`reading-place.js` stores the edit-mode scroll from the card instead of the
textarea. Its `edit` and `caret` fields keep their meaning, so stored places
stay valid and need no migration.

**Focus ring.** Edit mode replaces the box-shadow ring with
`outline: 3px solid var(--accent-focus-ring)` and `outline-offset: 10px`. The
text column doesn't move, so reading and editing still share one measure. The
card's side padding (40px, 32px, and 24px by breakpoint) leaves room for the
ring at every width. The forced-colors rule (`app.css:6100`) stays as it is.

### 2.5 More notes in the list

- **The calendar remembers.** Toggling it at 768px and wider writes
  `scratchpad:calendarCollapsed` (`'1'` or `'0'`). A load at those widths
  reads it, and a missing value means open. Phones still start collapsed on
  every load, as the v6 spec says, and a toggle there writes nothing. Reads
  and writes sit in try/catch, like `DAILY_MONTH_DISCLOSURE_KEY`
  (`app.js:899`).
- **The calendar's width is capped on tablets.** From 768 to 1099px the
  calendar is `max-width: 380px`, so the day cells stop stretching to 120px
  wide. To be clear about the payoff: the cells' height is fixed, so the cap
  is visual and adds no rows. Rows come from remembering the collapse and
  from the next two changes.
- **Previews read as plain text.** `noteExcerpt` uses
  `ScratchpadHomeDeskView.plainLine` and skips lines inside fences.
  `plainLine` learns one more case: a table content row becomes its cells
  joined by " · ", and a separator row is dropped (it already drops those).
  The 112-character cap and the skip-the-title rule stay. Search results keep
  their own excerpts; see Anti-goals.
- **The time stays on the title line.** Pinned rows (and dormant pins in
  Archive) put the pin glyph just before the time in the row's right-hand
  column, instead of on its own line with the time pushed under the preview.
  The glyph keeps the `.note-row-pin-corner` class and its color, which
  `landmarks-and-names.spec.js:57` checks.

### 2.6 The list header at 768px and wider

The nav already gives you Home, Notes, Archive, Trash, Pinned, every folder,
and Settings, so the list header stops repeating them. Phones keep today's
header untouched, because their nav is a dialog behind a menu button.

I recommend **layout A**. Layout B is the minimal reading of decision 4. The
approval question asks which one you want.

```
A (recommended): one header row                 B (minimal): two rows, as today
+--------------------------------------+       +--------------------------------------+
| Work v               ...   (i)  [+]  |       | Notes                (i)  [+]        |
| 12 notes                             |       | 40 notes · all stored locally        |
| [ Search, or > for commands     ⌘K ] |       | [ Search, or > for commands     ⌘K ] |
| December 2026            Today < >   |       | December 2026            Today < >   |
|  ...calendar...                      |       |  ...calendar...                      |
| Pinned                               |       |--------------------------------------|
| Q2 product strategy       pin 2:08p  |       | Folders v                       ...  |
+--------------------------------------+       |--------------------------------------|
                                               | Pinned                               |
                                               +--------------------------------------+
```

- **A.** The view menu's place goes to the folder switcher. Its label names
  where you are: "Notes" when no folder is open, the folder's name when one
  is, and "Archive" or "Trash" in those views. Clicking it opens the same
  switcher as today. The ⋯ list menu moves up beside ⓘ and compose. The
  separate Home, Folders, and ⋯ row goes away, which gives back 41px (57px on
  touch). In Trash, which has no folders, the label is plain text. The nav
  item clears a folder scope, as it does today.
- **B.** The view menu becomes a plain heading, and the gear and the Home tab
  go. The Folders and ⋯ row stays.
- **Both.** ⓘ and compose stay, since the nav has neither. 2.8 decides where
  the footer's About link goes. The count line drops "· all stored locally,"
  which the nav's "Stored on this device" already says.
- **The palette honors `>`.** A leading `>` in the palette means commands
  only. The prefix and the spaces after it are stripped before matching, and
  note results drop out, as in the command bar. The bar's "all commands"
  button opens the palette with the bar's text, `>` included.
- **Unfiled.** `folderDisplayName(null)`, the switcher entry, the move
  dialog's option, and `folderViewName()` all say "Unfiled." The scope line
  reads "3 unfiled notes." `folder:notes` keeps matching unfiled notes
  alongside `folder:unfiled`, so saved habits keep working. "Unfiled" joins
  "Notes" as a reserved folder name. A folder someone already named "Unfiled"
  keeps its name; nothing renames user data.

### 2.7 Moving through the list from the keyboard

- **One Tab stop.** The open note's `.note-row-open` button has `tabIndex 0`,
  or the first row's when no listed note is open. Every other row's button
  has `tabIndex -1`.
- **Keys.** With focus on a row, ↑ and ↓ (and k and j) move focus to the
  previous or next row, and Home and End go to the first and last. Enter and
  Space open the note, which a native button already does. Moving focus
  doesn't open anything, so walking past notes never loads one.
- **One handler.** This extends `search-view.js`'s `handleListKey` to every
  view instead of adding a second handler. In search, ↑ from the first result
  still returns to the search box.
- **What it skips.** Rows hidden under a collapsed month group. Section
  headings, the month toggles, "New note here," and "Empty Trash" stay
  ordinary Tab stops.
- **Bulk mode.** The same keys move between the rows' checkboxes, and Space
  toggles one.
- **Guards.** j and k do nothing with a modifier held, or while focus is in
  an input, a textarea, or anything editable.
- **Re-renders.** If focus was on a row when the list re-renders, it returns
  to the same note's row. If that note left the list, focus goes to the row
  that took its place.
- **Tag chips.** The list's tag chips get `tabIndex -1`. They still filter on
  click.
- **Docs.** The shortcuts sheet (`index.html:813`) and the guide's keyboard
  section say "↑ ↓ or j k: move through notes."

### About page mockup, redrawn for v6

The SVG keeps its 880x560 frame and browser bar. Inside it becomes the v6
desktop:

- **Navigation.** About 140px wide: brand, then Home, Notes, Daily Notes, and
  Pinned, with Notes in the `--accent-soft` tint. Below that, a Folders
  heading with two colored folder dots, then Archive, Trash, Search,
  Settings, and "Stored on this device."
- **Note index.** About 220px: the list header exactly as 2.6 ships it, then
  the search box with "Search, or > for commands." Under that, a compact
  month with today as an accent numeral, flat rows with hairline dividers,
  the open row tinted, and the time on each title line.
- **Document.** The breadcrumb and Edit button, then a serif title, the meta
  line, tag pills, serif body text, and a sans section heading. There's no
  raised page, no eyebrow, and no date rail.

Sample text stays honest: no sync, no pricing, and nothing the app can't do.
New `.mock-*` classes use tokens only, so dark mode follows on its own. The
figure stays `aria-hidden`, and the caption still says it isn't a screenshot.
This lands after 2.6, so it draws the header that ships.

## Constraints

- Privacy: no new network requests. The palette and list changes are local.
- DOM safety: no `innerHTML`. SVG for the mockup is static markup in
  `about.html`; any new list glyph comes from a `<template>`.
- Inkwell v6: colors through tokens only, one accent, hairline borders, no
  shell glass. Dark-block parity in `inkwell-tokens.css` if a token changes
  (none is planned).
- `app.js` stays at or under its ceiling. New modules join `index.html`,
  `APP_SHELL` in `public/service-worker.js`, and `jsconfig.json`, and meet
  the v18 limits (40-line functions, 400-line files).
- Inline scripts don't change, so the CSP hashes shouldn't either.
  `recompute-csp-hashes.sh` runs anyway.
- No release bump, no deploy, and no change to `version.js`.

## Edge cases

**2.1**
- An empty note: the field fills the stage, and a click anywhere below the
  text focuses it.
- A 60 KB note: typing on its last line keeps the caret in view and the stage
  still.
- Resizing the window rewraps the text, and the field refits.
- Undo fires `input`, so it refits like typing.
- Find jumps to a match far below the fold, and the match lands below the
  sticky pill.
- The wikilink popup still opens under the caret after the stage has
  scrolled. It's absolutely positioned inside the scrolling card, so it moves
  with the content.
- Raw HTML in a note breaks the block count, so the proportional fallback
  places the caret.
- Printing in edit mode: the inline height equals the content height, so
  print output doesn't change.
- iOS's keyboard can cover the caret near the bottom. WebKit emulation is the
  only check available here.

**2.5**
- When storage is blocked, the calendar opens as today.
- A note that's only a table previews its first content row's cells.
- A note that's only a fence previews nothing, as an empty note does.
- A note that's only `- [ ]` previews nothing.
- Bulk rows and search rows keep their current layouts.

**2.6**
- Resizing across 768px while a list menu is open closes the menu.
- `>` alone lists every command.
- `>exp` and `> exp` match the same commands.
- A user folder named "Unfiled" shows beside the built-in bucket. The bucket
  keeps its own id, so filing still works.

**2.7**
- An empty list ignores the keys.
- Trashing the focused note moves focus to the row that took its place.
- An open swipe rail doesn't trap the arrows.

## Anti-goals

- No listbox or option roles. Rows contain buttons, and a listbox can't.
- No global j/k. The keys work only with focus in the list.
- Selection doesn't follow focus.
- Search excerpts don't change. Their highlight offsets depend on
  `plainBody`.
- No `field-sizing`, no viewport-meta change, and no `visualViewport` code.
- No mapping from the editor back to the reading view. 2.2 can take that up.
- No new nav items, no drop targets in the nav, and no change to row padding
  or to phones' list header.
- No renderer changes: no `data-line` attributes in rendered HTML.

## Acceptance criteria

1. In edit mode, `.editor-card` is the element that scrolls.
   `#note-editor`'s `scrollHeight` equals its `clientHeight`, within 1px.
2. Scroll the reading view so a paragraph halfway down a long note is at the
   top, then press Edit. The caret is at that paragraph's first character,
   and that line's top is within one line height of where the paragraph sat.
3. Edit at the top of a note puts the caret at 0 and the stage at 0.
4. Find, the outline jump, and typing on the last line each leave the caret
   inside the card's visible area and below the format pill.
5. At 1440px, 820px, and 390px, the focus ring is at least 8px from the text
   on both sides.
6. Collapsing the calendar at 1440px survives a reload. At 390px it starts
   collapsed whatever was stored.
7. With the baseline fixture at 1440x900, layout A shows at least 4 full rows
   with the calendar open and 6 collapsed, up from 3 and 5. Layout B shows at
   least 3 and 6.
8. No preview in the fixture contains `[ ]`, `|`, or a fence.
9. Pinned rows show their time on the title line.
10. At 768px and wider: no view menu, gear, or Home tab in the list column.
    The tab order holds Settings once. Phones keep every control.
11. `>exp` in the palette lists Export commands and no notes.
12. Unfiled notes say "Unfiled" in the switcher, move dialog, breadcrumb, and
    editor. `folder:notes` and `folder:unfiled` both find them.
13. With 40 notes, getting from the search box to the 40th note takes at most
    3 Tab presses plus End. ↓ and j each move one row, and k and ↑ move back.
14. No list tag chip is a Tab stop. Filtering from the open note's tag still
    works.
15. The About mockup has a nav, a calendar, and flat rows, and no date rail.
    It reads clean in both themes at 1440px and 390px.
16. `npm run verify` passes. The full three-browser suite passes, except
    linked-folder tests that already skip where the browser can't link a
    folder.

## Test stubs

New files where the subject is new, and existing files otherwise.

- `tests/editor-fit.spec.js`
  - `edit mode scrolls the stage, not the field`
  - `typing on the last line of a long note keeps the caret in view`
  - `a short note's field fills the stage`
  - `find reveals a match below the fold and clear of the format pill`
- `tests/reading-place.spec.js`
  - `Edit starts at the paragraph you were reading` (replaces `the first edit still starts at the top`, lines 128 to 138)
  - `the saved caret wins when it is on screen`
  - `raw HTML falls back to the proportional anchor`
  - The round trip at lines 79 to 126 reads the card's scroll, not the field's.
- `tests/outline.spec.js:79`: the jump scrolls the card.
- `tests/accessibility-semantics.spec.js`
  - `the focus ring clears the text by 8px`
  - The tag test at lines 6 to 28 asserts `tabindex="-1"` and a working click.
- `tests/note-calendar.spec.js`
  - `the calendar remembers being collapsed`
  - `phones start collapsed whatever is stored`
- `tests/note-organization.spec.js`
  - `previews strip task boxes, tables, and fences`
  - `pinned rows keep the time on the title line`
- `tests/list-header.spec.js`
  - `wide screens drop the controls the nav provides`
  - `phones keep the full list header`
  - `the scope label names the current folder` (A only)
- `tests/command-palette.spec.js`
  - `a leading > lists commands only`
  - `all commands carries the bar's text`
- `tests/folders.spec.js` and `tests/breadcrumb.spec.js`: "Notes" becomes
  "Unfiled"; `folder:notes still finds unfiled notes`.
- `tests/list-keys.spec.js`
  - `the list is one Tab stop`
  - `arrows and j/k move focus without opening`
  - `focus survives a re-render`
  - `bulk mode moves between checkboxes`
  - `j and k type normally in the search box`
- `tests/static-pages.spec.js`: `the About mockup draws the v6 layout`.
- `tests/helpers.js`: `switchView` uses the nav at 768px and wider. Any test
  that relied on the view menu keeping a folder scope gets reviewed, not
  loosened.

## Order of work

Each is its own commit with its tests. 2.2 comes after 2.1, because 2.1
decides where the caret lands on Edit, which is half of 2.2's evidence.

1. 2.7 keys, since it touches only the list.
2. 2.5 previews, row time, and calendar memory.
3. 2.6 unfiled rename, then the palette `>`, then the header layout.
4. 2.1 editor fit, then the reading anchor, then the focus ring.
5. The About mockup.
6. The Standard items continue in between: 2.4, 2.8, 2.12, then 2.2.

## Assumptions

- Layout A is the default unless Vinny picks B.
- "Cap its width on tablets" means a visual cap. The rows come from the other
  changes, and the spec says so rather than claiming otherwise.
- `folder:notes` keeping its meaning is worth one extra match in
  `passesFilters`.
- The ⓘ button stays until 2.8 decides where About lives.
- Row counts in criterion 7 are estimates from the measured row heights. The
  capture script reruns after each change, and the PR reports real numbers.
