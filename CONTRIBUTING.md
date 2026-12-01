# Contributing to Scratchpad

Read `CLAUDE.md` before changing the repository. `coding-standards.md` v18 is
the canonical human reference; the project-specific quality profile is in
`docs/adr/0002-adopt-a-ratcheted-vanilla-javascript-quality-profile.md`.

Scratchpad is a static, privacy-first browser application. Production code may
not add runtime package dependencies, third-party requests, telemetry, remote
fonts, or raw DOM writes. The encrypted share API is the sole network exception.

## Local workflow

```sh
bun install --frozen-lockfile
git config core.hooksPath scripts/hooks
node scripts/dev-server.mjs
npm run verify
npm test
```

Use red/green/refactor for behavior changes. Add characterization coverage
before refactoring shared behavior. Keep commits focused and use
`<type>(<scope>): <description>` with a lowercase imperative subject of at most
72 characters.

### Full-suite release gate

Local `npm test` is the full gate. CI runs the same suite as four parallel
jobs, one each for Chromium and Firefox and two that split WebKit, each with
two workers and two retries. `CI=1 npm test` uses those settings locally. Every test runs in UTC with the
`en-US` locale, so a date-sensitive test behaves the same on any machine. A
spec that covers daylight saving time sets its own `timezoneId`, as
`day-boundaries.spec.js` does. A pull request that changes only Markdown,
`docs/`, or `tasks/` skips the browser jobs, and the `Quality gate` check
still reports, so a branch rule can require it.

`npm run verify` enforces the incremental quality contract. Existing file,
function, nesting, type, and coverage gaps are recorded as ceilings, not
waivers: a change may hold or reduce them, never increase them. New modules
must meet the v18 limits directly.

Do not run a real deploy, mutate AWS, push, or create a pull request without
the authorization described in `CLAUDE.md`.
