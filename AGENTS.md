# AGENTS.md

Guidance for AI coding agents (OpenCode, Claude Code, etc.) working in this repository.

## Project Overview

Sam's Twitch Live — Chrome MV3 extension that surfaces your Twitch followed channels that are currently live: searchable, sortable stream list with customizable badge, background refresh, context menu and player options.

- Language/stack: vanilla JavaScript + HTML + CSS, Manifest V3 (no build system, no bundler, no package.json)
- Extension entry: `manifest.json:1` (version `1.3.4`), `popup.html:1`, `src/js/background.js:1` (service worker), `src/js/main.js:1` (popup UI), `src/js/settings.js:1`, `src/js/util.js:1` (pure helpers), `src/js/testmode.js:1` (hidden Test Mode), `src/js/ui.js:1` (shared animations/toast), `src/js/debug.js:1` (debug-build-only diagnostics, stripped from store builds)
- Chrome APIs: `alarms`, `storage`, `identity` (`manifest.json:14`) + `chrome.action` badge, `chrome.windows`/`chrome.tabs`
- Twitch: Helix `https://api.twitch.tv/helix/streams/followed` via OAuth implicit flow (`src/js/background.js:156`) with `chrome.identity.launchWebAuthFlow`
- Author/maintainer: yungsamd17 (https://github.com/yungsamd17)
- Store: https://chromewebstore.google.com/detail/sams-twitch-live/fnaolpkjdickppbebcafdajjndmkgbei
- Pages site: https://yungsamd17.github.io/Twitch-Live/ (built from `website/` on `main`, deployed via `.github/workflows/pages.yml`)

## Build & Verify

There is no build. Verification is manual + CI-validated:

```bash
python3 -c "import json; json.load(open('manifest.json')); print('manifest ok')"
# or: python3 -m json.tool manifest.json > /dev/null
node --test test/*.test.js # zero-dependency unit tests (node built-in, no install)
zip -r /tmp/Twitch-Live.zip manifest.json popup.html src/ lib/ LICENSE && unzip -l /tmp/Twitch-Live.zip | head -20

# Manual Chrome test:
# 1. chrome://extensions → Developer mode → Load unpacked → select repo root
# 2. Log in via Twitch OAuth (see docs/INSTALL_FROM_STORAGE.md:1 for local Client ID setup)
# 3. Exercise search, sort, settings toggles, context menu, badge color, background interval
```

- CI (`.github/workflows/ci.yml`) runs on every push to `main` and on PRs: validates `manifest.json` is valid JSON, `version` is semver, required extension files exist, runs the unit tests (`node --test test/*.test.js`), verifies the store build strips debug code, and that a CWS-compatible zip can be produced. It does not deploy.
- `.github/workflows/release.yml` runs on `v*` tags and on `workflow_dispatch`: validates the tag matches `manifest.json` version, stages a store-ready copy via `build/strip-debug.py` (drops all debug code — see Gotchas), builds the minimal CWS zip (`manifest.json` at zip root, plus `popup.html`, `src/`, `lib/`, `LICENSE`), extracts the matching `CHANGELOG.md` section as release notes, and creates the GitHub Release with `generate_release_notes: true`.
- `.github/workflows/pages.yml` deploys the Pages site from `website/` on pushes to `main` (plus `workflow_dispatch`).
- Local sandboxes have no Chrome; rely on JSON/lint checks and careful review. Let CI verify.

## Architecture

```
manifest.json              # MV3 manifest — version is the single source of truth (x.y.z)
popup.html                 # popup entry: navbar (search/refresh/sort), streams container, settings modal, context menu
src/js/background.js       # service worker: OAuth (TWITCH_APP_TOKEN), token validation (alarms validateTwitchTokenAlarm:60m), background refresh (updateStreamsAlarm, configurable via storage), badge (liveChannelsCount), helix fetch with pagination
src/js/main.js             # popup UI: auth screen, loadTwitchContent() (refresh path) / renderCachedContent() (cache-only path for search/sort/toggles), filtering/sorting (Broadcaster/Category/Viewers/Uptime/Started/Running), search, stream rows, context menu, raid-copy, openStream() player/window logic
src/js/settings.js         # settings persistence (chrome.storage.local), toggles (simpleView/openInPlayer/openInNewWindow/showRaidButton), badge color, background interval, version display, modal/dropdown animations, hidden Test Mode trigger (5x version tap)
src/js/util.js             # getTimePassed() + getStartedAtTime() (uptime formatting), normalizeStream(), escapeHTML(), formatViewerCount(), sortStreams(), filterStreams(), slugifyCategory() — pure helpers, unit-tested in test/ (`node --test test/*.test.js`)
src/js/testmode.js         # hidden Test Mode: mock-stream generation + enable/disable/toggle, badge always shows total live count (never filtered/shown count); shipped in store builds (NOT debug-only)
src/js/ui.js               # shared UI animations + showToast()
src/js/debug.js            # debug-build-only diagnostics panel + previews; stripped from store builds by build/strip-debug.py
src/css/                   # main.css (+ imports settings.css/tooltips.css/auth.css), settings.css, tooltips.css, auth.css, animations.css, debug.css (debug-only)
src/icons/                 # 16/48/128 + favicon.ico (referenced manifest.json:8)
lib/scrollbar/             # vendored simple-scrollbar (lib/README.md) — popup.html loads simple-scrollbar.min.js (the minified build); simple-scrollbar.js (unminified) is unused, keep as-is
lib/fontawesome/           # SUBSET Font Awesome 6.4.2 (css/all.min.css + webfonts/*.woff2) — only the icons actually used, bundled locally, no CDN; see lib/fontawesome/README.md before adding an icon
test/                      # node --test test/*.test.js — zero-dependency unit tests for the pure helpers + Test Mode state machine; run in CI
website/                   # GitHub Pages site (index.html, style.css, assets/) — deployed from main
docs/                      # INSTALL_FROM_STORAGE.md (local install + Twitch Client ID registration)
CHANGELOG.md               # keep a changelog — ## [x.y.z] - YYYY-MM-DD sections used as release notes
```

Key patterns:

- All runtime state lives in `chrome.storage.local`: `twitchAccessToken`, `twitchIsValidated`, `twitchUserId`, `twitchStreams`, `liveChannelsCount`, `backgroundUpdateRateMin`, `customBadgeColor`, `simpleViewToggle`, `openInPlayerToggle`, `openInNewWindowToggle`, `showRaidButtonToggle`, plus Test Mode keys `testMode`, `testStreams`, `testBadgeCount` (see "Test Mode" below). Background and popup both read/write; `storage.onChanged` drives alarm recreation (`src/js/background.js:78`) and toggle sync (`src/js/settings.js:147`).
- Auth is OAuth implicit `response_type=token` via `chrome.identity.launchWebAuthFlow` (`src/js/background.js:208`). Token is stored raw in `twitchAccessToken`; validation hits `https://id.twitch.tv/oauth2/validate` hourly. Unauthorized clears all twitch keys (`handleTwitchUnauthorized()`).
- Background refresh: `chrome.alarms` with period `backgroundUpdateRateMin` (default 5, `src/js/background.js:70`). Popup also polls every 30s while open (`src/js/main.js:526`). Don't entangle the two.
- Filtering/sorting in `src/js/main.js` is client-side over cached `twitchStreams`, via pure `sortStreams()`/`filterStreams()` in `src/js/util.js`. Sort keys map to button IDs (`viewersHighToLowButton` default): Broadcaster, Category, Viewers High→Low/Low→High, Recently Started, Longest Running. Search matches `channelName|title|gameName` lowercased. Search/sort/toggles re-render from cache only (`renderCachedContent()`); only popup open, the Refresh button, the 30s poll and the background alarm hit the API (`loadTwitchContent()` refresh path).
- Auth failures clear the login only on 401/403. Transient fetch errors (network, 429, 500) keep the token and cached streams (`src/js/background.js` `getLiveTwitchStreams()` catch). `handleTwitchUnauthorized()` also clears `liveChannelsCount` so the badge can't resurrect after logout.

## Test Mode (developer-only, shipped in store builds)

- Trigger: tap the Settings title in the modal (`#settingsTitle`) 5 times within 3 seconds. Shows a "Test mode enabled/disabled" toast. While on, a "TEST MODE — mock streams" banner with an Exit button sits above the stream list.
- While on: the popup renders 12–18 generated mock streams (`generateMockStreams()` in `src/js/testmode.js`) through the same render/search/sort/context-menu code as real streams. No Helix calls, no token validation, no clearing of the real token or real cached streams — mocks live in `testStreams`, separate from `twitchStreams`. Mock stream thumbnails are fetched from `https://picsum.photos/seed/twitchlive${i}/{width}/{height}` (`src/js/testmode.js:63`), so Test Mode makes image requests to `picsum.photos` while on (offline it falls back to the extension icon). The toolbar badge always shows the TOTAL live count (the full mock list, set by `enableTestMode()` / `renderStreamList()` with `streams.length`); search, sort, empty and no-results renders never change it, matching real mode where the badge is the background worker's `liveChannelsCount`. The real badge/count is restored on exit. The background worker skips API refreshes while Test Mode is on. Refresh button regenerates a fresh mock set while in Test Mode; logout exits Test Mode.
- Test Mode persists: `testMode: true` is written to `chrome.storage.local` by `enableTestMode()` and read back on popup load and by the background worker, so Test Mode stays on across popup reopen and browser restart until Exit or logout.
- Responsive/full-tab: `manifest.json` `options_ui` opens `popup.html` in a full tab (mobile browsers clip the popup). CSS adapts below 430px wide / above 600px tall (`src/css/main.css`, `settings.css`, `tooltips.css` media queries); the desktop popup is exactly 430x600 so neither query triggers there. Settings labels glue the last word to its info icon (`.label-tail`, nowrap) so the icon never wraps alone; tooltips wrap and shift per icon position at narrow widths; the settings modal never scrolls horizontally. Keep all of that when touching popup CSS, and screenshot-check at 320/340px and 430x600.
- Debug menu (`src/js/debug.js`, debug builds only): grouped dropdowns (States / Toggles / Data & errors) plus a copyable report capturing console, errors with file:line, failed resources, fetches (no headers/tokens), storage changes (token redacted) and a click trail. Visual states close the panel; toggles stay open. New previewable states belong in `debugSections`.
- Do NOT put Test Mode code inside `DEBUG-START`/`DEBUG-END` blocks or in `debug.js` — it must survive `build/strip-debug.py`. CI verifies the staged store build still contains it.
- The debug build's diagnostics panel is separate: bug button bottom-right, or 5 taps on the version label. Test Mode moved to the Settings title because the version label is a link and kept opening GitHub on mobile. Do not advertise either trigger in the popup UI beyond the active-mode banner.
- `openStream()` (`src/js/main.js:65`) branches on `openInPlayerToggle` + `openInNewWindowToggle` — `https://player.twitch.tv/?channel=…&parent=twitch-live` vs `https://www.twitch.tv/…`, window `type: 'popup'` vs tab.
- `TWITCH_APP_TOKEN` (`src/js/background.js:156`) is a public OAuth Client ID (not a secret) — the Twitch app's redirect allowlist is `https://<extension-id>.chromiumapp.org/` per `docs/INSTALL_FROM_STORAGE.md:22`. Local installs must register their own extension ID + Client ID.

## Commit Messages

Format: `type(scope): short imperative summary` — lowercase after type, no trailing period.
Keep commits atomic — one logical change per commit.

| Type | Use for |
|---|---|
| `feat` | new user-facing feature |
| `fix` | bug fix |
| `refactor` | code change that neither fixes nor adds behavior |
| `style` | formatting/UI polish without logic change |
| `test` | adding or fixing tests |
| `docs` | documentation only |
| `chore` | build, deps, CI, tooling |
| `release` | version bump / release tagging |

Scope is a short area name for this project (e.g. `popup`, `background`, `api`, `settings`, `css`, `docs`, `ci`, `release`, `pages`).
Use plain `type:` only when a change genuinely spans everything (rare).

Examples:

```
feat(popup): add simple-view toggle for thumbnails
fix(background): clear streams on token expiry
chore(ci): validate manifest version in workflow
docs(readme): document local Client ID setup
release: v1.3.4
```

## Agent Guardrails

- Never commit or push directly to `main`; all changes land through pull requests.
- Never open a PR unless the developer explicitly asks for it.
- One concern per change. If the description says "also", split it into another branch/PR.
- Do not commit secrets, keystores, or local-only files (e.g. `.and-code/`, `dev-token.txt`, unpacked zips).
- Do not hand-edit release zips — they are CI artifacts.
- Do not move/rename `manifest.json`, `popup.html`, `src/`, `lib/` without updating the release zip paths in both workflows.
- When watching CI/bot feedback on your PRs: poll checks and comments newer than the last push, verify each bot finding against the source before "fixing" it, dismiss false positives with a written reason, and stop when checks are green on the latest commit.

## Pull Requests

All changes land on `main` through pull requests.

1. Create a branch off `main`: `<type>/<short-description>` (e.g. `feat/raid-copy-button`, `fix/badge-color-persist`).
2. Commit there using the format from **Commit Messages**; keep commits atomic.
3. Push the branch and open a PR against `main`.

PR rules:

- One feature/fix per PR — small and focused beats large and thorough.
- Title follows the commit message format: `type(scope): short imperative summary` (e.g. `fix(popup): handle empty search results`) — it becomes the squash-merge commit message.
- Body stays concise, following the PR template: what changed and why, bullet list of touched areas, evidence if applicable, testing checklist (tick before merge).
- UI changes must include clear before/after screenshots; motion/timing changes need a short video. Upload evidence directly to GitHub — never commit PR-only screenshots or asset files.
- End the body with an AI attribution line stating exactly which model and agent made the changes, in this exact format:

  ```
  Built with {model} in the {agent} harness.
  ```

  Example: `Built with muse-spark-1.2 in the OpenCode harness.`

- Do **not** put AI attribution in GitHub Release notes — releases stay clean.
- CI must pass before merging.

## Releases

1. Ensure version metadata is correct (`version` in `manifest.json:5`) and add a matching `## [X.Y.Z] - YYYY-MM-DD` section to `CHANGELOG.md` (see `.github/workflows/release.yml`).
2. Commit those changes to `main` (via PR) — do not tag before merging.
3. Tag on `main`: `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. The `release.yml` workflow validates the tag matches `manifest.json`, builds the minimal CWS zip (`Twitch-Live.zip` containing `manifest.json` at root + `popup.html`, `src/`, `lib/`, `LICENSE`), extracts the matching `CHANGELOG.md` section as the release notes (`generate_release_notes: true` appended), refreshes the What's new block in `store/listing.txt` on `main` (`build/update-store-listing.py`, before the Release is created), and creates the GitHub Release (`make_latest: true`) with the zip attached.
5. Download `Twitch-Live.zip` from the Release assets and upload it manually to the Chrome Web Store Developer Dashboard; paste `store/listing.txt` into the dashboard description and refresh screenshots/promo art from `store/` as needed (see `store/README.md`).
6. Keep release notes short — the CHANGELOG section is published verbatim, so write it user-facing in the classic style (`Added` / `Enhancements` / `Bug Fixes` / `Miscellaneous`, plain language, no dev codes; dev-only tooling gets at most one `Miscellaneous` line). Roll the bottom compare links forward too (`[Unreleased]` → `vX.Y.Z...HEAD`, add `[X.Y.Z]`).

Delete the test tag/release if you trigger a dry-run: `git push --delete origin v0.0.0-test && git tag -d v0.0.0-test && gh release delete v0.0.0-test --yes`.

## Gotchas

- `manifest.json` version is the single source — workflow fails if `vX.Y.Z` tag != `manifest.json` version. Bump manifest first.
- The Pages site lives in `website/` on `main` and is deployed by `pages.yml`. Don't put extension code in `website/` and don't serve extension files from Pages.
- `lib/scrollbar/simple-scrollbar.min.js` is intentionally checked in and loaded by `popup.html`; the unminified `simple-scrollbar.js` is unused — don't "fix" by deleting either.
- `TWITCH_APP_TOKEN` looks like a secret but is a public Client ID — still, local dev needs a personal Client ID per `docs/INSTALL_FROM_STORAGE.md:16` with redirect `https://<id>.chromiumapp.org/`.
- Category URLs slugify via `slugifyCategory()` (`src/js/util.js`) — best-effort: strip diacritics, lowercase, spaces to dashes, drop other punctuation. Twitch slugs don't follow one documented rule, so unusual names may still not match.
- Icons: Font Awesome is a local SUBSET in `lib/fontawesome/` (only the glyphs the extension uses, ~29KB total, preloaded in `popup.html`) — never reintroduce a CDN link for icons, and never ship the full Font Awesome. Adding a new `fa-*` icon means regenerating the subset, not just using the class: follow `lib/fontawesome/README.md` (add the glyph to the right font subset, add its `.fa-<name>:before` rule, keep the `.fab` alias). Watch the style: the same icon can be needed in two styles (e.g. `fa-solid fa-clock` and `fa-regular fa-clock` are different glyphs in different font files), and a missing glyph renders as blank space, not an error — always screenshot-check new icons.
- `src/css/main.css:1-4` imports are order-sensitive (`animations` → `settings` → `tooltips` → `auth`).
- The `updateStreamsAlarm` is recreated on `backgroundUpdateRateMin` changes (`src/js/background.js:67`); don't add a second alarm with the same name.
- Debug-only code ships exclusively in Debug Build zips (`debug.yml` skips stripping). Mark it with `<!-- DEBUG-START -->/<!-- DEBUG-END -->` (HTML), `// DEBUG-START`/`// DEBUG-END` full-line markers (JS blocks), or a `dbg(` line prefix (JS call sites); `src/js/debug.js` + `src/css/debug.css` are debug-only files. `build/strip-debug.py` enforces all of this for store builds and fails on unbalanced markers or leftovers — `ci.yml` runs the same check, so keep markers well-formed.
- `store/listing.txt` is the copy-paste source for the CWS description; its What's-new block (WHATS-NEW markers) is rewritten by `release.yml` on every release — never hand-edit that block, and keep `store/README.md` asset inventory honest. The file must stay markdown-free (CWS renders plain text); `build/update-store-listing.py` converts notes automatically.
