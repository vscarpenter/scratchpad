# CLAUDE.md — Scratchpad project guidance

Project-specific instructions for AI assistants working in this repo. Read this
before making changes.

## What this is

Scratchpad is a privacy-first, local-only notes app. Pure static HTML/CSS/vanilla
JavaScript, no build step, deployed at https://notes.vinny.dev via AWS S3 +
CloudFront. Notes live in IndexedDB and the theme preference lives in
localStorage. Ordinary note use makes zero network requests once the app shell
is ready. The privacy section defines the explicit network actions.

## Hard rules — do not violate

### Privacy posture
- **No third-party scripts, fonts, trackers, or analytics.** Everything is
  same-origin. If a change would add a CDN reference, a Google Font, a script
  tag pointing off-site, or an `<img>` from a third-party host, stop and check.
- **`POST/GET/DELETE /api/share` and owner-authenticated `PUT /api/share/{id}` is the ONLY sanctioned network call**, apart
  from the update check below. The
  product is "your notes stay in this browser unless you deliberately share
  one." Don't add any other fetch/XHR. No sync, no autosave-to-server, no
  telemetry, no error reporting.
- **The update check is the one carve-out.** Settings > Check for updates
  sends a single bodiless `GET /public/js/version.js` with `cache: 'no-store'`,
  and only on that click. The service worker passes no-store requests straight
  to the network, so the probe never reads or writes the offline copy.
  `tests/network-isolation.spec.js` pins the click to exactly that request.
- **Note content is encrypted client-side before any upload.** A share is
  AES-GCM ciphertext plus an IV; the key is generated in the browser, lives in
  the URL fragment, and must never appear in a request path, query string,
  header, or body. `tests/network-isolation.spec.js` asserts zero requests in
  normal use, exactly one POST when a link is created, and that no request
  carries the note plaintext. Treat those assertions as the executable form of
  the product promise — tighten them, never relax them.
- **Shared links change only on an explicit Update shared link action.** PUT
  preserves the URL/key and original server expiry, requires the local owner
  token, and uses conditional writes. Never publish on save, poll, or revive
  expired/revoked links. Hourly original-expiry cleanup must be provisioned
  before enabling `SHARE_UPDATES_ENABLED`.
- **`marked` and `DOMPurify` are vendored**, not loaded from a CDN. They live
  in `public/js/vendor/`. Don't replace with CDN URLs.

### Inkwell design system — "Open Canvas" (v6)
The approved v6 design uses persistent navigation, a month calendar above the
note index, and a flat open writing canvas on warm near-white surfaces.
Restrained Indigo remains the sole accent. The source of truth is
`docs/superpowers/specs/2026-11-10-open-canvas-design.md`; it supersedes v5's
chronology rail, raised page, date spine, and prose typography. Tests enforce
semantic tokens, AA pairs, dark-block parity, and the pinned Indigo accent.
Key rules for anything in `public/css/app.css`:
- **All colors via `var(--token)`** — no hex codes anywhere in app CSS. Use
  `--accent`, `--ink`, `--text-secondary`/`--text-muted`/`--text-body`, `--paper`,
  `--accent-soft`, `--glass-*`, `--wash-*`, `--control-fill`, `--gray-*`, etc.
  Gradients built from token colors (e.g. `--accent-grad`) are fine.
- **Outer borders are 1px hairlines** via `var(--border)` / `var(--border-hair)`.
  Navigation, note index, and document are flat opaque surfaces; the document
  shares its stage background with no enclosing border, radius, or shadow. Focus outlines remain the
  exception and stay visible.
- **No decorative glass in the app shell.** The rail, list, top bar, and document
  stage use the semantic `--surface-*` tokens. Do not add blur or gradients to
  the application shell. Legacy glass tokens remain for dialogs, onboarding, and
  static pages until those surfaces are redesigned.
- **One accent** — `--accent`. Indigo marks the selected day, primary actions,
  links, calendar state, and focus. The current navigation item and the open
  note share the selected day's `--accent-soft` tint, and today is an
  `--accent-text` numeral. `--accent-text` is the
  legibility sibling for accent text or glyphs sitting on a tint.
  `--accent-text-secondary` carries secondary text there, because
  `--text-muted` fails AA on the tint. Folder glyphs take the colors people
  pick in the folder dialog. Semantic success, warning, and danger colors
  remain state-only.
- **Platform fonts only** — no `@font-face`, no Google Fonts. The editorial
  serif (`--serif`) carries document titles and prose, including the Markdown
  textarea. Chrome and rendered section headings use `--sans`. `--mono` is metadata only and never prose.
- **No emoji in source.** Icons are inline SVG strokes (the `⌘K` hint is a
  Unicode symbol, matching the existing kbd shortcuts).
- **Dark mode** extends the Pattern-B cascade in `inkwell-tokens.css`; validate
  AA before shipping, and keep the `@media (prefers-color-scheme: dark)` and
  `[data-theme="dark"]` blocks byte-parallel — a divergence there is invisible
  on auto-dark and only surfaces when a user explicitly toggles. The dark accent
  is lifted to `#8593D6`; accent text on a tint uses `--accent-text` (`#8F9EE1`
  in dark), which clears 4.5:1 on every backdrop **including** the opaque
  `--paper` of the active note row. Dark tints are translucent, so verify a new
  tint pairing against `--paper` — the lightest thing it can composite over.

### HTML/JS safety
- **Never set `innerHTML` to untrusted content.** The pre-commit hook at
  `scripts/hooks/pre-commit` fails closed on staged raw-DOM writes
  (`innerHTML`/`outerHTML`/`srcdoc` assignment, `insertAdjacentHTML(`,
  `setHTMLUnsafe(`, `document.write`, `createContextualFragment(`). For
  sanitized markdown rendering, use
  `DOMPurify.sanitize(raw, { RETURN_DOM_FRAGMENT: true })` and append the
  fragment — see `public/js/markdown.js` `renderMarkdownInto()`.
- **For clearing containers**, use `container.replaceChildren()`, not
  `innerHTML = ''`.
- **For static SVG icons**, use a `<template>` in `index.html` and clone its
  content — see `tpl-pin-icon`.
- **External links open in new tabs** with `rel="noopener noreferrer"`. The
  markdown post-processor handles this for user content.

## Project structure

```
index.html               app entry
share.html               public read-only viewer for a shared note (/s/<id>)
about.html               about / support page
privacy.html             privacy policy page
guide.html               user guide / help page (reuses .page-privacy layout + .page-guide)
terms.html               terms-of-use page (reuses .page-privacy class for layout)
service-worker.js        root service worker (deployed no-store)
deploy.sh                S3 sync + CloudFront invalidation
.env.local.example       documents required env vars (S3_BUCKET, CLOUDFRONT_DISTRIBUTION_ID)
.env.local               actual secrets (gitignored)
public/
  manifest.webmanifest   PWA manifest (deployed with explicit content-type)
  service-worker.js      PWA service-worker logic (deployed no-store)
  og-image.png           1200x630 OG/Twitter card image (deployed)
  og-image.svg           regenerable source for og-image.png (deployed)
  css/
    inkwell.css          Inkwell entry; imports the other three
    inkwell-tokens.css   design tokens (light + dark)
    inkwell-components.css
    tokens.css           legacy aggregator (re-exports)
    app.css              Scratchpad's own layout; tokens-only
  js/
    db.js                IndexedDB wrapper (one connection, transactional)
    app.js               state, rendering, events
    markdown.js          marked + DOMPurify rendering (renderMarkdownInto)
    share.js, crypto.js  share-link creation and client-side AES-GCM
    …                    feature modules; `ls public/js` for the current set
    version.js           SCRATCHPAD_VERSION + SCRATCHPAD_BUILD_DATE
    vendor/
      marked.min.js
      purify.min.js
share-infra/             share API Lambda + AWS provisioning (do NOT deploy)
  lambda/handler.mjs     four-route share API over the private shares bucket
  lambda/validate.mjs    pure request validation; unit-tested, no AWS imports
  iam-policy.json        least privilege: shares/* on scratchpad-shares only
  lifecycle.json         expire shares/ after 7 days
  provision.sh           idempotent bucket + role + Lambda + Function URL
  README.md              operator guide, incl. single-share takedown
cloudfront/              CloudFront security-header artifacts (do NOT deploy)
  README.md              operator guide for the function workflow
  share-router-function.js       viewer-request router: /s/<id> -> share.html,
                                 unknown paths -> index.html (see below)
  security-headers-function.js   active deployed source: CF Function attached
                                 at viewer-response, emits CSP/HSTS/COOP/CORP/etc.
  response-headers-policy.json   reference-only equivalent declarative policy;
                                 kept in sync by the hash script for the
                                 hypothetical future where the distribution
                                 leaves the Free pricing plan
  recompute-csp-hashes.sh        recomputes inline-script sha256 hashes and
                                 verifies them in every CSP-bearing source file
README.md
ScratchPad-PRD.md        original product requirements
coding-standards.md      canonical v18 reference (do NOT deploy)
```

### Regenerating the OG image

`public/og-image.svg` is the source of truth. After editing it:

```sh
rsvg-convert -w 1200 -h 630 public/og-image.svg -o public/og-image.png
```

Both files are deployed under `public/`. Twitter and LinkedIn ignore SVG OG
images, so the PNG is the one social scrapers actually see.

## Layout tripwires (don't unintentionally regress)

All six pages share `app.css` but split into two layout modes that want
opposite behavior: the app shell (`index.html`) and the `.page-privacy`
content pages (`about.html`, `guide.html`, `privacy.html`, `terms.html`,
`share.html`). Three
load-bearing rules in `app.css` make both work simultaneously — touch any
of them carefully:

1. **`body:not(.page-privacy) { height: 100vh; height: 100dvh; }`** — caps
   the app page at viewport height so internal scroll regions have a
   definite size. The privacy page opts out (its body grows with content
   and the window scrolls).
2. **`.app-shell { grid-template-rows: 1fr; }`** — pins the grid's single
   row to the container height. Without this, the row auto-sizes to its
   children's content and the sidebar grows beyond the viewport.
3. **`.sidebar { min-height: 0; }`** — overrides the grid item default of
   `min-height: auto` so the item can be smaller than its intrinsic content
   size, letting `.note-list { overflow-y: auto }` actually scroll.

If you see the sidebar growing past the viewport with many notes, or the
privacy page failing to scroll naturally, these three rules are where to
look.

The document stage shows exactly one section at a time: the editor, Home, or
one of the four empty states. `show()` in `public/js/home-desk.js` owns that
switch, so a new stage section joins its `STAGES` list rather than toggling
`hidden` from app.js.

## Theme system

Inkwell's tokens auto-flip for dark mode via the `data-theme="dark"`
attribute. There are **no dark-mode rules in `app.css`** — and there
shouldn't be. If something doesn't render correctly in dark mode, fix the
token usage rather than adding `[data-theme="dark"] {…}` rules.

The inline `<head>` script in every page (`index.html`, `about.html`,
`guide.html`, `privacy.html`, `terms.html`, `share.html`) reads
`localStorage['theme-preview']` and applies the attribute before any CSS parses,
preventing flash of incorrect theme. It's byte-identical across all six pages
(they share one CSP hash). The toggle script at the bottom of each page cycles
`auto → light → dark → auto`; there are two variants of it (`index.html` sets a
`data-theme-icon` attribute, the content pages don't), hence three hashes total.

`share.html` copies the content-page variants **byte for byte** precisely so it
lands on the existing hashes and needs no CSP change. Verify after any edit with
`bash cloudfront/recompute-csp-hashes.sh`, which scans every shell listed in
`deploy.sh`. If
it reports a new hash, you broke that property.

## Releases and deploys

### Version bumps
Single source of truth: `public/js/version.js`. Edit the two constants
(`SCRATCHPAD_VERSION`, `SCRATCHPAD_BUILD_DATE`) and all six pages
(`index.html`, `about.html`, `guide.html`, `privacy.html`, `terms.html`,
`share.html`) pick up the new
values via the `#app-version` and `#app-build-date` placeholders in their
footers.

The deployed `version.js` is also the release marker for Settings > Check for
updates, which reads it with a regex on `SCRATCHPAD_VERSION = '<version>'`.
Keep that assignment a plain string literal on one line. The check exists
because `registration.update()` re-fetches the worker at its current `?v=`
URL, and that file rarely changes between releases.

### Deploying
Run `./deploy.sh` (or `bash deploy.sh`); `./deploy.sh --dry-run` previews
without changing anything. It reads `S3_BUCKET` and
`CLOUDFRONT_DISTRIBUTION_ID` from `.env.local`, uploads assets **before**
HTML (so every asset a fresh page references already exists in the bucket),
gives both service workers a `no-store` cache so a stale worker can never
pin users to old code, and invalidates CloudFront for the shell entry
points. The exact sync order, per-file cache-control values, and
content-types live in `deploy.sh`. A release is a version bump followed by a
dry-run preflight.

**Authorization:** never run the real deploy without explicit user
confirmation in the current turn. Dry-runs are fine to run autonomously
because they don't mutate. Real deploys (and any other AWS mutation —
`aws s3 cp`, `aws cloudfront update-distribution`, `create-invalidation`)
need a "yes, deploy" or equivalent each time.

**Deploy identity.** `deploy.sh` forwards `AWS_PROFILE` to the aws CLI, so
set it in `.env.local`:

```sh
AWS_PROFILE=scratchpad-deploy
```

The `scratchpad-deploy` IAM user carries the customer-managed policy
`ScratchpadDeploy`, which grants exactly what this script needs: read,
write, and delete on `notes.vinny.dev`, plus invalidation on distribution
`EOFN4QJL8747H`. Nothing else in the account. It deliberately lacks
`s3:DeleteObjectVersion`, so even a compromised deploy key can create
delete markers but cannot destroy the version history that makes an
overwrite recoverable.

Without `AWS_PROFILE` set, the script falls back to the `default` profile,
which is an account administrator. That is the Critical finding SP-01 in
`SECURITY-REVIEW.md`. Check which identity you are about to deploy as:

```sh
aws sts get-caller-identity --query Arn --output text
```

### CloudFront origin
The distribution origin is the **S3 REST endpoint behind Origin Access
Control** (`notes.vinny.dev.s3.us-east-1.amazonaws.com`, `https-only`). It
was the S3 *website* endpoint until 2026-08-14; see `SECURITY-REVIEW.md`
SP-07 for why it moved. Consequences:
- **The bucket is private.** Block Public Access is on for all four
  settings and the only policy statement allows
  `cloudfront.amazonaws.com` with an `AWS:SourceArn` condition pinned to
  distribution `EOFN4QJL8747H`. Requests to either S3 endpoint directly
  return 403. Do not add a public-read statement back.
- **`OriginPath` must stay empty.** Anything in `OriginPath` is prefixed
  onto every request CloudFront forwards. We hit a real bug where it was
  `/index.html` and every URL 404'd. If you see universal 404s after a
  deploy, check `OriginPath` first.
- **`DefaultRootObject` is `index.html`.** The REST endpoint does not
  resolve `/` on its own the way the website endpoint did. The router
  function also rewrites `/` to `/index.html`, so the result does not
  depend on which one CloudFront applies first.
- **A missing key returns 403 rather than 404.** That is normal for a REST
  origin with no `s3:ListBucket` grant. It only affects `/public/*`
  paths, because everything else is rewritten to `/index.html` before it
  reaches the origin.

### The `/s/*` router function does more than routing
`cloudfront/share-router-function.js` runs at viewer-request on the default
behavior and has two jobs. It rewrites `/s/<id>` to `/share.html`, and it
rewrites **any unrecognized path** to `/index.html`.

The second job is a security control. CloudFront does not run
viewer-response functions when the origin returns 400 or higher, so a 404
used to ship with no CSP, no HSTS, and no `X-Frame-Options`, leaving the
app framable at any 404 URL. Pointing unknown paths at a real object makes
the origin answer 200 so `scratchpad-security-headers` runs.

If you add a root-level file, add it to `ROOT_FILES` in that function or it
will silently resolve to `index.html`. Paths under `/public/` pass through
untouched on purpose: a missing asset must stay an error rather than return
HTML. Do **not** try to solve this with `CustomErrorResponses`; that was
tried and it fails for two reasons documented in `SECURITY-REVIEW.md` 10.2.

### CloudFront Free pricing plan
The distribution is enrolled in CloudFront's **Free** flat-rate pricing
plan. That plan gates several features to higher tiers; the API rejects
them at `update-distribution` time with `InvalidArgument: Distributions
with the Free pricing plan can't have the following features: <X>`.

Features blocked on Free that you'd otherwise reach for:
- **Custom response-headers policies** (Business/Premium only) — this is
  why security headers live in `cloudfront/security-headers-function.js`
  as a CloudFront Function instead of a declarative policy.
- **Custom cache policies** and **custom origin-request policies**
  (Business/Premium only) — use AWS-managed policies, or work around with
  a CloudFront Function on viewer-request.
- **Access logs** (Pro and above).

CloudFront Functions are available on every tier and run at
viewer-request / viewer-response. They're the standard escape hatch when
the Free plan blocks a declarative feature.

Pricing-plan management is **console-only** as of aws-cli 2.34.x — there
are no CLI commands to subscribe, upgrade, or cancel a plan. Cancelling
the Free plan takes effect at the next billing cycle; upgrading is
immediate but adds a flat monthly fee.

### Updating security headers
Headers live in `cloudfront/security-headers-function.js`. If you edit an
inline `<script>` in any HTML shell, run
`bash cloudfront/recompute-csp-hashes.sh` first and update the CSP
`script-src` hashes in **both** the `.js` file and the reference `.json`.
Publishing is push-to-DEVELOPMENT → publish-to-LIVE
(`aws cloudfront update-function` / `publish-function`) — edge propagation
is seconds, with **no** `update-distribution` and no invalidation needed
(the function runs at viewer-response on every response, cached ones
included). `cloudfront/README.md` has the exact command snippets.

## Local development

```sh
node scripts/dev-server.mjs
# open http://localhost:8080
```

Don't use `python3 -m http.server` here: it serves the entire working tree —
`.env.local`, `.git/`, the security-review dossiers — with directory listings
and no Host validation. `scripts/dev-server.mjs` serves exactly what
`deploy.sh` uploads, listens on 127.0.0.1 only, and rejects non-loopback Host
headers (DNS rebinding). The Playwright suite uses the same server.

Don't open `index.html` via `file://`. IndexedDB behavior on file URLs is
inconsistent across browsers.

## Coding standards and quality gates

`coding-standards.md` v18 is the canonical human reference. This repository's
no-build vanilla-JavaScript profile is recorded in
`docs/adr/0002-adopt-a-ratcheted-vanilla-javascript-quality-profile.md`.
Run `npm run verify` for formatting, lint, strict type checks on opted-in
quality tooling, structural non-regression, app-shell/seed/Lambda checks,
measured browser coverage, and dependency audit. Run `npm test` separately for
the complete three-browser behavior suite. New modules must meet the v18 limits;
the recorded legacy ceilings may only decrease.

`npm run bench:scale` times a cold load, opening a note, and searching at
2,000 and 10,000 notes against the roadmap's budgets. It takes a few minutes,
so run it on demand around performance work, not in CI. Results land in
`.verify/bench/`, and `--profile` adds the functions that took the most time.

## Verification screenshots

`./.verify/` holds browser-driven verification screenshots (gitignored).
The directory is convenient for "show me what the change looked like"
checks; not part of the app and never deployed.

## What not to deploy

The deploy is an allowlist: `deploy.sh` uploads only `public/**` (with
`--delete`), the six HTML shells (`index.html`, `about.html`, `guide.html`,
`privacy.html`, `terms.html`, `share.html`), and the root
`service-worker.js`. Everything else in the repo (docs, specs, tooling,
`cloudfront/`, `share-infra/`, `.env.local`) stays local. Anything placed
under `public/` ships, so keep operator and design records out of it, and
don't widen the upload scope.

`SECURITY-REVIEW.md` and `security-review-evidence.md` are gitignored and
local-only because they name live AWS resources. Never commit them to this
public repo and never serve them.
