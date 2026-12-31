# Scratchpad repository guide

Read [CLAUDE.md](CLAUDE.md) before changing the repo. It owns the product,
design, privacy, layout, and deployment rules. Scratchpad is a static
HTML, CSS, and JavaScript notes app with IndexedDB and no build step.

## Development

```sh
node scripts/dev-server.mjs  # 127.0.0.1:8080
npm run verify
npm test
npm test -- folders.spec.js  # one Playwright spec
```

Use the repo's loopback server for browser work. It serves only deployable
files and validates Host headers. Generic static servers can expose private
repo files, and file URLs give inconsistent IndexedDB behavior.

Follow the [quality profile](docs/adr/0002-adopt-a-ratcheted-vanilla-javascript-quality-profile.md)
for [coding-standards.md](coding-standards.md). Report the measured coverage
and ratchet limits. Match the existing two-space frontend style. Activate the
staged DOM guard with `git config core.hooksPath scripts/hooks`.

## Rules to check before editing

- Keep notes local. Use same-origin assets. Explicit encrypted share actions,
  the manual update check, and shell caching are described in
  [CLAUDE.md's privacy section](CLAUDE.md#privacy-posture).
  Keep the share key in the URL fragment and preserve the network tests.
- Render untrusted Markdown as a DOMPurify fragment with `replaceChildren()`.
  Follow [HTML and JS safety](CLAUDE.md#htmljs-safety) for static icons and links.
- Keep the Open Canvas design, the Indigo accent, platform fonts, and
  [semantic CSS tokens](CLAUDE.md#theme-system). Check the
  [layout tripwires](CLAUDE.md#layout-tripwires-dont-unintentionally-regress)
  when working on overflow or responsive layout.
- After an inline script edit, recompute CSP hashes for both CloudFront
  sources. Publishing the function follows the same authorization rule
  as other AWS mutations.

## Releases and review

`./deploy.sh --dry-run` previews the deployment. A real deploy or any AWS
mutation needs explicit approval in the current turn. Confirm the AWS
identity and keep the upload allowlist in
[CLAUDE.md's release instructions](CLAUDE.md#releases-and-deploys).

Use focused commits with short, imperative subjects. Include verification
steps, relevant privacy or CSP effects, and screenshots of visual changes in
PRs. Keep `.env.local`, `.verify/`, security dossiers, and secrets out of git.
